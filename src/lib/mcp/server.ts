import "server-only";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import * as z from "zod";

import { friendlyDbError } from "@/lib/errors";
import type { McpCaller } from "@/lib/mcp/auth";
import {
  MASTODON_CHAR_LIMIT,
  OWNER_ONLY_STATUSES,
  PLATFORMS,
  STATUSES,
  X_CHAR_LIMIT,
  canApprove,
  contentPath,
  mastodonCharCount,
  xCharCount,
  type Content,
  type ContentKind,
  type ContentStatus,
  type Platform,
} from "@/lib/types";
import { tagPostLinks } from "@/lib/utm";

/** Same limit as the email form: the HTML is stored in the row, so images must be hosted elsewhere. */
const MAX_HTML_BYTES = 1_000_000;

/** Target dates and times are entered in India time, as in the app. */
const IST_OFFSET = "+05:30";

const KINDS = ["post", "blog", "email"] as const;
const STATUS_IDS = STATUSES.map((s) => s.id) as [ContentStatus, ...ContentStatus[]];
const PLATFORM_IDS = PLATFORMS.map((p) => p.id) as [Platform, ...Platform[]];

const uuid = z.uuid();
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use HH:MM (24-hour, India time)");

/** Fields shared by create_content and update_content. Leave a field out to keep it; send null to clear it. */
const fieldShape = {
  title: z.string().min(1).max(200).optional().describe("Card title (1 to 200 characters)."),
  brief: z.string().nullable().optional().describe("Short brief or notes for the team."),
  status: z
    .enum(STATUS_IDS)
    .optional()
    .describe(
      "Board column. Only the owner and content approvers (and email managers, for emails) can use ready_for_schedule or done.",
    ),
  target_date: date.nullable().optional().describe("Target publish or send date, YYYY-MM-DD (India time)."),
  target_time: time.optional().describe("Target time, HH:MM in India time. Defaults to 10:00, as in the app."),
  assignee_id: uuid.nullable().optional().describe("Profile id of the assignee (see list_team)."),
  reviewer_id: uuid.nullable().optional().describe("Profile id of the reviewer (see list_team)."),
  // Posts
  platforms: z
    .array(z.enum(PLATFORM_IDS))
    .optional()
    .describe("Posts only. At least one of linkedin, x, instagram, mastodon (Mastodon / Facebook)."),
  copy_linkedin: z.string().nullable().optional().describe("Posts only. LinkedIn copy."),
  copy_x: z
    .string()
    .nullable()
    .optional()
    .describe(`Posts only. X copy, up to ${X_CHAR_LIMIT} characters (links don't count).`),
  copy_x_reply: z.string().nullable().optional().describe("Posts only. Optional X first reply, no limit."),
  copy_instagram: z.string().nullable().optional().describe("Posts only. Instagram copy."),
  copy_mastodon: z
    .string()
    .nullable()
    .optional()
    .describe(
      `Posts only. One copy for Mastodon and Facebook, up to ${MASTODON_CHAR_LIMIT} characters (each link counts as 23).`,
    ),
  hashtags: z.string().nullable().optional().describe("Posts only. Hashtags."),
  campaign_id: uuid.nullable().optional().describe("Posts only. Campaign id (see list_campaigns)."),
  link_url: z.string().nullable().optional().describe("Posts: shared link. Blogs: the published link."),
  // Blogs
  body: z
    .string()
    .nullable()
    .optional()
    .describe(
      "Blogs only. The article text as HTML (p, h2–h4, strong, em, u, s, a, ul/ol/li, blockquote, pre/code, " +
        "table, img, hr). Plain text also works: blank lines become paragraphs.",
    ),
  keywords: z.string().nullable().optional().describe("Blogs only. SEO keywords."),
  // Emails
  email_subject: z.string().nullable().optional().describe("Emails only. Subject line."),
  email_preheader: z.string().nullable().optional().describe("Emails only. Inbox preview text."),
  email_html: z.string().nullable().optional().describe("Emails only. The full HTML of the email, under 1 MB."),
};

type Fields = { [K in keyof typeof fieldShape]?: z.infer<(typeof fieldShape)[K]> };

type Row = Record<string, unknown>;

function text(data: unknown) {
  return {
    content: [{ type: "text" as const, text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }],
  };
}

function failure(message: string) {
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

/** Keeps a value when the field was left out, clears it on null. */
function pick<T>(next: T | null | undefined, current: T | null): T | null {
  return next === undefined ? current : next;
}

const clean = (v: string | null) => (v && v.trim() ? v.trim() : null);

function toPublishAt(dateValue: string | null | undefined, timeValue: string | undefined, current: string | null) {
  if (dateValue === null) return null;
  if (dateValue === undefined && timeValue === undefined) return current;
  const day = dateValue ?? (current ? istParts(current).date : undefined);
  if (!day) throw new Error("Set target_date as well as target_time.");
  const at = timeValue ?? (current ? istParts(current).time : "10:00");
  const d = new Date(`${day}T${at}:00${IST_OFFSET}`);
  if (Number.isNaN(d.getTime())) throw new Error("That target date isn't a real date.");
  return d.toISOString();
}

/** YYYY-MM-DD and HH:MM of a timestamp in India time. */
function istParts(iso: string) {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const get = (t: string) => f.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

function istLabel(iso: string | null) {
  if (!iso) return null;
  const p = istParts(iso);
  return `${p.date} ${p.time} IST`;
}

/**
 * Builds the row to save, with the same rules as the app's forms: posts need a platform and copy for each,
 * X and Mastodon limits, campaign dates and UTM tags on DrupalAsia links; blogs and emails keep only their
 * own fields. `current` is the saved row when updating.
 */
async function buildRow(caller: McpCaller, kind: ContentKind, input: Fields, current: Partial<Content> | null) {
  const cur = (k: keyof Content) => (current?.[k] ?? null) as string | null;
  const title = (input.title ?? current?.title ?? "").trim();
  if (!title) throw new Error("Add a title.");

  const row: Row = {
    title,
    brief: clean(pick(input.brief, cur("brief"))),
    publish_at: toPublishAt(input.target_date, input.target_time, current?.publish_at ?? null),
    assignee_id: pick(input.assignee_id, cur("assignee_id")),
    reviewer_id: pick(input.reviewer_id, cur("reviewer_id")),
  };

  if (kind === "email") {
    const html = pick(input.email_html, cur("email_html"));
    if (html && new TextEncoder().encode(html).length > MAX_HTML_BYTES) {
      throw new Error("The HTML is over 1 MB. Host images elsewhere and link them.");
    }
    return {
      ...row,
      email_subject: clean(pick(input.email_subject, cur("email_subject"))),
      email_preheader: clean(pick(input.email_preheader, cur("email_preheader"))),
      email_html: html && html.trim() ? html : null,
    };
  }

  if (kind === "blog") {
    return {
      ...row,
      platforms: [],
      copy_linkedin: null,
      copy_x: null,
      copy_x_reply: null,
      copy_instagram: null,
      copy_mastodon: null,
      hashtags: null,
      campaign_id: null,
      body: clean(pick(input.body, cur("body"))),
      keywords: clean(pick(input.keywords, cur("keywords"))),
      link_url: clean(pick(input.link_url, cur("link_url"))),
    };
  }

  // Posts
  const platforms = [...new Set(input.platforms ?? current?.platforms ?? [])] as Platform[];
  if (platforms.length === 0) throw new Error("Pick at least one platform.");
  const raw = {
    linkedin: pick(input.copy_linkedin, cur("copy_linkedin")) ?? "",
    x: pick(input.copy_x, cur("copy_x")) ?? "",
    instagram: pick(input.copy_instagram, cur("copy_instagram")) ?? "",
    mastodon: pick(input.copy_mastodon, cur("copy_mastodon")) ?? "",
  };
  for (const p of PLATFORMS) {
    if (platforms.includes(p.id) && !raw[p.id].trim()) throw new Error(`Write the ${p.label} copy.`);
  }

  const campaignId = pick(input.campaign_id, cur("campaign_id"));
  let utmCampaign: string | null = null;
  if (campaignId) {
    const { data: campaign, error } = await caller.supabase
      .from("campaigns")
      .select("name, start_date, end_date, utm_campaign")
      .eq("id", campaignId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!campaign) throw new Error("No campaign with that id.");
    utmCampaign = campaign.utm_campaign;
    const day = row.publish_at ? istParts(row.publish_at as string).date : null;
    if (day && ((campaign.start_date && day < campaign.start_date) || (campaign.end_date && day > campaign.end_date))) {
      throw new Error(
        `Pick a date within the campaign "${campaign.name}": ${campaign.start_date ?? "any"} to ${campaign.end_date ?? "any"}.`,
      );
    }
  }

  // Tag DrupalAsia links on every save, as the content form does.
  const out = tagPostLinks(
    {
      platforms,
      copy: raw,
      xReply: pick(input.copy_x_reply, cur("copy_x_reply")) ?? "",
      link: pick(input.link_url, cur("link_url")) ?? "",
    },
    utmCampaign,
  );
  if (platforms.includes("x") && xCharCount(out.copy.x) > X_CHAR_LIMIT) {
    throw new Error(`X copy is over ${X_CHAR_LIMIT} characters.`);
  }
  if (platforms.includes("mastodon") && mastodonCharCount(out.copy.mastodon) > MASTODON_CHAR_LIMIT) {
    throw new Error(`Mastodon / Facebook copy is over ${MASTODON_CHAR_LIMIT} characters.`);
  }

  return {
    ...row,
    platforms,
    copy_linkedin: platforms.includes("linkedin") ? out.copy.linkedin.trim() : null,
    copy_x: platforms.includes("x") ? out.copy.x.trim() : null,
    copy_x_reply: platforms.includes("x") ? out.xReply.trim() || null : null,
    copy_instagram: platforms.includes("instagram") ? out.copy.instagram.trim() : null,
    copy_mastodon: platforms.includes("mastodon") ? out.copy.mastodon.trim() : null,
    hashtags: clean(pick(input.hashtags, cur("hashtags"))),
    campaign_id: campaignId,
    link_url: out.link.trim() || null,
    body: null,
    keywords: null,
  };
}

/** Same rule as the board: only the owner and approvers (and email managers, for emails) move cards to the last two columns. */
async function checkStatus(caller: McpCaller, status: ContentStatus | undefined, kind: ContentKind) {
  if (!status || !OWNER_ONLY_STATUSES.includes(status)) return;
  const { data: me } = await caller.supabase
    .from("profiles")
    .select("role, team_role")
    .eq("id", caller.userId)
    .single();
  if (!me || !canApprove(me, kind)) {
    throw new Error("Only the owner or a content approver can move content to Ready for schedule or Done.");
  }
}

function summary(item: Pick<Content, "id" | "kind" | "title" | "status"> & Partial<Content>, origin: string) {
  return {
    id: item.id,
    kind: item.kind,
    title: item.title,
    status: item.status,
    target: istLabel(item.publish_at ?? null),
    url: `${origin}${contentPath(item)}`,
  };
}

/** The CMS tools, acting as the person who signed in to the connector. There is no delete tool on purpose. */
export function createMcpServer(caller: McpCaller, origin: string) {
  const server = new McpServer({ name: "drupalasia-marketing-cms", version: "1.0.0" });
  const db = caller.supabase;

  server.registerTool(
    "list_team",
    {
      title: "List team members",
      description: "Team members with their profile ids and roles, for assignee_id and reviewer_id.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { data, error } = await db.from("profiles").select("id, full_name, role, team_role").order("full_name");
      if (error) return failure(error.message);
      return text({ me: caller.userId, team: data });
    },
  );

  server.registerTool(
    "list_campaigns",
    {
      title: "List campaigns",
      description: "Campaigns with their ids, dates and UTM campaign, for campaign_id on posts.",
      annotations: { readOnlyHint: true },
    },
    async () => {
      const { data, error } = await db
        .from("campaigns")
        .select("id, name, status, start_date, end_date, utm_campaign")
        .order("start_date", { ascending: true, nullsFirst: false });
      if (error) return failure(error.message);
      return text(data);
    },
  );

  server.registerTool(
    "list_content",
    {
      title: "List posts, blogs and emails",
      description:
        "Lists social posts, blogs or broadcast emails in the CMS, newest change first. Filter by kind, board status, title text or target date range (India time).",
      inputSchema: {
        kind: z.enum(KINDS).optional().describe("post, blog or email. Leave out for all."),
        status: z.enum(STATUS_IDS).optional(),
        search: z.string().max(100).optional().describe("Text to find in the title."),
        from_date: date.optional().describe("Target date on or after, YYYY-MM-DD."),
        to_date: date.optional().describe("Target date on or before, YYYY-MM-DD."),
        limit: z.number().int().min(1).max(100).optional().describe("Default 25."),
      },
      annotations: { readOnlyHint: true },
    },
    async ({ kind, status, search, from_date, to_date, limit }) => {
      let q = db
        .from("content")
        .select("id, kind, title, status, platforms, publish_at, assignee_id, reviewer_id, campaign_id, updated_at")
        .order("updated_at", { ascending: false })
        .limit(limit ?? 25);
      if (kind) q = q.eq("kind", kind);
      if (status) q = q.eq("status", status);
      if (search) q = q.ilike("title", `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      if (from_date) q = q.gte("publish_at", new Date(`${from_date}T00:00:00${IST_OFFSET}`).toISOString());
      if (to_date) q = q.lte("publish_at", new Date(`${to_date}T23:59:59${IST_OFFSET}`).toISOString());
      const { data, error } = await q;
      if (error) return failure(error.message);
      return text(
        ((data ?? []) as Content[]).map((c) => ({
          ...summary(c, origin),
          platforms: c.platforms,
          assignee_id: c.assignee_id,
          reviewer_id: c.reviewer_id,
          campaign_id: c.campaign_id,
          updated_at: c.updated_at,
        })),
      );
    },
  );

  server.registerTool(
    "get_content",
    {
      title: "Read a post, blog or email",
      description: "Every field of one post, blog or email, including copy, blog text and email HTML.",
      inputSchema: { id: uuid.describe("The content id.") },
      annotations: { readOnlyHint: true },
    },
    async ({ id }) => {
      const { data, error } = await db.from("content").select("*").eq("id", id).maybeSingle();
      if (error) return failure(error.message);
      if (!data) return failure("Nothing with that id, or you can't open it.");
      return text({ ...data, target: istLabel(data.publish_at), url: `${origin}${contentPath(data)}` });
    },
  );

  server.registerTool(
    "create_content",
    {
      title: "Create a post, blog or email",
      description:
        "Creates a social post, blog or broadcast email as you, in Todo unless a status is given. Posts need at least one platform and copy for each; DrupalAsia links get UTM tags as in the app. Emails can start with just a title and add the HTML later. Images can't be added here.",
      inputSchema: {
        kind: z.enum(KINDS).describe("post, blog or email."),
        ...fieldShape,
        title: z.string().min(1).max(200).describe("Card title (1 to 200 characters)."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) => {
      try {
        await checkStatus(caller, input.status, input.kind);
        const row = await buildRow(caller, input.kind, input, null);
        const { data, error } = await db
          .from("content")
          .insert({ ...row, kind: input.kind, status: input.status ?? "todo", author_id: caller.userId })
          .select("id, kind, title, status, publish_at")
          .single();
        if (error) return failure(friendlyDbError(error.message));
        return text({ created: summary(data, origin) });
      } catch (e) {
        return failure(e instanceof Error ? friendlyDbError(e.message) : "Could not create it.");
      }
    },
  );

  server.registerTool(
    "update_content",
    {
      title: "Update a post, blog or email",
      description:
        "Changes the fields you send on an existing post, blog or email and keeps the rest. Send null to clear a field. The kind can't change. The same rules as the app's forms apply.",
      inputSchema: { id: uuid.describe("The content id."), ...fieldShape },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    async ({ id, ...input }) => {
      try {
        const { data: current, error: readError } = await db.from("content").select("*").eq("id", id).maybeSingle();
        if (readError) return failure(readError.message);
        if (!current) return failure("Nothing with that id, or you can't open it.");
        const kind = current.kind as ContentKind;
        await checkStatus(caller, input.status, kind);
        const row = await buildRow(caller, kind, input, current as Content);
        if (input.status && input.status !== current.status) {
          Object.assign(row, { status: input.status, position: Date.now() / 1000 });
        }
        const { data, error } = await db
          .from("content")
          .update(row)
          .eq("id", id)
          .select("id, kind, title, status, publish_at")
          .single();
        if (error) return failure(friendlyDbError(error.message));
        return text({ updated: summary(data, origin) });
      } catch (e) {
        return failure(e instanceof Error ? friendlyDbError(e.message) : "Could not save it.");
      }
    },
  );

  return server;
}

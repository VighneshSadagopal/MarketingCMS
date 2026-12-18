import { htmlToText } from "@/lib/rich-text";

export const STATUSES = [
  { id: "todo", label: "Todo", dot: "#ffffff" },
  { id: "changes_suggested", label: "Changes suggested", dot: "#f86802" },
  { id: "in_progress", label: "In progress", dot: "#0462d2" },
  { id: "ready_for_review", label: "Ready for review", dot: "#38d9f5" },
  { id: "ready_for_schedule", label: "Ready for schedule", dot: "#0342a5" },
  { id: "done", label: "Done / Posted", dot: "#031a4b" },
] as const;

export type ContentStatus = (typeof STATUSES)[number]["id"];

/** Statuses only the owner or a content approver may move content into. */
export const OWNER_ONLY_STATUSES: ContentStatus[] = ["ready_for_schedule", "done"];

export function statusMeta(id: ContentStatus) {
  return STATUSES.find((s) => s.id === id) ?? STATUSES[0];
}

export const PLATFORMS = [
  { id: "linkedin", label: "LinkedIn" },
  { id: "x", label: "X" },
  { id: "instagram", label: "Instagram" },
  { id: "mastodon", label: "Mastodon / Facebook" },
] as const;

export type Platform = (typeof PLATFORMS)[number]["id"];

export function platformLabel(id: string) {
  return PLATFORMS.find((p) => p.id === id)?.label ?? id;
}

/** X copy is limited to 280 characters. Links don't count towards it. */
export const X_CHAR_LIMIT = 280;

const LINK_PATTERN = /(https?:\/\/|www\.)\S+/gi;

/**
 * Characters that count towards the X limit: the copy with any links taken out.
 * Must match the content_copy_x_chars rule in supabase/schema.sql.
 */
export function xCharCount(text: string | null | undefined): number {
  if (!text) return 0;
  return text.replace(LINK_PATTERN, "").trim().length;
}

/** The shared Mastodon / Facebook copy is limited to Mastodon's 500 characters. */
export const MASTODON_CHAR_LIMIT = 500;

/** Mastodon counts every link as 23 characters, however long it is. */
const MASTODON_LINK_CHARS = 23;

/**
 * Characters that count towards the Mastodon limit: the copy, with each link counted as 23.
 * Must match mastodon_char_count() in supabase/schema.sql.
 */
export function mastodonCharCount(text: string | null | undefined): number {
  if (!text) return 0;
  // Count characters, not UTF-16 units, so an emoji counts once (as in Postgres).
  return Array.from(text.trim().replace(LINK_PATTERN, "x".repeat(MASTODON_LINK_CHARS))).length;
}

export const MAX_IMAGES = 4;

export type Role = "owner" | "member";

export const TEAM_ROLES = [
  { id: "content_manager", label: "Content manager" },
  { id: "content_approver", label: "Content approver" },
  { id: "designer", label: "Designer" },
  { id: "email_manager", label: "Email manager" },
] as const;

export type TeamRole = (typeof TEAM_ROLES)[number]["id"];

export function teamRoleLabel(id: string | null | undefined) {
  return TEAM_ROLES.find((r) => r.id === id)?.label ?? "Content manager";
}

export type Profile = {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  role: Role;
  team_role: TeamRole;
};

/** The owner is the admin; everyone else is a content manager or a designer. */
export function roleLabel(p: Pick<Profile, "role" | "team_role">) {
  return p.role === "owner" ? "Owner" : teamRoleLabel(p.team_role);
}

/** Designers and email managers don't create posts, blogs or ideas (enforced in the database too). */
export function canCreateContent(p: Pick<Profile, "role" | "team_role">) {
  return p.role === "owner" || (p.team_role !== "designer" && p.team_role !== "email_manager");
}

/**
 * Who can move cards into Ready for schedule and Done: the owner and content approvers,
 * and for emails also email managers (enforced in the database too).
 */
export function canApprove(p: Pick<Profile, "role" | "team_role">, kind: ContentKind = "post") {
  return (
    p.role === "owner" || p.team_role === "content_approver" || (kind === "email" && p.team_role === "email_manager")
  );
}

/** Email managers work on emails only: no posts, blogs or post ideas (enforced in the database too). */
export function isEmailManager(p: Pick<Profile, "role" | "team_role">) {
  return p.role !== "owner" && p.team_role === "email_manager";
}

/** Pages the owner can open or close for each team role on the Permissions page. */
export const APP_PAGES = [
  { id: "board", label: "Board", href: "/board", hint: "The kanban board of all posts and blogs.", open: true },
  { id: "blogs", label: "Blogs", href: "/blogs", hint: "Blog list, new blogs and blog ideas.", open: true },
  { id: "calendar", label: "Calendar", href: "/calendar", hint: "The marketing calendar and post ideas.", open: true },
  { id: "campaigns", label: "Campaigns", href: "/campaigns", hint: "Campaign list, details and settings.", open: true },
  {
    id: "guidelines",
    label: "Content guidelines",
    href: "/guidelines",
    hint: "Tone, audiences and posting rules.",
    open: true,
  },
  {
    id: "updates",
    label: "Daily update",
    href: "/updates",
    hint: "Generates the Slack summary for the team.",
    open: false,
  },
  {
    id: "emails",
    label: "Broadcast emails",
    href: "/emails",
    hint: "HTML email templates: create, edit and delete them.",
    open: false,
  },
] as const;

export type AppPage = (typeof APP_PAGES)[number]["id"];

/** Which pages each team role can open. */
export type PageAccess = Record<TeamRole, Record<AppPage, boolean>>;

/** Email managers start with Board, Calendar and Broadcast emails only; other roles with each page's default. */
export function pageDefault(role: TeamRole, page: (typeof APP_PAGES)[number]) {
  if (role === "email_manager") return page.id === "board" || page.id === "calendar" || page.id === "emails";
  return page.open;
}

/** The owner can open every page; everyone else follows the Permissions page. */
export function canOpenPage(p: Pick<Profile, "role" | "team_role">, page: AppPage, access: PageAccess) {
  return p.role === "owner" || access[p.team_role]?.[page] === true;
}

export function isDesigner(p: Pick<Profile, "role" | "team_role">) {
  return p.role !== "owner" && p.team_role === "designer";
}

export type GraphicStatus = "requested" | "delivered";

/** Social posts and blogs share one table and one workflow, but are kept apart everywhere in the app. */
export type ContentKind = "post" | "blog" | "email";

/** Where a post, blog or email lives in the app. */
export function contentPath(item: { id: string; kind?: ContentKind | null }) {
  if (item.kind === "blog") return `/blogs/${item.id}`;
  if (item.kind === "email") return `/emails/${item.id}`;
  return `/content/${item.id}`;
}

/** What a card in the Done column is called for each kind. */
export function doneLabel(kind: ContentKind) {
  return kind === "email" ? "Done / Sent" : "Done / Posted";
}

/**
 * Who a card is waiting on: the reviewer while it's in Ready for review (the assignee if no
 * reviewer is set), otherwise the assignee. The board's person filter uses this.
 */
export function waitingOnId(item: Pick<Content, "status" | "assignee_id" | "reviewer_id">) {
  if (item.status === "ready_for_review") return item.reviewer_id ?? item.assignee_id;
  return item.assignee_id;
}

/** Rough reading time for a blog body (200 words a minute). */
export function readingMinutes(text: string | null | undefined) {
  // Blog text is HTML from the editor (or plain text in older blogs): count words, not tags.
  const words = htmlToText(text).trim().split(/\s+/).filter(Boolean).length;
  return { words, minutes: words ? Math.max(1, Math.round(words / 200)) : 0 };
}

export type Content = {
  id: string;
  kind: ContentKind;
  title: string;
  brief: string | null;
  status: ContentStatus;
  platforms: Platform[];
  copy_linkedin: string | null;
  copy_x: string | null;
  /** Optional first reply the same X account posts under the post (the rest of the details). No limit. */
  copy_x_reply: string | null;
  copy_instagram: string | null;
  /** One copy for both Mastodon and Facebook, up to 500 characters. */
  copy_mastodon: string | null;
  hashtags: string | null;
  link_url: string | null;
  /** Blogs only: the article text and SEO keywords. */
  body: string | null;
  keywords: string | null;
  /** Emails only: subject line, inbox preview text and the HTML template. */
  email_subject: string | null;
  email_preheader: string | null;
  email_html: string | null;
  images: string[];
  author_id: string | null;
  assignee_id: string | null;
  reviewer_id: string | null;
  publish_at: string | null;
  position: number;
  campaign_id: string | null;
  /** Designer asked for a graphic, if any. */
  designer_id: string | null;
  graphic_status: GraphicStatus | null;
  graphic_note: string | null;
  graphic_requested_at: string | null;
  created_at: string;
  updated_at: string;
};

export type PostIdea = {
  id: string;
  idea_date: string;
  text: string;
  platforms: Platform[];
  created_by: string;
  created_at: string;
  /** The Todo card created with this idea. */
  content_id: string | null;
  campaign_id: string | null;
};

export const CAMPAIGN_STATUSES = [
  { id: "planning", label: "Planning" },
  { id: "active", label: "Active" },
  { id: "finished", label: "Finished" },
] as const;

export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number]["id"];

export function campaignStatusLabel(id: string) {
  return CAMPAIGN_STATUSES.find((s) => s.id === id)?.label ?? id;
}

/** Campaign colours. Used as markers (dots, bars), never behind text. */
export const CAMPAIGN_COLORS = [
  { value: "#0462d2", label: "Blue" },
  { value: "#f86802", label: "Orange" },
  { value: "#38d9f5", label: "Cyan" },
  { value: "#0342a5", label: "Deep blue" },
  { value: "#1a8a5a", label: "Green" },
  { value: "#7a4fd8", label: "Purple" },
  { value: "#d6336c", label: "Pink" },
  { value: "#031a4b", label: "Navy" },
] as const;

export type Campaign = {
  id: string;
  name: string;
  brief: string | null;
  start_date: string | null;
  end_date: string | null;
  color: string;
  default_hashtags: string | null;
  default_link: string | null;
  /** utm_campaign for this campaign's links, e.g. dac27_speaker_promotion. */
  utm_campaign: string | null;
  status: CampaignStatus;
  created_by: string | null;
  created_at: string;
};

const shortDate = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/** "1 Nov 2026 - 30 Jan 2027", or a fallback when dates are missing. */
export function campaignDateRange(c: Pick<Campaign, "start_date" | "end_date">) {
  const f = (d: string) => {
    const [y, m, day] = d.split("-").map(Number);
    return shortDate.format(new Date(y, m - 1, day));
  };
  if (c.start_date && c.end_date) return `${f(c.start_date)} - ${f(c.end_date)}`;
  if (c.start_date) return `From ${f(c.start_date)}`;
  if (c.end_date) return `Until ${f(c.end_date)}`;
  return "No dates set";
}

export type CommentKind = "comment" | "change_request" | "status";

export const MAX_COMMENT_IMAGES = 4;
/** 10 MB, the content-images bucket limit. */
export const MAX_COMMENT_IMAGE_BYTES = 10 * 1024 * 1024;

export type ContentComment = {
  id: string;
  content_id: string;
  author_id: string | null;
  kind: CommentKind;
  body: string;
  /** Storage paths in the content-images bucket (up to MAX_COMMENT_IMAGES). */
  images: string[];
  resolved: boolean;
  resolved_by: string | null;
  resolved_at: string | null;
  created_at: string;
};

/** Per-card counts shown on the board. */
export type CommentCounts = { comments: number; openRequests: number };

/** A row on the owner's team list: an allowed Google email and whether they've signed in yet. */
export type TeamMember = {
  email: string;
  role: Role;
  team_role: TeamRole;
  added_at: string;
  joined: boolean;
  user_id: string | null;
  full_name: string | null;
  avatar_url: string | null;
};

/** One platform of a post sent to Buffer or LinkedIn (owner only). */
export type Publication = {
  id: string;
  content_id: string;
  platform: "linkedin" | "instagram" | "mastodon" | "facebook";
  provider: "buffer" | "linkedin";
  status: "scheduled" | "posting" | "posted" | "failed" | "cancelled";
  scheduled_for: string;
  external_id: string | null;
  external_url: string | null;
  error: string | null;
  posted_at: string | null;
  updated_at: string;
};

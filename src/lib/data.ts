import "server-only";

import { cache } from "react";
import { unstable_cache } from "next/cache";
import { redirect } from "next/navigation";
import { createClient as createTokenClient } from "@supabase/supabase-js";

import { SHARED_CACHE, type SharedTag } from "@/lib/shared-cache";
import { createClient } from "@/lib/supabase/server";
import { APP_PAGES, TEAM_ROLES, canOpenPage, isEmailManager, pageDefault } from "@/lib/types";
import type {
  AppPage,
  Campaign,
  CommentCounts,
  Content,
  ContentKind,
  ContentComment,
  PostIdea,
  PageAccess,
  Profile,
  Publication,
  TeamMember,
} from "@/lib/types";

/** The signed-in user's access token, read from the session cookie (no network call). */
const accessToken = cache(async (): Promise<string | null> => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
});

/**
 * Data every signed-in person sees the same way (team, campaigns, comment counts) is cached on the
 * server and shared across requests, instead of being fetched from Supabase on every page.
 * The cache can't read cookies, so the query runs with the current person's access token
 * (row level security still applies), and the token is kept out of the cache key.
 * Edits call refreshShared() so changes show straight away; the time limit is a safety net.
 */
async function sharedQuery<T>(
  tag: SharedTag,
  run: (db: ReturnType<typeof createTokenClient>) => Promise<T>,
  /** For data whose rows depend on what the person may see: people with the same scope share one entry. */
  scope = "all",
) {
  const token = await accessToken();
  if (!token) redirect("/login");
  const cached = unstable_cache(
    () =>
      run(
        createTokenClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
        }),
      ),
    ["shared", tag, scope],
    { tags: [tag], revalidate: SHARED_CACHE[tag] },
  );
  return cached();
}

/** The signed-in user's profile. Redirects to /login when signed out. */
export const getCurrentProfile = cache(async (): Promise<Profile> => {
  const supabase = await createClient();
  // Verified locally from the session token, so no extra round trip to Supabase Auth.
  const { data: auth } = await supabase.auth.getClaims();
  const userId = auth?.claims?.sub;
  if (!userId) redirect("/login");

  // The allowlist check and the profile load run together.
  const [{ data: allowed }, { data }] = await Promise.all([
    // Removed from the team list since signing in: end the session.
    supabase.rpc("am_i_allowed"),
    supabase.from("profiles").select("id, full_name, avatar_url, role, team_role").eq("id", userId).single(),
  ]);
  if (!allowed) redirect("/auth/signout?error=removed");

  return (
    (data as Profile | null) ?? {
      id: userId,
      full_name: (auth?.claims?.email as string | undefined) ?? null,
      avatar_url: null,
      role: "member",
      team_role: "content_manager",
    }
  );
});

export const getTeam = cache((): Promise<Profile[]> =>
  sharedQuery("team", async (db) => {
    const { data, error } = await db
      .from("profiles")
      .select("id, full_name, avatar_url, role, team_role")
      .order("full_name");
    if (error) throw new Error(error.message);
    return (data as Profile[] | null) ?? [];
  }),
);

/** Which pages each team role can open: the Permissions page's settings, with defaults filled in. */
export const getPageAccess = cache((): Promise<PageAccess> =>
  sharedQuery("page-access", async (db) => {
    const { data, error } = await db.from("page_access").select("team_role, page, allowed");
    if (error) throw new Error(error.message);
    const access = Object.fromEntries(
      TEAM_ROLES.map((r) => [r.id, Object.fromEntries(APP_PAGES.map((p) => [p.id, pageDefault(r.id, p)]))]),
    ) as PageAccess;
    for (const row of (data ?? []) as { team_role: string; page: string; allowed: boolean }[]) {
      const role = access[row.team_role as keyof PageAccess];
      if (role && row.page in role) role[row.page as AppPage] = row.allowed;
    }
    return access;
  }),
);

/** Sends people who can't open a page back to My work. Call at the top of each protected page. */
export async function requirePage(page: AppPage): Promise<Profile> {
  const [me, access] = await Promise.all([getCurrentProfile(), getPageAccess()]);
  if (!canOpenPage(me, page, access)) redirect(`/?no-access=${page}`);
  return me;
}

/** Every post, blog or email (by kind), for the boards and the Blogs and Emails pages. */
export async function getAllContent(kind: ContentKind = "post"): Promise<Content[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("content").select("*").eq("kind", kind).order("position");
  if (error) throw new Error(error.message);
  return (data as Content[]) ?? [];
}

export async function getContent(id: string): Promise<Content | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("content").select("*").eq("id", id).maybeSingle();
  return (data as Content | null) ?? null;
}

export async function getContentBetween(
  fromIso: string,
  toIso: string,
  kind: ContentKind = "post",
): Promise<Content[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content")
    .select("*")
    // The calendar shows one kind at a time: posts, or emails. Blogs aren't on it.
    .eq("kind", kind)
    .gte("publish_at", fromIso)
    .lt("publish_at", toIso)
    .order("publish_at");
  if (error) throw new Error(error.message);
  return (data as Content[]) ?? [];
}

export async function getIdeasBetween(fromDate: string, toDate: string): Promise<PostIdea[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("post_ideas")
    .select("*")
    .gte("idea_date", fromDate)
    .lte("idea_date", toDate)
    .order("created_at");
  if (error) throw new Error(error.message);
  return (data as PostIdea[]) ?? [];
}

export const getCampaigns = cache((): Promise<Campaign[]> =>
  sharedQuery("campaigns", async (db) => {
    const { data, error } = await db
      .from("campaigns")
      .select("*")
      .order("start_date", { ascending: true, nullsFirst: false });
    if (error) throw new Error(error.message);
    return (data as Campaign[]) ?? [];
  }),
);

export async function getCampaign(id: string): Promise<Campaign | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("campaigns").select("*").eq("id", id).maybeSingle();
  return (data as Campaign | null) ?? null;
}

export async function getCampaignContent(id: string): Promise<Content[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content")
    .select("*")
    .eq("campaign_id", id)
    .order("publish_at", { ascending: true, nullsFirst: false });
  if (error) throw new Error(error.message);
  return (data as Content[]) ?? [];
}

export async function getComments(contentId: string): Promise<ContentComment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("content_comments")
    .select("*")
    .eq("content_id", contentId)
    .order("created_at");
  if (error) throw new Error(error.message);
  return (data as ContentComment[]) ?? [];
}

/** Comment and open change-request counts for every card, keyed by content id. */
export const getCommentCounts = cache(async (): Promise<Record<string, CommentCounts>> => {
  // Comments follow their post, blog or email, so people who see different kinds get different counts.
  const [me, access] = await Promise.all([getCurrentProfile(), getPageAccess()]);
  const scope = `${isEmailManager(me) ? "no-posts" : "posts"}:${canOpenPage(me, "emails", access) ? "emails" : "no-emails"}`;
  return sharedQuery(
    "comment-counts",
    async (db) => {
      const { data, error } = await db
        .from("content_comments")
        .select("content_id, kind, resolved")
        .in("kind", ["comment", "change_request"]);
      if (error) throw new Error(error.message);
      const counts: Record<string, CommentCounts> = {};
      for (const r of (data ?? []) as Pick<ContentComment, "content_id" | "kind" | "resolved">[]) {
        const c = (counts[r.content_id] ??= { comments: 0, openRequests: 0 });
        c.comments += 1;
        if (r.kind === "change_request" && !r.resolved) c.openRequests += 1;
      }
      return counts;
    },
    scope,
  );
});

/** Everyone on the allowlist, for the owner's Team access page. */
export async function getTeamMembers(): Promise<TeamMember[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("team_members");
  if (error) throw new Error(error.message);
  return (data as TeamMember[]) ?? [];
}

/** Posts assigned to one person, posts waiting for their review, and graphics asked of them. */
export async function getWorkFor(
  userId: string,
): Promise<{ assigned: Content[]; toReview: Content[]; graphics: Content[] }> {
  const supabase = await createClient();
  const [assigned, toReview, graphics] = await Promise.all([
    supabase
      .from("content")
      .select("*")
      .eq("assignee_id", userId)
      .order("publish_at", { ascending: true, nullsFirst: false }),
    supabase
      .from("content")
      .select("*")
      .eq("reviewer_id", userId)
      .eq("status", "ready_for_review")
      .order("publish_at", { ascending: true, nullsFirst: false }),
    supabase
      .from("content")
      .select("*")
      .eq("designer_id", userId)
      .not("graphic_status", "is", null)
      .order("publish_at", { ascending: true, nullsFirst: false }),
  ]);
  if (assigned.error) throw new Error(assigned.error.message);
  if (toReview.error) throw new Error(toReview.error.message);
  if (graphics.error) throw new Error(graphics.error.message);
  return {
    assigned: (assigned.data as Content[]) ?? [],
    toReview: (toReview.data as Content[]) ?? [],
    graphics: (graphics.data as Content[]) ?? [],
  };
}

/** Team members who can open a page: for emails, the only people who can be an email's assignee or reviewer. */
export async function getTeamWith(page: AppPage): Promise<Profile[]> {
  const [team, access] = await Promise.all([getTeam(), getPageAccess()]);
  return team.filter((p) => canOpenPage(p, page, access));
}

/** Owner only: how each platform of a post was published, and what's set up to publish with. */
export async function getPublishing(contentId: string) {
  const supabase = await createClient();
  const [pubs, settings, linkedin] = await Promise.all([
    supabase.from("publications").select("*").eq("content_id", contentId).order("platform"),
    supabase.from("integration_settings").select("buffer_channels, linkedin_author_name").eq("id", 1).maybeSingle(),
    supabase.rpc("linkedin_status"),
  ]);
  return {
    publications: (pubs.data ?? []) as Publication[],
    bufferChannels: Object.keys((settings.data?.buffer_channels as Record<string, unknown> | null) ?? {}),
    linkedinAs: (linkedin.data as { connected?: boolean } | null)?.connected
      ? (settings.data?.linkedin_author_name as string | null)
      : null,
  };
}

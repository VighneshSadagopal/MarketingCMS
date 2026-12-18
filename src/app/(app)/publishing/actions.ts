"use server";

import { revalidatePath } from "next/cache";

import { getContent, getCurrentProfile } from "@/lib/data";
import { bufferConfigured, createBufferPost, deleteBufferPost, type BufferService } from "@/lib/publishing/buffer";
import { composePost } from "@/lib/publishing/text";
import { createClient } from "@/lib/supabase/server";
import { contentPath, type Content } from "@/lib/types";

/** Everything here is owner only (the database allows only the owner to change publications too). */

type Result = { ok: true; message: string } | { ok: false; error: string };
type PubPlatform = "linkedin" | BufferService;
type Settings = {
  buffer_org_id: string | null;
  buffer_channels: Partial<Record<BufferService, { id: string; name: string }>>;
};

const imageUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/content-images/${path}`;

async function ownerOnly() {
  const me = await getCurrentProfile();
  if (me.role !== "owner") throw new Error("Only the owner can publish.");
  return me;
}

function textFor(item: Content, platform: PubPlatform) {
  if (platform === "linkedin") return composePost(item.copy_linkedin, item.hashtags, item.link_url);
  if (platform === "instagram") return composePost(item.copy_instagram, item.hashtags);
  return composePost(item.copy_mastodon, item.hashtags, item.link_url);
}

const label: Record<PubPlatform, string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  mastodon: "Mastodon",
  facebook: "Facebook",
};

/** Sends one platform's post: to Buffer now (scheduled there), or queued for the LinkedIn publisher. */
async function sendOne(item: Content, platform: PubPlatform, settings: Settings) {
  const supabase = await createClient();
  const when = item.publish_at && new Date(item.publish_at) > new Date() ? new Date(item.publish_at) : new Date();
  const base = {
    content_id: item.id,
    platform,
    provider: platform === "linkedin" ? "linkedin" : "buffer",
    scheduled_for: when.toISOString(),
    external_id: null as string | null,
    external_url: null,
    error: null as string | null,
    attempts: 0,
    posted_at: null,
    status: "scheduled",
    updated_at: new Date().toISOString(),
  };

  if (platform !== "linkedin") {
    try {
      const channel = settings.buffer_channels[platform];
      if (!bufferConfigured() || !settings.buffer_org_id || !channel) {
        throw new Error(`No Buffer channel is chosen for ${label[platform]} (Integrations page).`);
      }
      const text = textFor(item, platform);
      if (!text)
        throw new Error(`This post has no ${platform === "instagram" ? "Instagram" : "Mastodon / Facebook"} copy.`);
      const post = await createBufferPost({
        orgId: settings.buffer_org_id,
        channelId: channel.id,
        service: platform,
        text,
        imageUrls: item.images.map(imageUrl),
        dueAt: when,
      });
      base.external_id = post.id;
    } catch (e) {
      base.status = "failed";
      base.error = e instanceof Error ? e.message : "Buffer didn't take the post.";
    }
  } else if (!textFor(item, "linkedin")) {
    base.status = "failed";
    base.error = "This post has no LinkedIn copy.";
  }

  const { error } = await supabase.from("publications").upsert(base, { onConflict: "content_id,platform" });
  if (error) throw new Error(error.message);
  return base.status === "failed" ? `${label[platform]}: ${base.error}` : null;
}

/** Owner: schedule an approved post on LinkedIn and, through Buffer, Instagram, Mastodon and Facebook. */
export async function schedulePublishing(contentId: string): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const item = await getContent(contentId);
    if (!item || item.kind !== "post") return { ok: false, error: "Only posts can be published." };
    if (item.status !== "ready_for_schedule")
      return { ok: false, error: "Approve the post first (Ready for schedule)." };
    if (!item.publish_at) return { ok: false, error: "Set a target publish date first." };

    const [{ data: settings }, { data: linkedin }, { data: existing }] = await Promise.all([
      supabase.from("integration_settings").select("buffer_org_id, buffer_channels").eq("id", 1).single(),
      supabase.rpc("linkedin_status"),
      supabase.from("publications").select("platform, status").eq("content_id", contentId),
    ]);
    const busy = new Set(
      (existing ?? []).filter((p) => ["scheduled", "posting", "posted"].includes(p.status)).map((p) => p.platform),
    );

    const targets: PubPlatform[] = [];
    const notes: string[] = [];
    if (item.platforms.includes("linkedin")) {
      if ((linkedin as { connected?: boolean } | null)?.connected) targets.push("linkedin");
      else notes.push("LinkedIn isn't connected yet (Integrations page).");
    }
    if (item.platforms.includes("instagram")) targets.push("instagram");
    if (item.platforms.includes("mastodon")) targets.push("mastodon", "facebook");
    if (item.platforms.includes("x")) notes.push("X isn't connected: post it yourself.");

    const todo = targets.filter((t) => !busy.has(t));
    if (todo.length === 0) {
      return { ok: false, error: notes[0] ?? "Everything on this post is already scheduled or posted." };
    }
    const failures = (
      await Promise.all(
        todo.map((t) => sendOne(item, t, (settings ?? { buffer_org_id: null, buffer_channels: {} }) as Settings)),
      )
    ).filter(Boolean) as string[];

    revalidatePath(contentPath(item));
    const sent = todo.length - failures.length;
    if (sent === 0) return { ok: false, error: [...failures, ...notes].join(" ") };
    return {
      ok: true,
      message: [`Scheduled on ${sent} platform${sent === 1 ? "" : "s"}.`, ...failures, ...notes].join(" "),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't schedule." };
  }
}

/** Owner: try a failed platform again. */
export async function retryPublication(id: string): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const { data: pub } = await supabase
      .from("publications")
      .select("content_id, platform, status")
      .eq("id", id)
      .single();
    if (!pub || pub.status !== "failed") return { ok: false, error: "Only a failed platform can be retried." };
    const item = await getContent(pub.content_id);
    if (!item) return { ok: false, error: "Post not found." };
    const { data: settings } = await supabase
      .from("integration_settings")
      .select("buffer_org_id, buffer_channels")
      .eq("id", 1)
      .single();
    const failure = await sendOne(item, pub.platform as PubPlatform, settings as Settings);
    revalidatePath(contentPath(item));
    return failure
      ? { ok: false, error: failure }
      : { ok: true, message: `${label[pub.platform as PubPlatform]} scheduled again.` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't retry." };
  }
}

/** Owner: stop a platform that hasn't gone out yet (removes it from Buffer's queue too). */
export async function cancelPublication(id: string): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const { data: pub } = await supabase
      .from("publications")
      .select("content_id, platform, provider, status, external_id")
      .eq("id", id)
      .single();
    if (!pub || !["scheduled", "failed"].includes(pub.status)) {
      return { ok: false, error: "Only a scheduled or failed platform can be cancelled." };
    }
    if (pub.provider === "buffer" && pub.status === "scheduled" && pub.external_id) {
      await deleteBufferPost(pub.external_id);
    }
    const { error } = await supabase
      .from("publications")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return { ok: false, error: error.message };
    const item = await getContent(pub.content_id);
    if (item) revalidatePath(contentPath(item));
    return { ok: true, message: `${label[pub.platform as PubPlatform]} cancelled.` };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't cancel." };
  }
}

/** Owner: which Buffer channel each platform goes to. */
export async function saveBufferChannels(input: {
  orgId: string;
  channels: Partial<Record<BufferService, { id: string; name: string }>>;
}): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const { error } = await supabase
      .from("integration_settings")
      .update({ buffer_org_id: input.orgId, buffer_channels: input.channels, updated_at: new Date().toISOString() })
      .eq("id", 1);
    if (error) return { ok: false, error: error.message };
    revalidatePath("/integrations");
    return { ok: true, message: "Buffer channels saved." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save." };
  }
}

/** Owner: post on LinkedIn as the profile or a company page. */
export async function setLinkedInAuthor(urn: string): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const { error } = await supabase.rpc("linkedin_set_author", { p_urn: urn });
    if (error) return { ok: false, error: error.message };
    revalidatePath("/integrations");
    return { ok: true, message: "LinkedIn will post as the account you chose." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't save." };
  }
}

export async function disconnectLinkedIn(): Promise<Result> {
  try {
    await ownerOnly();
    const supabase = await createClient();
    const { error } = await supabase.rpc("linkedin_disconnect");
    if (error) return { ok: false, error: error.message };
    revalidatePath("/integrations");
    return { ok: true, message: "LinkedIn disconnected." };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't disconnect." };
  }
}

import { timingSafeEqual } from "node:crypto";

import { createClient } from "@supabase/supabase-js";

import { getBufferPost } from "@/lib/publishing/buffer";
import { linkedinPublish } from "@/lib/publishing/linkedin";
import { composePost, linkedinCommentary } from "@/lib/publishing/text";

export const runtime = "nodejs";
// Image uploads to LinkedIn can take a while.
export const maxDuration = 60;

type LinkedInJob = {
  id: string;
  content_id: string;
  copy: string | null;
  hashtags: string | null;
  link: string | null;
  images: string[] | null;
  title: string;
};
type Due = {
  linkedin: LinkedInJob[];
  buffer: { id: string; external_id: string }[];
  linkedin_token: string | null;
  linkedin_expires_at: string | null;
  linkedin_author: string | null;
};

function sameSecret(a: string | null, b: string | undefined) {
  if (!a || !b) return false;
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const imageUrl = (path: string) =>
  `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/content-images/${path}`;

/**
 * Called every 5 minutes by the database (cron job publish-due): posts due LinkedIn posts and
 * checks whether Buffer has sent the posts it was given. Results go back through publishing_result.
 */
export async function POST(request: Request) {
  const secret = process.env.PUSH_WEBHOOK_SECRET;
  if (!sameSecret(request.headers.get("x-publish-secret"), secret)) {
    return Response.json({ error: "Not allowed" }, { status: 401 });
  }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  const { data, error } = await db.rpc("publishing_due", { p_secret: secret });
  if (error) return Response.json({ error: error.message }, { status: 500 });
  const due = data as Due;

  const report = (
    id: string,
    status: "scheduled" | "posted" | "failed",
    extra: { id?: string; url?: string; error?: string } = {},
  ) =>
    db.rpc("publishing_result", {
      p_secret: secret,
      p_id: id,
      p_status: status,
      p_external_id: extra.id ?? null,
      p_external_url: extra.url ?? null,
      p_error: extra.error ?? null,
    });

  let posted = 0;
  let failed = 0;
  for (const job of due.linkedin) {
    try {
      if (!due.linkedin_token || !due.linkedin_author)
        throw new Error("LinkedIn isn't connected. Connect it on the Integrations page.");
      if (due.linkedin_expires_at && new Date(due.linkedin_expires_at) < new Date()) {
        throw new Error("LinkedIn connection expired. Reconnect LinkedIn on the Integrations page.");
      }
      const text = composePost(job.copy, job.hashtags, job.link);
      if (!text) throw new Error("This post has no LinkedIn copy.");
      const res = await linkedinPublish({
        token: due.linkedin_token,
        author: due.linkedin_author,
        commentary: linkedinCommentary(text),
        imageUrls: (job.images ?? []).map(imageUrl),
        title: job.title,
      });
      await report(job.id, "posted", { id: res.urn, url: res.url });
      posted += 1;
    } catch (e) {
      await report(job.id, "failed", { error: e instanceof Error ? e.message : "LinkedIn post failed" });
      failed += 1;
    }
  }

  let checked = 0;
  if (process.env.BUFFER_API_KEY) {
    for (const p of due.buffer) {
      try {
        const post = await getBufferPost(p.external_id);
        checked += 1;
        if (post.status === "sent") await report(p.id, "posted", { url: post.externalLink ?? undefined });
        else if (post.status === "error")
          await report(p.id, "failed", { error: post.error?.message ?? "Buffer couldn't publish it." });
      } catch {
        // Try again on the next run.
      }
    }
  }

  return Response.json({ posted, failed, checked });
}

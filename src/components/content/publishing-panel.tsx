"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, RotateCw, Send, X as XIcon } from "lucide-react";
import { toast } from "sonner";

import { cancelPublication, retryPublication, schedulePublishing } from "@/app/(app)/publishing/actions";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { ContentStatus, Publication } from "@/lib/types";

const NAMES: Record<Publication["platform"], string> = {
  linkedin: "LinkedIn",
  instagram: "Instagram",
  mastodon: "Mastodon",
  facebook: "Facebook",
};

const STATUS: Record<Publication["status"], { label: string; dot: string }> = {
  scheduled: { label: "Scheduled", dot: "#0462d2" },
  posting: { label: "Posting…", dot: "#0462d2" },
  posted: { label: "Posted", dot: "#031a4b" },
  failed: { label: "Failed", dot: "#f86802" },
  cancelled: { label: "Cancelled", dot: "#ffffff" },
};

const when = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * Owner only: send an approved post to LinkedIn and (through Buffer) Instagram, Mastodon and
 * Facebook at its target time, and see how each one went.
 */
export function PublishingPanel({
  contentId,
  status,
  publishAt,
  platforms,
  publications,
  bufferChannels,
  linkedinAs,
}: {
  contentId: string;
  status: ContentStatus;
  publishAt: string | null;
  platforms: string[];
  publications: Publication[];
  bufferChannels: string[];
  linkedinAs: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
      router.refresh();
    });

  // What this post would go to, and whether that's set up.
  const wanted = [
    ...(platforms.includes("linkedin")
      ? [{ id: "linkedin", ready: !!linkedinAs, via: linkedinAs ? `as ${linkedinAs}` : "not connected" }]
      : []),
    ...(platforms.includes("instagram")
      ? [{ id: "instagram", ready: bufferChannels.includes("instagram"), via: "via Buffer" }]
      : []),
    ...(platforms.includes("mastodon")
      ? [
          { id: "mastodon", ready: bufferChannels.includes("mastodon"), via: "via Buffer" },
          { id: "facebook", ready: bufferChannels.includes("facebook"), via: "via Buffer" },
        ]
      : []),
  ] as { id: Publication["platform"]; ready: boolean; via: string }[];
  const byPlatform = new Map(publications.map((p) => [p.platform, p]));
  const open = wanted.filter((w) => {
    const p = byPlatform.get(w.id);
    return !p || p.status === "cancelled";
  });
  const canSchedule = status === "ready_for_schedule" && !!publishAt && open.some((w) => w.ready);
  const dateChanged = publications.some(
    (p) =>
      p.status === "scheduled" &&
      publishAt &&
      Math.abs(new Date(p.scheduled_for).getTime() - new Date(publishAt).getTime()) > 60_000 &&
      new Date(publishAt) > new Date(),
  );

  if (wanted.length === 0 && publications.length === 0) return null;

  return (
    <section
      aria-labelledby="publishing-h"
      className="flex flex-col gap-4 rounded-2xl border border-border bg-white px-6 py-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="publishing-h" className="text-xl font-extrabold">
            Publishing <span className="text-sm font-semibold text-muted-foreground">(owner only)</span>
          </h2>
          <p className="text-[13px] text-muted-foreground">
            LinkedIn posts directly; Instagram, Mastodon and Facebook go through Buffer. Each goes out at the target
            time, and the card moves to Done / Posted when all are out.{" "}
            <Link href="/integrations" className="font-semibold text-blue-600">
              Integrations
            </Link>
          </p>
        </div>
        <Button
          type="button"
          disabled={!canSchedule || pending}
          onClick={() => run(() => schedulePublishing(contentId))}
        >
          <Send strokeWidth={2.5} />
          {pending ? "Working…" : publications.length ? "Schedule the rest" : "Schedule publishing"}
        </Button>
      </div>

      {status !== "ready_for_schedule" && status !== "done" ? (
        <p className="rounded-md bg-ice-100 px-3 py-2 text-[13px] font-semibold">
          Approve the post first: publishing opens in Ready for schedule.
        </p>
      ) : !publishAt ? (
        <p className="rounded-md bg-ice-100 px-3 py-2 text-[13px] font-semibold">Set a target publish date first.</p>
      ) : null}
      {dateChanged ? (
        <p className="rounded-md border-l-4 border-orange-500 bg-orange-500/10 px-3 py-2 text-[13px] font-semibold">
          The target date changed after scheduling. Cancel and schedule again to use the new date.
        </p>
      ) : null}

      <ul className="flex flex-col divide-y divide-border">
        {wanted.map((w) => {
          const p = byPlatform.get(w.id);
          const meta = p ? STATUS[p.status] : null;
          return (
            <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                <span className="font-bold">
                  {NAMES[w.id]} <span className="text-[13px] font-semibold text-muted-foreground">{w.via}</span>
                </span>
                <span className="text-[13px] text-muted-foreground">
                  {!p
                    ? w.ready
                      ? "Not scheduled yet"
                      : w.id === "linkedin"
                        ? "Connect LinkedIn on the Integrations page"
                        : "Choose a Buffer channel on the Integrations page"
                    : p.status === "posted"
                      ? `Posted ${when.format(new Date(p.posted_at ?? p.updated_at))}`
                      : p.status === "failed"
                        ? p.error
                        : p.status === "cancelled"
                          ? "Cancelled"
                          : `Goes out ${when.format(new Date(p.scheduled_for))}`}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {meta ? (
                  <Badge variant="outline">
                    <span
                      aria-hidden
                      className="size-2 rounded-full"
                      style={{ background: meta.dot, boxShadow: "inset 0 0 0 1px rgba(3,26,75,0.35)" }}
                    />
                    {meta.label}
                  </Badge>
                ) : null}
                {p?.external_url ? (
                  <Button asChild size="sm" variant="outline">
                    <a href={p.external_url} target="_blank" rel="noreferrer">
                      <ExternalLink strokeWidth={2.5} />
                      View post
                    </a>
                  </Button>
                ) : null}
                {p?.status === "failed" ? (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => run(() => retryPublication(p.id))}
                  >
                    <RotateCw strokeWidth={2.5} />
                    Retry
                  </Button>
                ) : null}
                {p && (p.status === "scheduled" || p.status === "failed") ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => run(() => cancelPublication(p.id))}
                  >
                    <XIcon strokeWidth={2.5} />
                    Cancel
                  </Button>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {platforms.includes("x") ? (
        <p className="text-[13px] text-muted-foreground">X isn&apos;t connected, so post the X copy yourself.</p>
      ) : null}
    </section>
  );
}

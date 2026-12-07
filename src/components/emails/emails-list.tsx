"use client";

import Link from "next/link";
import { CalendarDays, Mail } from "lucide-react";

import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { doneLabel, statusMeta, type Content, type Profile } from "@/lib/types";

const when = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/** Emails, soonest target date first; undated ones last. */
export function EmailsList({ emails, team }: { emails: Content[]; team: Profile[] }) {
  const byId = new Map(team.map((p) => [p.id, p]));
  const sorted = [...emails].sort((a, b) => {
    if (!a.publish_at) return b.publish_at ? 1 : 0;
    if (!b.publish_at) return -1;
    return a.publish_at.localeCompare(b.publish_at);
  });

  if (sorted.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-white p-6">
        <span className="font-bold">No broadcast emails yet.</span>
        <p className="text-sm text-muted-foreground">Create one with New email. The HTML can come later.</p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {sorted.map((e) => {
        const meta = statusMeta(e.status);
        const reviewing = e.status === "ready_for_review";
        const personId = reviewing ? (e.reviewer_id ?? e.assignee_id) : e.assignee_id;
        const person = personId ? byId.get(personId) : undefined;
        return (
          <li key={e.id}>
            <Link
              href={`/emails/${e.id}`}
              className="flex flex-col gap-2 rounded-xl border border-border bg-white p-4 text-navy-800 no-underline hover:border-input"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2 font-bold">
                  <Mail className="size-4 shrink-0 text-blue-600" strokeWidth={2.5} aria-hidden />
                  {e.title}
                </span>
                <Badge variant="outline">
                  <span
                    aria-hidden
                    className="size-2 rounded-full"
                    style={{ background: meta.dot, boxShadow: "inset 0 0 0 1px rgba(3,26,75,0.35)" }}
                  />
                  {e.status === "done" ? doneLabel("email") : meta.label}
                </Badge>
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {e.email_subject ? (
                  <>
                    <span className="font-semibold text-navy-800">Subject:</span> {e.email_subject}
                  </>
                ) : (
                  "No subject line yet"
                )}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-semibold text-muted-foreground">
                <span className="flex items-center gap-1">
                  <CalendarDays className="size-3.5 text-blue-600" strokeWidth={2.5} aria-hidden />
                  {e.publish_at ? `Target ${when.format(new Date(e.publish_at))}` : "No target date"}
                  {e.email_html?.trim() ? "" : " · No HTML yet"}
                </span>
                {person ? (
                  <span className="flex items-center gap-1.5">
                    <UserAvatar profile={person} className="size-6 text-[10px]" />
                    {reviewing ? "Reviewer: " : ""}
                    {person.full_name ?? "Team member"}
                  </span>
                ) : (
                  <span>{reviewing ? "No reviewer" : "Unassigned"}</span>
                )}
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

"use client";

import Link from "next/link";
import { CalendarDays, Mail } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { emailStatusMeta, type BroadcastEmail } from "@/lib/types";

const when = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export function EmailsList({ emails }: { emails: BroadcastEmail[] }) {
  if (emails.length === 0) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-2xl border border-border bg-white p-6">
        <span className="font-bold">No broadcast emails yet.</span>
        <p className="text-sm text-muted-foreground">Create one with New email and paste in its HTML.</p>
      </div>
    );
  }
  return (
    <ul className="flex flex-col gap-3">
      {emails.map((e) => {
        const meta = emailStatusMeta(e.status);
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
                  {meta.label}
                </Badge>
              </div>
              <p className="truncate text-sm text-muted-foreground">
                {e.subject ? (
                  <>
                    <span className="font-semibold text-navy-800">Subject:</span> {e.subject}
                  </>
                ) : (
                  "No subject line yet"
                )}
              </p>
              <span className="flex items-center gap-1 text-[13px] font-semibold text-muted-foreground">
                <CalendarDays className="size-3.5 text-blue-600" strokeWidth={2.5} aria-hidden />
                {e.send_at ? `Target ${when.format(new Date(e.send_at))}` : "No target date"}
                {e.html.trim() ? "" : " · No HTML yet"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

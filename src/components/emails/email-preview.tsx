"use client";

import { useState } from "react";
import { Monitor, Smartphone } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** An inbox-style header (subject and preview text) over the email's HTML, at desktop or mobile width. */
export function EmailPreview({
  subject,
  preheader,
  html,
  headingLevel = "h2",
}: {
  subject: string | null | undefined;
  preheader: string | null | undefined;
  html: string | null | undefined;
  headingLevel?: "h2" | "h3";
}) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const Heading = headingLevel;
  return (
    <section aria-labelledby="email-preview-h" className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Heading id="email-preview-h" className="text-xl font-extrabold">
          Preview
        </Heading>
        <div role="group" aria-label="Preview width" className="flex gap-1">
          {(
            [
              ["desktop", Monitor, "Desktop"],
              ["mobile", Smartphone, "Mobile"],
            ] as const
          ).map(([id, Icon, label]) => (
            <Button
              key={id}
              type="button"
              size="sm"
              variant={device === id ? "default" : "outline"}
              aria-pressed={device === id}
              onClick={() => setDevice(id)}
            >
              <Icon strokeWidth={2.5} />
              {label}
            </Button>
          ))}
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border bg-white">
        <div className="flex flex-col gap-0.5 border-b border-border px-4 py-3 font-[system-ui]">
          <span className="text-[13px] text-muted-foreground">From DrupalAsia</span>
          <span className="truncate text-[15px] font-bold">{subject?.trim() || "No subject line yet"}</span>
          {preheader?.trim() ? <span className="truncate text-[13px] text-muted-foreground">{preheader}</span> : null}
        </div>
        <div className="flex justify-center bg-ice-100 p-3">
          {html?.trim() ? (
            <iframe
              title="Email preview"
              // No scripts, forms or same-origin access: the template can't touch the app.
              sandbox=""
              srcDoc={html}
              className={cn(
                "h-[70vh] min-h-[480px] bg-white",
                device === "mobile" ? "w-[375px] max-w-full rounded-lg border border-border" : "w-full",
              )}
            />
          ) : (
            <p className="flex h-60 items-center text-sm font-semibold text-muted-foreground">
              No HTML yet. Add it to see the email here.
            </p>
          )}
        </div>
      </div>
    </section>
  );
}

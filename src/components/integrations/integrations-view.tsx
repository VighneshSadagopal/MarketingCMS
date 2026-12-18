"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, Link2, Unplug } from "lucide-react";
import { toast } from "sonner";

import { disconnectLinkedIn, saveBufferChannels, setLinkedInAuthor } from "@/app/(app)/publishing/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { BufferChannel, BufferService } from "@/lib/publishing/buffer";

const NONE = "none";
const SERVICES: { id: BufferService; label: string }[] = [
  { id: "instagram", label: "Instagram" },
  { id: "mastodon", label: "Mastodon" },
  { id: "facebook", label: "Facebook" },
];

const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function IntegrationsView({
  bufferConfigured,
  bufferError,
  bufferOrgs,
  settings,
  linkedin,
  linkedinConfigured,
  linkedinPageAccess,
  linkedinMessage,
  linkedinOk,
  daysLeft,
}: {
  bufferConfigured: boolean;
  bufferError: string | null;
  bufferOrgs: { id: string; name: string; channels: BufferChannel[] }[];
  settings: {
    bufferOrgId: string | null;
    bufferChannels: Record<string, { id: string; name: string }>;
    linkedinAuthorUrn: string | null;
  };
  linkedin: {
    connected: boolean;
    member_urn?: string;
    member_name?: string;
    expires_at?: string;
    organizations?: { urn: string; name: string }[];
  };
  linkedinConfigured: boolean;
  linkedinPageAccess: boolean;
  linkedinMessage: string | null;
  linkedinOk: boolean;
  /** Days until the LinkedIn connection expires (worked out on the server). */
  daysLeft: number | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [orgId, setOrgId] = useState(settings.bufferOrgId ?? bufferOrgs[0]?.id ?? "");
  const [channels, setChannels] = useState<Record<string, string>>(
    Object.fromEntries(SERVICES.map((s) => [s.id, settings.bufferChannels[s.id]?.id ?? NONE])),
  );
  const org = bufferOrgs.find((o) => o.id === orgId);

  const run = (fn: () => Promise<{ ok: true; message: string } | { ok: false; error: string }>) =>
    start(async () => {
      const res = await fn();
      if (res.ok) toast.success(res.message);
      else toast.error(res.error);
      router.refresh();
    });

  function saveBuffer() {
    const map: Partial<Record<BufferService, { id: string; name: string }>> = {};
    for (const s of SERVICES) {
      const ch = org?.channels.find((c) => c.id === channels[s.id]);
      if (ch) map[s.id] = { id: ch.id, name: ch.displayName || ch.name };
    }
    run(() => saveBufferChannels({ orgId, channels: map }));
  }

  const expires = linkedin.expires_at ? new Date(linkedin.expires_at) : null;
  const authors = linkedin.connected
    ? [
        { urn: linkedin.member_urn!, name: `${linkedin.member_name} (your profile)` },
        ...(linkedin.organizations ?? []).map((o) => ({ urn: o.urn, name: `${o.name} (page)` })),
      ]
    : [];

  return (
    <>
      <Card aria-labelledby="buffer-h">
        <div className="flex flex-col gap-1">
          <h2 id="buffer-h" className="text-xl font-extrabold">
            Buffer: Instagram, Mastodon, Facebook
          </h2>
          <p className="text-sm text-muted-foreground">
            Posts are scheduled in Buffer for their target time and Buffer publishes them. Mastodon and Facebook both
            use the post&apos;s Mastodon / Facebook copy. Buffer&apos;s free plan holds up to 10 scheduled posts per
            channel at a time.
          </p>
        </div>
        {!bufferConfigured ? (
          <Notice>
            Add your Buffer API key in Vercel as a Secret named <code>BUFFER_API_KEY</code> (create it at
            publish.buffer.com/settings/api with all scopes ticked), then redeploy.
          </Notice>
        ) : bufferError ? (
          <Notice>{bufferError}</Notice>
        ) : (
          <div className="flex flex-col gap-5">
            {bufferOrgs.length > 1 ? (
              <div className="flex max-w-sm flex-col gap-2">
                <Label id="buffer-org">Buffer organization</Label>
                <Select value={orgId} onValueChange={setOrgId}>
                  <SelectTrigger aria-labelledby="buffer-org">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {bufferOrgs.map((o) => (
                      <SelectItem key={o.id} value={o.id}>
                        {o.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-5">
              {SERVICES.map((s) => {
                const options = (org?.channels ?? []).filter((c) => c.service.toLowerCase() === s.id);
                return (
                  <div key={s.id} className="flex flex-col gap-2">
                    <Label id={`buffer-${s.id}`}>{s.label}</Label>
                    <Select value={channels[s.id]} onValueChange={(v) => setChannels((c) => ({ ...c, [s.id]: v }))}>
                      <SelectTrigger aria-labelledby={`buffer-${s.id}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NONE}>Don&apos;t publish here</SelectItem>
                        {options.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.displayName || c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {options.length === 0 ? (
                      <span className="text-[13px] text-muted-foreground">No {s.label} channel in Buffer yet.</span>
                    ) : null}
                  </div>
                );
              })}
            </div>
            <Button type="button" className="self-start" disabled={pending || !orgId} onClick={saveBuffer}>
              Save Buffer channels
            </Button>
          </div>
        )}
      </Card>

      <Card aria-labelledby="linkedin-h">
        <div className="flex flex-col gap-1">
          <h2 id="linkedin-h" className="text-xl font-extrabold">
            LinkedIn (direct)
          </h2>
          <p className="text-sm text-muted-foreground">
            The app posts on LinkedIn at each post&apos;s target time (checked every 5 minutes).
            {linkedinPageAccess
              ? " Page access is on: pages you manage can be chosen below."
              : " It posts as your profile; posting as the DrupalAsia page needs LinkedIn's approval first."}
          </p>
        </div>
        {linkedinMessage ? (
          <p
            role="status"
            className={
              linkedinOk
                ? "flex items-center gap-2 rounded-md bg-ice-100 px-3 py-2 text-sm font-semibold"
                : "flex items-center gap-2 rounded-md border-l-4 border-orange-500 bg-orange-500/10 px-3 py-2 text-sm font-semibold"
            }
          >
            {linkedinOk ? (
              <CheckCircle2 className="size-4 text-blue-600" aria-hidden />
            ) : (
              <AlertTriangle className="size-4 text-orange-500" aria-hidden />
            )}
            {linkedinMessage}
          </p>
        ) : null}
        {!linkedinConfigured ? (
          <Notice>
            Add <code>LINKEDIN_CLIENT_ID</code> and <code>LINKEDIN_CLIENT_SECRET</code> (Secret) in Vercel, then
            redeploy.
          </Notice>
        ) : linkedin.connected ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm">
              Connected as <strong>{linkedin.member_name}</strong>
              {expires ? (
                <>
                  {" "}
                  · access ends {dateFmt.format(expires)}
                  {daysLeft !== null && daysLeft <= 7 ? (
                    <strong className="text-orange-500"> (in {Math.max(daysLeft, 0)} days: reconnect)</strong>
                  ) : null}
                </>
              ) : null}
            </p>
            <div className="flex max-w-md flex-col gap-2">
              <Label id="linkedin-author">Post as</Label>
              <Select
                value={settings.linkedinAuthorUrn ?? undefined}
                onValueChange={(v) => run(() => setLinkedInAuthor(v))}
              >
                <SelectTrigger aria-labelledby="linkedin-author">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {authors.map((a) => (
                    <SelectItem key={a.urn} value={a.urn}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href="/api/linkedin/connect">
                  <Link2 strokeWidth={2.5} />
                  Reconnect
                </a>
              </Button>
              <Button type="button" variant="ghost" disabled={pending} onClick={() => run(() => disconnectLinkedIn())}>
                <Unplug strokeWidth={2.5} />
                Disconnect
              </Button>
            </div>
          </div>
        ) : (
          <Button asChild className="self-start">
            <a href="/api/linkedin/connect">
              <Link2 strokeWidth={2.5} />
              Connect LinkedIn
            </a>
          </Button>
        )}
      </Card>
    </>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-md border-l-4 border-orange-500 bg-orange-500/10 px-3 py-2 text-sm font-semibold">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-500" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

import { redirect } from "next/navigation";

import { IntegrationsView } from "@/components/integrations/integrations-view";
import { getCurrentProfile } from "@/lib/data";
import { bufferConfigured, getBufferAccount } from "@/lib/publishing/buffer";
import { linkedinConfigured, linkedinPageAccess } from "@/lib/publishing/linkedin";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Integrations · DrupalAsia Marketing CMS" };

const LINKEDIN_MESSAGES: Record<string, string> = {
  connected: "LinkedIn is connected.",
  "not-configured": "Add LINKEDIN_CLIENT_ID and LINKEDIN_CLIENT_SECRET in Vercel first.",
  expired: "The LinkedIn sign-in took too long. Try again.",
  cancelled: "LinkedIn sign-in was cancelled.",
};

/** Whole days from now until a date (negative once it has passed). */
function daysUntil(iso: string | null | undefined) {
  return iso ? Math.ceil((new Date(iso).getTime() - Date.now()) / 86400000) : null;
}

export default async function IntegrationsPage({ searchParams }: { searchParams: Promise<{ linkedin?: string }> }) {
  const me = await getCurrentProfile();
  if (me.role !== "owner") redirect("/");
  const { linkedin: result } = await searchParams;
  const supabase = await createClient();
  const [{ data: settings }, { data: linkedin }] = await Promise.all([
    supabase.from("integration_settings").select("*").eq("id", 1).maybeSingle(),
    supabase.rpc("linkedin_status"),
  ]);

  let buffer: Awaited<ReturnType<typeof getBufferAccount>> = [];
  let bufferError: string | null = null;
  if (bufferConfigured()) {
    try {
      buffer = await getBufferAccount();
    } catch (e) {
      bufferError = e instanceof Error ? e.message : "Couldn't reach Buffer.";
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="font-label text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          Owner only
        </span>
        <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">Integrations</h1>
        <p className="text-[15px] text-muted-foreground">
          Where approved posts are published: Instagram, Mastodon and Facebook through Buffer, and LinkedIn directly.
          Only you can schedule publishing, from a post&apos;s page once it&apos;s in Ready for schedule.
        </p>
      </div>
      <IntegrationsView
        bufferConfigured={bufferConfigured()}
        bufferError={bufferError}
        bufferOrgs={buffer}
        settings={{
          bufferOrgId: (settings?.buffer_org_id as string | null) ?? null,
          bufferChannels: (settings?.buffer_channels as Record<string, { id: string; name: string }>) ?? {},
          linkedinAuthorUrn: (settings?.linkedin_author_urn as string | null) ?? null,
        }}
        linkedin={
          linkedin as {
            connected: boolean;
            member_urn?: string;
            member_name?: string;
            expires_at?: string;
            organizations?: { urn: string; name: string }[];
          }
        }
        linkedinConfigured={linkedinConfigured()}
        linkedinPageAccess={linkedinPageAccess()}
        linkedinMessage={result ? (LINKEDIN_MESSAGES[result] ?? `LinkedIn: ${result}`) : null}
        linkedinOk={result === "connected"}
        daysLeft={daysUntil((linkedin as { expires_at?: string } | null)?.expires_at)}
      />
    </div>
  );
}

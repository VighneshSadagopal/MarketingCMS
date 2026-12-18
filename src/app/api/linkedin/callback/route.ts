import { cookies } from "next/headers";
import { NextResponse } from "next/server";

import { getCurrentProfile } from "@/lib/data";
import { linkedinExchangeCode, linkedinMember, linkedinPages } from "@/lib/publishing/linkedin";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

/** LinkedIn sends you back here after you approve; the connection is saved for the publisher. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const back = (result: string) => {
    const res = NextResponse.redirect(`${url.origin}/integrations?linkedin=${encodeURIComponent(result)}`);
    res.cookies.delete({ name: "li_oauth_state", path: "/api/linkedin" });
    return res;
  };

  const me = await getCurrentProfile();
  if (me.role !== "owner") return NextResponse.redirect(`${url.origin}/`);
  const state = (await cookies()).get("li_oauth_state")?.value;
  if (url.searchParams.get("error")) return back(url.searchParams.get("error_description") ?? "cancelled");
  if (!state || state !== url.searchParams.get("state")) return back("expired");
  const code = url.searchParams.get("code");
  if (!code) return back("cancelled");

  try {
    const token = await linkedinExchangeCode(code, `${url.origin}/api/linkedin/callback`);
    const [member, pages] = await Promise.all([linkedinMember(token.access_token), linkedinPages(token.access_token)]);
    const supabase = await createClient();
    const { error } = await supabase.rpc("linkedin_save_connection", {
      p_access_token: token.access_token,
      p_refresh_token: token.refresh_token ?? null,
      p_expires_at: new Date(Date.now() + (token.expires_in ?? 60 * 86400) * 1000).toISOString(),
      p_member_urn: member.urn,
      p_member_name: member.name,
      p_organizations: pages,
      p_scopes: token.scope ?? null,
    });
    if (error) return back(error.message);
    return back("connected");
  } catch (e) {
    return back(e instanceof Error ? e.message : "failed");
  }
}

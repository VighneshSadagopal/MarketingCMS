import { randomBytes } from "node:crypto";

import { NextResponse } from "next/server";

import { getCurrentProfile } from "@/lib/data";
import { linkedinAuthorizeUrl, linkedinConfigured } from "@/lib/publishing/linkedin";

export const runtime = "nodejs";

/** Owner only: sends you to LinkedIn to connect the account the app posts with. */
export async function GET(request: Request) {
  const origin = new URL(request.url).origin;
  const me = await getCurrentProfile();
  if (me.role !== "owner") return NextResponse.redirect(`${origin}/`);
  if (!linkedinConfigured()) return NextResponse.redirect(`${origin}/integrations?linkedin=not-configured`);

  const state = randomBytes(24).toString("base64url");
  const res = NextResponse.redirect(linkedinAuthorizeUrl(`${origin}/api/linkedin/callback`, state));
  res.cookies.set("li_oauth_state", state, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/linkedin",
    maxAge: 600,
  });
  return res;
}

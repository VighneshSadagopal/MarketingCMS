import "server-only";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/** Who is calling the MCP endpoint: a team member, through a token Supabase Auth issued to their connector. */
export type McpCaller = { userId: string; supabase: SupabaseClient };

/** Path of the MCP endpoint. Its OAuth metadata lives under /.well-known/oauth-protected-resource. */
export const MCP_PATH = "/api/mcp";

/** The project's Supabase Auth server, which runs the OAuth 2.1 sign-in for connectors. */
export function authorizationServer() {
  return `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1`;
}

/** The MCP endpoint's own address, as the connector reaches it. */
export function resourceUrl(request: Request) {
  return `${new URL(request.url).origin}${MCP_PATH}`;
}

/** Where connectors read which auth server to use (RFC 9728). */
export function resourceMetadataUrl(request: Request) {
  return `${new URL(request.url).origin}/.well-known/oauth-protected-resource${MCP_PATH}`;
}

/**
 * Checks the request's bearer token and returns a Supabase client that acts as that person, so row level
 * security, triggers and notifications behave exactly as when they use the app. Returns null if the token
 * is missing, invalid or expired, or the person is no longer on the team.
 */
export async function verifyBearer(request: Request): Promise<McpCaller | null> {
  const match = (request.headers.get("authorization") ?? "").match(/^Bearer\s+(\S+)$/i);
  if (!match) return null;
  const token = match[1];

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  // Verifies the signature (with the project's signing keys) and expiry.
  const { data } = await supabase.auth.getClaims(token);
  const claims = data?.claims;
  if (!claims?.sub || claims.role !== "authenticated") return null;

  // Someone removed from Team access keeps a valid token until it expires: refuse it straight away.
  const { data: allowed } = await supabase.rpc("am_i_allowed");
  if (!allowed) return null;

  return { userId: claims.sub, supabase };
}

import { authorizationServer, resourceUrl } from "@/lib/mcp/auth";

/**
 * OAuth protected resource metadata for the MCP endpoint (RFC 9728). Connectors such as Claude read it to
 * find the sign-in server: the project's Supabase Auth OAuth 2.1 server. Served at both
 * /.well-known/oauth-protected-resource and /.well-known/oauth-protected-resource/api/mcp.
 */
export function GET(request: Request) {
  return Response.json(
    {
      resource: resourceUrl(request),
      authorization_servers: [authorizationServer()],
      bearer_methods_supported: ["header"],
      resource_name: "DrupalAsia Marketing CMS",
    },
    { headers: { "Access-Control-Allow-Origin": "*", "Cache-Control": "public, max-age=3600" } },
  );
}

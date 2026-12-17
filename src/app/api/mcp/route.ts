import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";

import { resourceMetadataUrl, verifyBearer } from "@/lib/mcp/auth";
import { createMcpServer } from "@/lib/mcp/server";

export const runtime = "nodejs";
export const maxDuration = 60;

/** Tells the connector where to sign in (MCP authorization spec, RFC 9728). */
function unauthorized(request: Request, hadToken: boolean) {
  const challenge = [
    hadToken ? 'error="invalid_token"' : null,
    `resource_metadata="${resourceMetadataUrl(request)}"`,
  ]
    .filter(Boolean)
    .join(", ");
  return Response.json(
    { error: "unauthorized", error_description: "Sign in to the DrupalAsia Marketing CMS to use this connector." },
    { status: 401, headers: { "WWW-Authenticate": `Bearer ${challenge}` } },
  );
}

/**
 * The MCP endpoint (Streamable HTTP). Each request is handled on its own, with no session kept between
 * requests, which suits serverless functions. Everything runs as the signed-in team member.
 */
async function handle(request: Request) {
  const caller = await verifyBearer(request);
  if (!caller) return unauthorized(request, request.headers.has("authorization"));

  const server = createMcpServer(caller, new URL(request.url).origin);
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  return transport.handleRequest(request);
}

export async function POST(request: Request) {
  return handle(request);
}

export async function GET(request: Request) {
  return handle(request);
}

export async function DELETE(request: Request) {
  return handle(request);
}

import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Pages anyone can open without signing in. /api/mcp checks its own bearer token, and /.well-known
// serves the OAuth metadata that connectors read before they sign in.
const PUBLIC_PATHS = [
  "/login",
  "/auth",
  "/public",
  "/api/push",
  // Called by the database cron job; checks its own secret.
  "/api/publish/run",
  "/api/mcp",
  "/.well-known",
  "/sw.js",
  "/manifest.webmanifest",
];

/** Cookie that brings people back to the connector consent screen after they sign in. */
export const AFTER_LOGIN_COOKIE = "after_login";

/** Refreshes the Supabase session cookie and sends signed-out visitors to /login. */
export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // Do not run code between createServerClient and getClaims(): it keeps the session in sync.
  // getClaims() verifies the session token locally (no round trip to Supabase Auth on every page).
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ? data.claims : null;

  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((p) => path === p || path.startsWith(`${p}/`));

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    // A connector's sign-in lands on /oauth/consent: return there after Google sign-in.
    if (path === "/oauth/consent") {
      redirect.cookies.set(AFTER_LOGIN_COOKIE, `${path}${request.nextUrl.search}`, {
        httpOnly: true,
        sameSite: "lax",
        secure: request.nextUrl.protocol === "https:",
        path: "/",
        maxAge: 60 * 10,
      });
    }
    return redirect;
  }

  if (user && path === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return response;
}

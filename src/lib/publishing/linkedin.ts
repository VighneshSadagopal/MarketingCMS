import "server-only";

import sharp from "sharp";

/**
 * LinkedIn: sign-in (OAuth 2.0) and the Posts API, with the app's LINKEDIN_CLIENT_ID and
 * LINKEDIN_CLIENT_SECRET. Posting as your profile needs the self-serve "Sign In with LinkedIn
 * using OpenID Connect" and "Share on LinkedIn" products. Posting as a company page also needs
 * LinkedIn's approval for the Community Management API; set LINKEDIN_PAGE_ACCESS=true after that.
 */

const API = "https://api.linkedin.com";
// Posts API version (YYYYMM). LinkedIn supports each version for about a year.
const VERSION = "202611";

export function linkedinConfigured() {
  return !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
}

export function linkedinPageAccess() {
  return process.env.LINKEDIN_PAGE_ACCESS === "true";
}

/**
 * Profile mode: the self-serve products (OpenID sign-in + Share on LinkedIn).
 * Page mode: a separate app whose only product is the Community Management API, which has no
 * OpenID sign-in, so the member is read with r_basicprofile instead.
 */
export function linkedinScopes() {
  return linkedinPageAccess()
    ? ["r_basicprofile", "w_member_social", "w_organization_social", "rw_organization_admin"]
    : ["openid", "profile", "w_member_social"];
}

export function linkedinAuthorizeUrl(redirectUri: string, state: string) {
  const u = new URL("https://www.linkedin.com/oauth/v2/authorization");
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", process.env.LINKEDIN_CLIENT_ID ?? "");
  u.searchParams.set("redirect_uri", redirectUri);
  u.searchParams.set("state", state);
  u.searchParams.set("scope", linkedinScopes().join(" "));
  return u.toString();
}

export async function linkedinExchangeCode(code: string, redirectUri: string) {
  const res = await fetch("https://www.linkedin.com/oauth/v2/accessToken", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: process.env.LINKEDIN_CLIENT_ID ?? "",
      client_secret: process.env.LINKEDIN_CLIENT_SECRET ?? "",
    }),
    cache: "no-store",
  });
  const body = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    refresh_token?: string;
    scope?: string;
    error_description?: string;
  };
  if (!res.ok || !body.access_token)
    throw new Error(body.error_description ?? `LinkedIn sign-in failed (${res.status})`);
  return body as { access_token: string; expires_in?: number; refresh_token?: string; scope?: string };
}

function headers(token: string, json = true): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    "LinkedIn-Version": VERSION,
    "X-Restli-Protocol-Version": "2.0.0",
    ...(json ? { "Content-Type": "application/json" } : {}),
  };
}

async function failure(res: Response, what: string) {
  const text = await res.text().catch(() => "");
  let msg = text;
  try {
    msg = (JSON.parse(text) as { message?: string }).message ?? text;
  } catch {}
  if (res.status === 401) return new Error("LinkedIn connection expired. Reconnect LinkedIn on the Integrations page.");
  return new Error(`LinkedIn ${what} failed (${res.status})${msg ? `: ${msg.slice(0, 300)}` : ""}`);
}

/** Who signed in: their member URN and name. */
export async function linkedinMember(token: string) {
  if (linkedinPageAccess()) {
    const res = await fetch(`${API}/v2/me`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!res.ok) throw await failure(res, "profile lookup");
    const u = (await res.json()) as { id: string; localizedFirstName?: string; localizedLastName?: string };
    const name = [u.localizedFirstName, u.localizedLastName].filter(Boolean).join(" ");
    return { urn: `urn:li:person:${u.id}`, name: name || "LinkedIn member" };
  }
  const res = await fetch(`${API}/v2/userinfo`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
  if (!res.ok) throw await failure(res, "profile lookup");
  const u = (await res.json()) as { sub: string; name?: string };
  return { urn: `urn:li:person:${u.sub}`, name: u.name ?? "LinkedIn member" };
}

/** Company pages the member can post for (only with approved page access). */
export async function linkedinPages(token: string): Promise<{ urn: string; name: string }[]> {
  if (!linkedinPageAccess()) return [];
  const res = await fetch(`${API}/rest/organizationAcls?q=roleAssignee&state=APPROVED`, {
    headers: headers(token, false),
    cache: "no-store",
  });
  if (!res.ok) return [];
  const { elements = [] } = (await res.json()) as { elements?: { organization: string; role: string }[] };
  const urns = [
    ...new Set(
      elements
        .filter((e) => ["ADMINISTRATOR", "DIRECT_SPONSORED_CONTENT_POSTER", "CONTENT_ADMIN"].includes(e.role))
        .map((e) => e.organization),
    ),
  ];
  return Promise.all(
    urns.map(async (urn) => {
      const id = urn.split(":").pop();
      const r = await fetch(`${API}/rest/organizations/${id}`, { headers: headers(token, false), cache: "no-store" });
      const o = r.ok ? ((await r.json()) as { localizedName?: string }) : {};
      return { urn, name: o.localizedName ?? `Page ${id}` };
    }),
  );
}

/** Uploads one image (converted to JPEG or PNG when LinkedIn can't take its format) and returns its URN. */
async function uploadImage(token: string, owner: string, url: string): Promise<string> {
  const src = await fetch(url, { cache: "no-store" });
  if (!src.ok) throw new Error(`Couldn't read an image for LinkedIn (${src.status}).`);
  let bytes: Buffer = Buffer.from(await src.arrayBuffer());
  let type = src.headers.get("content-type") ?? "";
  if (!/image\/(jpeg|png|gif)/.test(type)) {
    const img = sharp(bytes);
    const { hasAlpha } = await img.metadata();
    bytes = hasAlpha ? await img.png().toBuffer() : await img.jpeg({ quality: 90 }).toBuffer();
    type = hasAlpha ? "image/png" : "image/jpeg";
  }

  const init = await fetch(`${API}/rest/images?action=initializeUpload`, {
    method: "POST",
    headers: headers(token),
    body: JSON.stringify({ initializeUploadRequest: { owner } }),
    cache: "no-store",
  });
  if (!init.ok) throw await failure(init, "image upload");
  const { value } = (await init.json()) as { value: { uploadUrl: string; image: string } };

  const put = await fetch(value.uploadUrl, {
    method: "PUT",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": type },
    body: new Uint8Array(bytes),
    cache: "no-store",
  });
  if (!put.ok) throw await failure(put, "image upload");
  return value.image;
}

/** Publishes a post now and returns its URN and public link. */
export async function linkedinPublish(input: {
  token: string;
  author: string;
  commentary: string;
  imageUrls: string[];
  title: string;
}): Promise<{ urn: string; url: string }> {
  const images: string[] = [];
  for (const url of input.imageUrls.slice(0, 20)) images.push(await uploadImage(input.token, input.author, url));

  const content =
    images.length === 1
      ? { media: { id: images[0], title: input.title.slice(0, 200) } }
      : images.length > 1
        ? { multiImage: { images: images.map((id) => ({ id, altText: input.title.slice(0, 120) })) } }
        : undefined;

  const res = await fetch(`${API}/rest/posts`, {
    method: "POST",
    headers: headers(input.token),
    body: JSON.stringify({
      author: input.author,
      commentary: input.commentary,
      visibility: "PUBLIC",
      distribution: { feedDistribution: "MAIN_FEED", targetEntities: [], thirdPartyDistributionChannels: [] },
      ...(content ? { content } : {}),
      lifecycleState: "PUBLISHED",
      isReshareDisabledByAuthor: false,
    }),
    cache: "no-store",
  });
  if (!res.ok) throw await failure(res, "post");
  const urn = res.headers.get("x-restli-id") ?? "";
  return { urn, url: urn ? `https://www.linkedin.com/feed/update/${urn}/` : "" };
}

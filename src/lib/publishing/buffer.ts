import "server-only";

/**
 * Buffer's GraphQL API (https://developers.buffer.com), with the personal API key in BUFFER_API_KEY.
 * The key needs the posts and assets scopes (assets:read and assets:write for images).
 */

const API = "https://api.buffer.com";
const UPLOADS = "https://uploads.buffer.com/uploads/url";

export type BufferService = "instagram" | "mastodon" | "facebook";
export type BufferChannel = {
  id: string;
  name: string;
  displayName: string | null;
  service: string;
  avatar: string | null;
};

export function bufferConfigured() {
  return !!process.env.BUFFER_API_KEY;
}

function key() {
  const k = process.env.BUFFER_API_KEY;
  if (!k) throw new Error("Buffer isn't set up: add BUFFER_API_KEY in Vercel.");
  return k;
}

async function gql<T>(query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key()}` },
    body: JSON.stringify({ query, variables }),
    cache: "no-store",
  });
  if (res.status === 401) throw new Error("Buffer refused the API key. Create a new key and update BUFFER_API_KEY.");
  const json = (await res.json().catch(() => null)) as { data?: T; errors?: { message: string }[] } | null;
  if (!res.ok || !json || json.errors?.length || !json.data) {
    throw new Error(`Buffer: ${json?.errors?.[0]?.message ?? `request failed (${res.status})`}`);
  }
  return json.data;
}

/** The Buffer organizations on the key's account, each with its channels. */
export async function getBufferAccount(): Promise<{ id: string; name: string; channels: BufferChannel[] }[]> {
  const { account } = await gql<{ account: { organizations: { id: string; name: string }[] } }>(
    `query { account { organizations { id name } } }`,
  );
  return Promise.all(
    account.organizations.map(async (o) => {
      const { channels } = await gql<{ channels: BufferChannel[] }>(
        `query Channels($org: OrganizationId!) {
          channels(input: { organizationId: $org }) { id name displayName service avatar }
        }`,
        { org: o.id },
      );
      return { id: o.id, name: o.name, channels };
    }),
  );
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Copies an image from a public URL into Buffer and returns its asset id once it's ready. */
async function uploadImage(orgId: string, url: string, index: number): Promise<string> {
  const ext = (url.split("?")[0].match(/\.(jpe?g|png|webp|gif)$/i)?.[1] ?? "jpg").toLowerCase();
  const res = await fetch(UPLOADS, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key()}`, Prefer: "wait=30" },
    body: JSON.stringify({ url, metadata: { name: `image-${index + 1}.${ext}`, organizationId: orgId } }),
    cache: "no-store",
  });
  if (res.status === 403) {
    throw new Error(
      "Buffer's API key can't upload images. Create a key with the assets scopes and update BUFFER_API_KEY.",
    );
  }
  const body = (await res.json().catch(() => ({}))) as { id?: string; status?: string; error?: string };
  if (!res.ok || !body.id) throw new Error(`Buffer couldn't take image ${index + 1}: ${body.error ?? res.status}`);
  if (res.status === 200 && body.status !== "processing") return body.id;

  // Still arriving: ask again, waiting longer each time (about 35 seconds in all).
  for (const wait of [3000, 5000, 8000, 8000, 10000]) {
    await sleep(wait);
    const { assets } = await gql<{ assets: { edges: { node: { id: string; status: string } }[] } }>(
      `query Assets($org: OrganizationId!, $ids: [AssetId!]!) {
        assets(input: { organizationId: $org, ids: $ids }) { edges { node { id status } } }
      }`,
      { org: orgId, ids: [body.id] },
    );
    const status = assets.edges[0]?.node.status;
    if (status === "ready") return body.id;
    if (status === "failed") throw new Error(`Buffer couldn't read image ${index + 1}.`);
  }
  throw new Error(`Buffer is still processing image ${index + 1}. Try again in a minute.`);
}

type PostResult =
  | { __typename: "PostActionSuccess"; post: { id: string; status: string; dueAt: string | null } }
  | { __typename: string; message?: string };

/**
 * Schedules a post on one Buffer channel: at dueAt, or right away when that time has passed.
 * Returns Buffer's post id.
 */
export async function createBufferPost(input: {
  orgId: string;
  channelId: string;
  service: BufferService;
  text: string;
  imageUrls: string[];
  dueAt: Date;
}): Promise<{ id: string; dueAt: string | null }> {
  if (input.service === "instagram" && input.imageUrls.length === 0) {
    throw new Error("Instagram posts need at least one image.");
  }
  const assets = [];
  for (const [i, url] of input.imageUrls.entries()) {
    assets.push({ image: { id: await uploadImage(input.orgId, url, i) } });
  }
  const now = Date.now() + 60_000;
  const metadata =
    input.service === "instagram"
      ? { instagram: { type: "post", shouldShareToFeed: true } }
      : input.service === "facebook"
        ? { facebook: { type: "post" } }
        : undefined;

  const { createPost } = await gql<{ createPost: PostResult }>(
    `mutation Create($input: CreatePostInput!) {
      createPost(input: $input) {
        __typename
        ... on PostActionSuccess { post { id status dueAt } }
        ... on MutationError { message }
      }
    }`,
    {
      input: {
        channelId: input.channelId,
        text: input.text,
        schedulingType: "automatic",
        mode: input.dueAt.getTime() > now ? "customScheduled" : "shareNow",
        ...(input.dueAt.getTime() > now ? { dueAt: input.dueAt.toISOString() } : {}),
        assets,
        ...(metadata ? { metadata } : {}),
        source: "DrupalAsia Marketing CMS",
      },
    },
  );
  if (createPost.__typename !== "PostActionSuccess" || !("post" in createPost)) {
    throw new Error(`Buffer: ${("message" in createPost && createPost.message) || createPost.__typename}`);
  }
  return { id: createPost.post.id, dueAt: createPost.post.dueAt };
}

/** Where a Buffer post is: scheduled, sent (with its live link) or failed (with Buffer's reason). */
export async function getBufferPost(id: string) {
  const { post } = await gql<{
    post: { id: string; status: string; externalLink: string | null; error: { message: string } | null };
  }>(`query Post($id: PostId!) { post(input: { id: $id }) { id status externalLink error { message } } }`, { id });
  return post;
}

/** Removes a scheduled post from Buffer's queue. */
export async function deleteBufferPost(id: string) {
  const { deletePost } = await gql<{ deletePost: { __typename: string; message?: string } }>(
    `mutation Delete($id: PostId!) {
      deletePost(input: { id: $id }) { __typename ... on MutationError { message } }
    }`,
    { id },
  );
  if (deletePost.__typename !== "DeletePostSuccess")
    throw new Error(`Buffer: ${deletePost.message ?? "couldn't delete"}`);
}

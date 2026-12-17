import { redirect } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { createClient } from "@/lib/supabase/server";

import { decideAuthorization } from "./actions";

export const metadata = { title: "Connect an app · DrupalAsia Marketing CMS" };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-16">
      <Card className="w-full max-w-[460px]">{children}</Card>
    </main>
  );
}

function Problem({ text }: { text: string }) {
  return (
    <Shell>
      <CardHeader>
        <CardTitle>Couldn&apos;t connect the app</CardTitle>
        <CardDescription>{text}</CardDescription>
      </CardHeader>
    </Shell>
  );
}

/**
 * The consent screen for the Supabase OAuth 2.1 server (Authentication → OAuth Server → Authorization Path
 * must be /oauth/consent). A connector such as Claude sends people here to approve access to the CMS.
 * The proxy sends signed-out visitors to /login first and brings them back here afterwards.
 */
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ authorization_id?: string; error?: string }>;
}) {
  const { authorization_id: authorizationId, error: decisionError } = await searchParams;
  if (!authorizationId) {
    return <Problem text="This sign-in link is incomplete. Start connecting again from the app you're adding." />;
  }

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims?.sub) redirect("/login");

  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !details) {
    return <Problem text="This request has expired or was already used. Start connecting again from the app you're adding." />;
  }
  // Already approved before: go straight back to the app.
  if (!("authorization_id" in details)) redirect(details.redirect_url);

  let redirectHost = details.redirect_uri;
  try {
    redirectHost = new URL(details.redirect_uri).host;
  } catch {
    // Show the address as given.
  }

  return (
    <Shell>
      <CardHeader>
        <CardTitle>Connect {details.client.name || "this app"} to the Marketing CMS?</CardTitle>
        <CardDescription>Signed in as {details.user.email}</CardDescription>
      </CardHeader>
      <CardContent className="gap-3 text-[15px]">
        <p>
          It will be able to read posts, blogs, emails, campaigns and the team list, and create and update posts,
          blogs and emails as you. It can&apos;t delete anything. Everything it does shows in the app under your name.
        </p>
        <p className="text-sm text-muted-foreground">After you choose, you&apos;ll go back to {redirectHost}.</p>
        {decisionError ? (
          <p role="alert" className="rounded-md border-l-4 border-destructive bg-destructive/10 px-4 py-3 text-sm font-semibold">
            That didn&apos;t go through. Please try again.
          </p>
        ) : null}
      </CardContent>
      <CardFooter>
        <form action={decideAuthorization} className="flex w-full gap-3">
          <input type="hidden" name="authorization_id" value={details.authorization_id} />
          <Button type="submit" name="decision" value="approve" className="flex-1">
            Allow
          </Button>
          <Button type="submit" name="decision" value="deny" variant="outline" className="flex-1">
            Deny
          </Button>
        </form>
      </CardFooter>
    </Shell>
  );
}

"use server";

import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

/** Approves or denies a connector's request to act as the signed-in person, then hands the browser back to it. */
export async function decideAuthorization(formData: FormData) {
  const id = String(formData.get("authorization_id") ?? "");
  if (!id) redirect("/oauth/consent");
  const approve = formData.get("decision") === "approve";

  const supabase = await createClient();
  const { data, error } = approve
    ? await supabase.auth.oauth.approveAuthorization(id, { skipBrowserRedirect: true })
    : await supabase.auth.oauth.denyAuthorization(id, { skipBrowserRedirect: true });
  if (error || !data?.redirect_url) {
    redirect(`/oauth/consent?authorization_id=${encodeURIComponent(id)}&error=failed`);
  }
  redirect(data.redirect_url);
}

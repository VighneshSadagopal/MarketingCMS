"use server";

import { revalidateTag } from "next/cache";

import { getCurrentProfile } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { APP_PAGES, TEAM_ROLES, type PageAccess } from "@/lib/types";

/** Owner only: saves which pages each team role can open. */
export async function savePageAccess(access: PageAccess): Promise<{ ok: true } | { ok: false; error: string }> {
  const me = await getCurrentProfile();
  if (me.role !== "owner") return { ok: false, error: "Only the owner can change permissions." };

  const rows = TEAM_ROLES.flatMap((r) =>
    APP_PAGES.map((p) => ({
      team_role: r.id,
      page: p.id,
      allowed: access[r.id]?.[p.id] === true,
      updated_at: new Date().toISOString(),
    })),
  );
  const supabase = await createClient();
  const { error } = await supabase.from("page_access").upsert(rows, { onConflict: "team_role,page" });
  if (error) return { ok: false, error: error.message };

  revalidateTag("page-access", { expire: 0 });
  return { ok: true };
}

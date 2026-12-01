"use server";

import { headers } from "next/headers";

import { getCurrentProfile, getPageAccess } from "@/lib/data";
import { canOpenPage } from "@/lib/types";
import { buildDailyUpdate } from "@/lib/daily-update";

/** For the owner and roles given the Daily update page: builds the Slack update for the given day (YYYY-MM-DD, India time). */
export async function generateDailyUpdate(
  dayIso: string,
): Promise<{ ok: true; html: string; text: string } | { ok: false; error: string }> {
  const [me, access] = await Promise.all([getCurrentProfile(), getPageAccess()]);
  if (!canOpenPage(me, "updates", access)) return { ok: false, error: "You don't have access to the daily update." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dayIso)) return { ok: false, error: "Pick a valid date." };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "marketing-cms-beryl.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  try {
    return { ok: true, ...(await buildDailyUpdate(dayIso, `${proto}://${host}`)) };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

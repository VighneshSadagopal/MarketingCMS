import { redirect } from "next/navigation";

import { getCurrentProfile } from "@/lib/data";

/** Broadcast emails are owner only for now. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentProfile();
  if (me.role !== "owner") redirect("/");
  return children;
}

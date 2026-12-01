import { redirect } from "next/navigation";

import { PermissionsGrid } from "@/components/permissions/permissions-grid";
import { getCurrentProfile, getPageAccess } from "@/lib/data";

export const metadata = { title: "Permissions · DrupalAsia Marketing CMS" };

export default async function PermissionsPage() {
  const me = await getCurrentProfile();
  if (me.role !== "owner") redirect("/");
  const access = await getPageAccess();

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <div className="flex flex-col gap-2">
        <span className="font-label text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
          Owner only
        </span>
        <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">Permissions</h1>
        <p className="text-[15px] text-muted-foreground">
          Choose which pages each role can open. A closed page disappears from that role&apos;s menu, and opening its
          link takes them back to My work. My work, posts assigned to them and their profile are always open. You can
          open every page.
        </p>
      </div>
      <PermissionsGrid initial={access} />
    </div>
  );
}

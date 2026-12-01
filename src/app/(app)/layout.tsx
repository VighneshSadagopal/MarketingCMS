import { AppHeader } from "@/components/app-header";
import { getCurrentProfile, getPageAccess } from "@/lib/data";
import { APP_PAGES, canOpenPage } from "@/lib/types";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const [profile, access] = await Promise.all([getCurrentProfile(), getPageAccess()]);
  const pages = APP_PAGES.filter((p) => canOpenPage(profile, p.id, access)).map((p) => p.id);
  return (
    <div className="flex min-h-screen flex-col">
      <AppHeader profile={profile} pages={pages} />
      <main className="flex min-w-0 flex-1 flex-col gap-6 p-4 sm:p-8">{children}</main>
    </div>
  );
}

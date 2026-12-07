import Link from "next/link";

import { EmailForm } from "@/components/emails/email-form";
import { getCurrentProfile, getTeamWith } from "@/lib/data";

export const metadata = { title: "New broadcast email · DrupalAsia Marketing CMS" };

export default async function NewEmailPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { date } = await searchParams;
  const [me, team] = await Promise.all([getCurrentProfile(), getTeamWith("emails")]);
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm font-semibold">
        <Link href="/emails" className="text-blue-600">
          Broadcast emails
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <span aria-current="page" className="text-muted-foreground">
          New email
        </span>
      </nav>
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">New broadcast email</h1>
        <p className="text-sm text-muted-foreground">
          Start with a title, date and people; the HTML can come later. New emails go into Todo on the email board.
        </p>
      </div>
      <EmailForm team={team} me={me} defaultDate={date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : undefined} />
    </div>
  );
}

import Link from "next/link";
import { Plus } from "lucide-react";

import { EmailsList } from "@/components/emails/emails-list";
import { Button } from "@/components/ui/button";
import { getAllContent, getTeam } from "@/lib/data";

export const metadata = { title: "Broadcast emails · DrupalAsia Marketing CMS" };

export default async function EmailsPage() {
  const [emails, team] = await Promise.all([getAllContent("email"), getTeam()]);
  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="font-label text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            Email templates
          </span>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">Broadcast emails</h1>
          <p className="text-[15px] text-muted-foreground">
            HTML emails with a target send date, an assignee and a reviewer. They move through the{" "}
            <Link href="/board?view=emails" className="font-semibold text-blue-600">
              email board
            </Link>{" "}
            and show on the email calendar.
          </p>
        </div>
        <Button asChild>
          <Link href="/emails/new">
            <Plus strokeWidth={2.5} />
            New email
          </Link>
        </Button>
      </div>
      <EmailsList emails={emails} team={team} />
    </div>
  );
}

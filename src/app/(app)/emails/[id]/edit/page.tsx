import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { EmailForm } from "@/components/emails/email-form";
import { getContent, getCurrentProfile, getTeamWith } from "@/lib/data";
import { contentPath } from "@/lib/types";

export const metadata = { title: "Edit email · DrupalAsia Marketing CMS" };

export default async function EditEmailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [me, team, item] = await Promise.all([getCurrentProfile(), getTeamWith("emails"), getContent(id)]);
  if (!item) notFound();
  if (item.kind !== "email") redirect(`${contentPath(item)}/edit`);
  return (
    <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-2 text-sm font-semibold">
        <Link href="/emails" className="text-blue-600">
          Broadcast emails
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <Link href={contentPath(item)} className="text-blue-600">
          {item.title}
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <span aria-current="page" className="text-muted-foreground">
          Edit
        </span>
      </nav>
      <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">Edit email</h1>
      <EmailForm team={team} me={me} initial={item} />
    </div>
  );
}

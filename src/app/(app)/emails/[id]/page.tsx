import Link from "next/link";
import { notFound } from "next/navigation";

import { EmailForm } from "@/components/emails/email-form";
import { getBroadcastEmail } from "@/lib/data";

export const metadata = { title: "Broadcast email · DrupalAsia Marketing CMS" };

export default async function EmailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const email = await getBroadcastEmail(id);
  if (!email) notFound();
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
          {email.title}
        </span>
      </nav>
      <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">{email.title}</h1>
      <EmailForm initial={email} />
    </div>
  );
}

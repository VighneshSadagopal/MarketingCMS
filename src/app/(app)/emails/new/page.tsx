import Link from "next/link";

import { EmailForm } from "@/components/emails/email-form";

export const metadata = { title: "New broadcast email · DrupalAsia Marketing CMS" };

export default function NewEmailPage() {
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
          Paste or upload the email&apos;s HTML, add the subject line and pick a target date. The preview shows it as an
          inbox would.
        </p>
      </div>
      <EmailForm />
    </div>
  );
}

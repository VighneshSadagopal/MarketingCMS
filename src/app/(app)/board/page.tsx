import Link from "next/link";

import { KanbanBoard } from "@/components/board/kanban-board";
import { getAllContent, getCampaigns, getCommentCounts, getCurrentProfile, getPageAccess, getTeam } from "@/lib/data";
import { canOpenPage, isEmailManager, type ContentKind } from "@/lib/types";
import { cn } from "@/lib/utils";

export const metadata = { title: "Content board · DrupalAsia Marketing CMS" };

const VIEWS: { kind: ContentKind; label: string; href: string; title: string }[] = [
  { kind: "post", label: "Posts", href: "/board", title: "Content board" },
  { kind: "blog", label: "Blogs", href: "/board?view=blogs", title: "Blog board" },
  { kind: "email", label: "Emails", href: "/board?view=emails", title: "Email board" },
];

export default async function BoardPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const [{ view }, profile, access, team] = await Promise.all([
    searchParams,
    getCurrentProfile(),
    getPageAccess(),
    getTeam(),
  ]);
  // Email managers only have the email board; the Emails view needs access to Broadcast emails.
  const emailsOk = canOpenPage(profile, "emails", access);
  const views = VIEWS.filter((v) => (v.kind === "email" ? emailsOk : !isEmailManager(profile)));
  const wanted: ContentKind = view === "blogs" ? "blog" : view === "emails" ? "email" : "post";
  const kind = views.some((v) => v.kind === wanted) ? wanted : views[0].kind;

  const [content, campaigns, counts] = await Promise.all([getAllContent(kind), getCampaigns(), getCommentCounts()]);
  // The person filter only offers people who can open these cards.
  const people = team.filter((p) => (kind === "email" ? canOpenPage(p, "emails", access) : !isEmailManager(p)));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-2">
          <span className="font-label text-[13px] font-semibold tracking-[0.12em] text-muted-foreground uppercase">
            DrupalAsia Connect India 2027
          </span>
          <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">
            {VIEWS.find((v) => v.kind === kind)!.title}
          </h1>
        </div>
        {/* Posts, blogs and emails have separate boards; this switches between them. */}
        {views.length > 1 ? (
          <nav aria-label="Board" className="flex rounded-md border border-input bg-white p-1">
            {views.map((v) => (
              <Link
                key={v.kind}
                href={v.href}
                aria-current={v.kind === kind ? "page" : undefined}
                className={cn(
                  "rounded-sm px-5 py-2 text-[15px] font-bold no-underline",
                  v.kind === kind ? "bg-navy-800 text-white" : "text-navy-800 hover:bg-ice-100",
                )}
              >
                {v.label}
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
      <KanbanBoard
        key={kind}
        kind={kind}
        initialItems={content}
        team={people}
        me={profile}
        campaigns={kind === "post" ? campaigns : []}
        counts={counts}
      />
    </>
  );
}

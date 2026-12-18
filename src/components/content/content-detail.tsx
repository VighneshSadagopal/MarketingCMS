import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, CheckCircle2, Palette, PencilLine } from "lucide-react";

import { CampaignTag } from "@/components/campaigns/campaign-tag";
import { ActivityFeed } from "@/components/content/activity-feed";
import { DeadlineLabel } from "@/components/content/deadline-label";
import { GraphicActions } from "@/components/content/graphic-actions";
import { BlogPreview } from "@/components/content/blog-preview";
import { EmailPreview } from "@/components/emails/email-preview";
import { SocialPreviews } from "@/components/content/social-previews";
import { PublishingPanel } from "@/components/content/publishing-panel";
import { StatusActions } from "@/components/content/status-actions";
import { UserAvatar } from "@/components/user-avatar";
import { Badge } from "@/components/ui/badge";
import { getCampaigns, getComments, getContent, getCurrentProfile, getPublishing, getTeam } from "@/lib/data";
import { publicImageUrl } from "@/lib/supabase/client";
import {
  canApprove,
  contentPath,
  doneLabel,
  platformLabel,
  readingMinutes,
  statusMeta,
  type ContentKind,
  type Profile,
} from "@/lib/types";

const when = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
  timeZoneName: "short",
});

function Person({ label, profile, suffix }: { label: string; profile?: Profile; suffix?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <dt className="text-[13px] font-semibold text-muted-foreground">{label}</dt>
      <dd className="flex min-h-8 items-center gap-2 text-[15px] font-bold">
        {profile ? (
          <>
            <UserAvatar profile={profile} />
            {profile.full_name ?? "Team member"}
            {suffix ? <span className="font-medium text-muted-foreground">· {suffix}</span> : null}
          </>
        ) : (
          <span className="font-medium text-muted-foreground">Not set</span>
        )}
      </dd>
    </div>
  );
}

/** The page for one post (/content/[id]), blog (/blogs/[id]) or email (/emails/[id]). */
export async function ContentDetail({ id, suggest, kind }: { id: string; suggest?: string; kind: ContentKind }) {
  const [me, team, item, campaigns, comments] = await Promise.all([
    getCurrentProfile(),
    getTeam(),
    getContent(id),
    getCampaigns(),
    getComments(id),
  ]);
  if (!item) notFound();
  // A blog opened at a post URL (or the other way round) goes to its own page.
  if (item.kind !== kind) redirect(contentPath(item));
  const isBlog = item.kind === "blog";
  const isEmail = item.kind === "email";
  const back = isBlog
    ? { href: "/blogs", label: "Blogs" }
    : isEmail
      ? { href: "/emails", label: "Broadcast emails" }
      : { href: "/board", label: "Board" };

  const byId = new Map(team.map((p) => [p.id, p]));
  const author = item.author_id ? byId.get(item.author_id) : undefined;
  const reviewer = item.reviewer_id ? byId.get(item.reviewer_id) : undefined;
  const assignee = item.assignee_id ? byId.get(item.assignee_id) : undefined;
  const designer = item.designer_id ? byId.get(item.designer_id) : undefined;
  const canDeliver = item.graphic_status === "requested" && (item.designer_id === me.id || me.role === "owner");
  const meta = statusMeta(item.status);
  const imageUrls = item.images.map((p) => publicImageUrl("content-images", p));
  const isOwner = me.role === "owner";
  const campaign = item.campaign_id ? campaigns.find((c) => c.id === item.campaign_id) : undefined;
  const openRequests = comments.filter((c) => c.kind === "change_request" && !c.resolved);
  // Publishing to LinkedIn and Buffer is the owner's alone.
  const publishing = isOwner && item.kind === "post" ? await getPublishing(item.id) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-6">
      <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-sm font-semibold">
        <Link href={back.href} className="text-blue-600">
          {back.label}
        </Link>
        <span aria-hidden className="text-muted-foreground">
          /
        </span>
        <span aria-current="page" className="text-muted-foreground">
          {item.title}
        </span>
      </nav>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] leading-tight font-extrabold tracking-[-0.01em]">{item.title}</h1>
            <Badge variant="outline" className="px-3 py-1 text-[13px]">
              <span
                aria-hidden
                className="size-2.5 rounded-full shadow-[inset_0_0_0_1.5px_rgba(3,26,75,0.35)]"
                style={{ background: meta.dot }}
              />
              {item.status === "done" ? doneLabel(item.kind) : meta.label}
            </Badge>
          </div>
          {campaign ? (
            <Link
              href={`/campaigns/${campaign.id}`}
              className="self-start no-underline"
              aria-label={`Campaign: ${campaign.name}`}
            >
              <CampaignTag campaign={campaign} className="px-3 py-1 text-[13px] hover:border-input" />
            </Link>
          ) : null}
          <DeadlineLabel item={item} showDetail className="self-start" />
          {item.brief ? <p className="max-w-3xl text-sm text-muted-foreground">{item.brief}</p> : null}
          {item.graphic_status ? (
            <div
              className={
                item.graphic_status === "requested"
                  ? "flex max-w-3xl flex-col gap-3 rounded-md border-l-4 border-cyan-300 bg-ice-100 px-4 py-3"
                  : "flex max-w-3xl flex-col gap-3 rounded-md border-l-4 border-blue-600 bg-ice-100 px-4 py-3"
              }
            >
              <span className="flex items-center gap-2 text-sm font-bold">
                {item.graphic_status === "requested" ? (
                  <Palette className="size-4 text-blue-600" strokeWidth={2.5} aria-hidden />
                ) : (
                  <CheckCircle2 className="size-4 text-blue-600" strokeWidth={2.5} aria-hidden />
                )}
                {item.graphic_status === "requested"
                  ? `Graphic requested from ${designer?.full_name ?? "a designer"}`
                  : `Graphic delivered by ${designer?.full_name ?? "the designer"}`}
              </span>
              {item.graphic_note ? <p className="text-sm">{item.graphic_note}</p> : null}
              {canDeliver ? <GraphicActions id={item.id} hasImages={item.images.length > 0} /> : null}
            </div>
          ) : null}
          {openRequests.length ? (
            <a
              href="#activity"
              className="flex items-center gap-2 self-start rounded-md border-l-4 border-orange-500 bg-orange-500/10 px-3 py-2 text-sm font-bold text-navy-800 no-underline"
            >
              <PencilLine className="size-4 text-orange-500" strokeWidth={2.5} aria-hidden />
              {openRequests.length} open change {openRequests.length === 1 ? "request" : "requests"}: see review notes
            </a>
          ) : null}
        </div>
        <StatusActions
          id={item.id}
          kind={item.kind}
          status={item.status}
          openSuggest={suggest === "1"}
          canApprove={canApprove(me, item.kind)}
          canDelete={isOwner || item.author_id === me.id}
        />
      </div>

      <dl className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-6 rounded-2xl border border-border bg-white px-6 py-5">
        <Person label="Author" profile={author} />
        <Person label="Assignee" profile={assignee} />
        <Person label="Reviewer" profile={reviewer} suffix={reviewer?.role === "owner" ? "Owner" : undefined} />
        {item.graphic_status ? (
          <Person
            label="Designer"
            profile={designer}
            suffix={item.graphic_status === "requested" ? "Graphic requested" : "Delivered"}
          />
        ) : null}
        <div className="flex flex-col gap-2">
          <dt className="text-[13px] font-semibold text-muted-foreground">
            {isEmail ? "Target send" : "Target publish"}
          </dt>
          <dd className="flex min-h-8 items-center gap-2 text-[15px] font-bold">
            <CalendarDays className="size-[18px] text-blue-600" strokeWidth={2.5} aria-hidden />
            {item.publish_at ? when.format(new Date(item.publish_at)) : "Not scheduled"}
          </dd>
        </div>
        {isEmail ? (
          <div className="flex flex-col gap-2">
            <dt className="text-[13px] font-semibold text-muted-foreground">Subject line</dt>
            <dd className="flex min-h-8 items-center text-[15px] font-bold">
              {item.email_subject ?? <span className="font-medium text-muted-foreground">Not set</span>}
            </dd>
          </div>
        ) : isBlog ? (
          <div className="flex flex-col gap-2">
            <dt className="text-[13px] font-semibold text-muted-foreground">Length</dt>
            <dd className="flex min-h-8 items-center gap-2 text-[15px] font-bold">
              {readingMinutes(item.body).words
                ? `${readingMinutes(item.body).words} words · ${readingMinutes(item.body).minutes} min read`
                : "Not written yet"}
            </dd>
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <dt className="text-[13px] font-semibold text-muted-foreground">Platforms</dt>
            <dd className="flex min-h-8 flex-wrap items-center gap-1.5">
              {item.platforms.map((p) => (
                <Badge key={p}>{platformLabel(p)}</Badge>
              ))}
            </dd>
          </div>
        )}
      </dl>

      {publishing ? (
        <PublishingPanel
          contentId={item.id}
          status={item.status}
          publishAt={item.publish_at}
          platforms={item.platforms}
          {...publishing}
        />
      ) : null}

      {isEmail ? (
        <EmailPreview subject={item.email_subject} preheader={item.email_preheader} html={item.email_html} />
      ) : isBlog ? (
        <BlogPreview item={item} imageUrls={imageUrls} />
      ) : (
        <SocialPreviews item={item} imageUrls={imageUrls} />
      )}

      <ActivityFeed contentId={item.id} comments={comments} team={team} me={me} />
    </div>
  );
}

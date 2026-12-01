import { MyWork } from "@/components/my-work/my-work";
import { APP_PAGES } from "@/lib/types";
import { getCampaigns, getCurrentProfile, getTeam, getWorkFor } from "@/lib/data";

export const metadata = { title: "My work · DrupalAsia Marketing CMS" };

/** Homepage: the signed-in person's assigned posts, progress and completed work. The owner can view anyone's. */
export default async function MyWorkPage({
  searchParams,
}: {
  searchParams: Promise<{ person?: string; "no-access"?: string }>;
}) {
  const { person, "no-access": noAccess } = await searchParams;
  const deniedPage = APP_PAGES.find((p) => p.id === noAccess);
  const [me, team, campaigns] = await Promise.all([getCurrentProfile(), getTeam(), getCampaigns()]);

  const isOwner = me.role === "owner";
  const viewing = (isOwner && person ? team.find((p) => p.id === person) : undefined) ?? me;
  const { assigned, toReview, graphics } = await getWorkFor(viewing.id);

  return (
    <>
      {deniedPage ? (
        <p role="status" className="rounded-md border border-orange-500 bg-white px-4 py-3 text-sm font-semibold">
          You don&apos;t have access to {deniedPage.label}. Ask the owner if you need it.
        </p>
      ) : null}
      <MyWork
        me={me}
        viewing={viewing}
        team={isOwner ? team : []}
        assigned={assigned}
        toReview={toReview}
        graphics={graphics}
        campaigns={campaigns}
      />
    </>
  );
}

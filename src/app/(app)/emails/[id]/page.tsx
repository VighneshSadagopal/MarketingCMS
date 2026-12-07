import { ContentDetail } from "@/components/content/content-detail";

export const metadata = { title: "Broadcast email · DrupalAsia Marketing CMS" };

export default async function EmailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ suggest?: string }>;
}) {
  const [{ id }, { suggest }] = await Promise.all([params, searchParams]);
  return <ContentDetail id={id} suggest={suggest} kind="email" />;
}

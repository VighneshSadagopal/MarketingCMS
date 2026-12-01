import { requirePage } from "@/lib/data";

/** The owner, plus any role given Broadcast emails on the Permissions page (closed by default). */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePage("emails");
  return children;
}

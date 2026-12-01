import { requirePage } from "@/lib/data";

/** Only roles the owner has given this page to (on the Permissions page) can open it. */
export default async function Layout({ children }: { children: React.ReactNode }) {
  await requirePage("guidelines");
  return children;
}

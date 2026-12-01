"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { APP_PAGES, type AppPage } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Menu names, where they differ from the page names on the Permissions page. */
const NAV_LABEL: Partial<Record<AppPage, string>> = { updates: "Updates" };

/** My work, then the pages this person can open (set on the Permissions page). */
export function MainNav({ pages, isOwner = false }: { pages: AppPage[]; isOwner?: boolean }) {
  const pathname = usePathname();
  const links = [
    { href: "/", label: "My work" },
    ...APP_PAGES.filter((p) => pages.includes(p.id)).map((p) => ({ href: p.href, label: NAV_LABEL[p.id] ?? p.label })),
    // Owner only for now; not on the Permissions page yet.
    ...(isOwner ? [{ href: "/emails", label: "Emails" }] : []),
  ];
  return (
    <nav aria-label="Main" className="flex gap-1">
      {links.map((l) => {
        const active =
          l.href === "/"
            ? pathname === "/"
            : l.href === "/board"
              ? pathname.startsWith("/board") || /^\/content\/(?!new)/.test(pathname)
              : pathname.startsWith(l.href);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "border-b-2 px-3 py-3 text-[15px] no-underline",
              active
                ? "border-cyan-300 font-bold text-white"
                : "border-transparent font-semibold text-ice-100/70 hover:text-white",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

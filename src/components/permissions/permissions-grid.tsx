"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { savePageAccess } from "@/app/(app)/permissions/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { APP_PAGES, TEAM_ROLES, type AppPage, type PageAccess, type TeamRole } from "@/lib/types";

export function PermissionsGrid({ initial }: { initial: PageAccess }) {
  const router = useRouter();
  const [access, setAccess] = useState<PageAccess>(initial);
  const [pending, startTransition] = useTransition();
  const changed = JSON.stringify(access) !== JSON.stringify(initial);

  function set(role: TeamRole, page: AppPage, on: boolean) {
    setAccess((cur) => ({ ...cur, [role]: { ...cur[role], [page]: on } }));
  }

  function save() {
    startTransition(async () => {
      const res = await savePageAccess(access);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Permissions saved.");
      router.refresh();
    });
  }

  return (
    <Card className="gap-0 p-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left">
          <caption className="sr-only">Pages each role can open</caption>
          <thead>
            <tr className="border-b border-border">
              <th scope="col" className="px-5 py-4 text-sm font-extrabold">
                Page
              </th>
              {TEAM_ROLES.map((r) => (
                <th scope="col" key={r.id} className="w-40 px-3 py-4 text-center text-sm font-extrabold">
                  {r.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {APP_PAGES.map((p) => (
              <tr key={p.id} className="border-b border-border last:border-b-0">
                <th scope="row" className="px-5 py-3.5 font-normal">
                  <span className="block text-[15px] font-bold">{p.label}</span>
                  <span className="block text-[13px] text-muted-foreground">{p.hint}</span>
                </th>
                {TEAM_ROLES.map((r) => (
                  <td key={r.id} className="px-3 py-3.5 text-center">
                    <Checkbox
                      className="size-5"
                      checked={access[r.id][p.id]}
                      onCheckedChange={(v) => set(r.id, p.id, v === true)}
                      aria-label={`${r.label} can open ${p.label}`}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4">
        <p className="text-[13px] text-muted-foreground">
          {changed ? "You have unsaved changes." : "Changes apply the next time someone opens a page."}
        </p>
        <div className="flex gap-2">
          <Button type="button" variant="outline" disabled={!changed || pending} onClick={() => setAccess(initial)}>
            Undo changes
          </Button>
          <Button type="button" disabled={!changed || pending} onClick={save}>
            {pending ? "Saving…" : "Save permissions"}
          </Button>
        </div>
      </div>
    </Card>
  );
}

"use client";

import { useDeferredValue, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Monitor, Smartphone, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { createClient } from "@/lib/supabase/client";
import { EMAIL_STATUSES, type BroadcastEmail, type EmailStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

/** The database refuses templates over 1 MB. */
const MAX_HTML_BYTES = 1_000_000;

function toLocalParts(iso: string | null) {
  if (!iso) return { date: "", time: "" };
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return {
    date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
    time: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
  };
}

function fileName(title: string) {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${slug || "broadcast-email"}.html`;
}

export function EmailForm({ initial }: { initial?: BroadcastEmail }) {
  const router = useRouter();
  const editing = !!initial;
  const start = toLocalParts(initial?.send_at ?? null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [preheader, setPreheader] = useState(initial?.preheader ?? "");
  const [html, setHtml] = useState(initial?.html ?? "");
  const [status, setStatus] = useState<EmailStatus>(initial?.status ?? "draft");
  const [date, setDate] = useState(start.date);
  const [time, setTime] = useState(start.time || "10:00");
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  // Typing in the HTML box shouldn't reload the preview on every keystroke.
  const previewHtml = useDeferredValue(html);
  const bytes = new Blob([html]).size;

  async function loadFile(files: FileList | null) {
    const file = files?.[0];
    if (!file) return;
    if (file.size > MAX_HTML_BYTES) return toast.error("That file is over 1 MB. Host images elsewhere and link them.");
    setHtml(await file.text());
    if (!title.trim()) setTitle(file.name.replace(/\.html?$/i, ""));
    toast.success(`Loaded ${file.name}.`);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function copyHtml() {
    try {
      await navigator.clipboard.writeText(html);
      toast.success("HTML copied.");
    } catch {
      toast.error("Couldn't copy. Select the HTML and copy it instead.");
    }
  }

  function downloadHtml() {
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = fileName(title);
    a.click();
    URL.revokeObjectURL(url);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return toast.error("Add a title.");
    if (!html.trim()) return toast.error("Add the email's HTML.");
    if (bytes > MAX_HTML_BYTES) return toast.error("The HTML is over 1 MB. Host images elsewhere and link them.");
    if (time && !date) return toast.error("Pick a target date, or clear the time.");

    setSaving(true);
    const row = {
      title: title.trim(),
      subject: subject.trim() || null,
      preheader: preheader.trim() || null,
      html,
      status,
      send_at: date ? new Date(`${date}T${time || "10:00"}`).toISOString() : null,
    };
    const supabase = createClient();
    const { data, error } = initial
      ? await supabase.from("broadcast_emails").update(row).eq("id", initial.id).select("id").single()
      : await supabase.from("broadcast_emails").insert(row).select("id").single();
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success(editing ? "Email saved." : "Email created.");
    if (editing) router.refresh();
    else router.push(`/emails/${data.id}`);
  }

  async function remove() {
    if (!initial) return;
    setSaving(true);
    const { error } = await createClient().from("broadcast_emails").delete().eq("id", initial.id);
    setSaving(false);
    if (error) return toast.error(error.message);
    toast.success("Email deleted.");
    router.push("/emails");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-start gap-6">
      <form onSubmit={onSubmit} className="flex min-w-0 flex-[1_1_480px] flex-col gap-6">
        <Card>
          <fieldset className="flex flex-col gap-5">
            <legend className="mb-5 text-xl font-extrabold">Email details</legend>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email-title">Title</Label>
              <Input
                id="email-title"
                maxLength={200}
                placeholder="For example: Early bird tickets close Friday"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <span className="text-[13px] text-muted-foreground">For the team; readers don&apos;t see it.</span>
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email-subject">Subject line</Label>
              <Input
                id="email-subject"
                maxLength={200}
                placeholder="What readers see in their inbox"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor="email-preheader">
                Preview text <span className="font-medium text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="email-preheader"
                maxLength={300}
                placeholder="The short line shown after the subject in most inboxes"
                value={preheader}
                onChange={(e) => setPreheader(e.target.value)}
              />
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(160px,1fr))] gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-date">Target date</Label>
                <Input id="email-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-time">Time</Label>
                <Input id="email-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-status">Status</Label>
                <Select value={status} onValueChange={(v) => setStatus(v as EmailStatus)}>
                  <SelectTrigger id="email-status">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EMAIL_STATUSES.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </fieldset>
        </Card>

        <Card>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-5 text-xl font-extrabold">HTML template</legend>
            <div className="-mt-2 flex flex-wrap gap-2">
              <input
                ref={fileInput}
                type="file"
                accept=".html,.htm,text/html"
                className="sr-only"
                id="email-file"
                onChange={(e) => loadFile(e.target.files)}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
                <Upload strokeWidth={2.5} />
                Upload .html file
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={copyHtml} disabled={!html}>
                <Copy strokeWidth={2.5} />
                Copy HTML
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={downloadHtml} disabled={!html}>
                <Download strokeWidth={2.5} />
                Download .html
              </Button>
            </div>
            <div className="flex flex-col gap-2">
              <div className="flex items-baseline justify-between gap-2">
                <Label htmlFor="email-html">HTML</Label>
                <span className="text-sm font-medium text-muted-foreground">
                  {bytes > 1000 ? `${Math.round(bytes / 1000)} KB` : `${bytes} bytes`} of 1 MB
                </span>
              </div>
              <Textarea
                id="email-html"
                rows={18}
                spellCheck={false}
                aria-describedby="email-html-hint"
                className="min-h-80 font-mono text-[13px] leading-relaxed"
                placeholder="<!doctype html>…"
                value={html}
                onChange={(e) => setHtml(e.target.value)}
              />
              <span id="email-html-hint" className="text-[13px] text-muted-foreground">
                Paste the full template. Use absolute image links (https://…); scripts don&apos;t run in emails or in
                the preview.
              </span>
            </div>
          </fieldset>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {editing ? (
              confirmDelete ? (
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold">Delete this email for good?</span>
                  <Button type="button" variant="destructive" size="sm" onClick={remove} disabled={saving}>
                    Yes, delete
                  </Button>
                  <Button type="button" variant="outline" size="sm" onClick={() => setConfirmDelete(false)}>
                    Keep it
                  </Button>
                </span>
              ) : (
                <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmDelete(true)}>
                  <Trash2 strokeWidth={2.5} />
                  Delete
                </Button>
              )
            ) : null}
          </div>
          <div className="flex gap-3">
            <Button type="button" variant="outline" onClick={() => router.push("/emails")}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create email"}
            </Button>
          </div>
        </div>
      </form>

      <section
        aria-labelledby="email-preview-h"
        className="flex min-w-0 flex-[1_1_420px] flex-col gap-3 lg:sticky lg:top-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="email-preview-h" className="text-xl font-extrabold">
            Preview
          </h2>
          <div role="group" aria-label="Preview width" className="flex gap-1">
            {(
              [
                ["desktop", Monitor, "Desktop"],
                ["mobile", Smartphone, "Mobile"],
              ] as const
            ).map(([id, Icon, label]) => (
              <Button
                key={id}
                type="button"
                size="sm"
                variant={device === id ? "default" : "outline"}
                aria-pressed={device === id}
                onClick={() => setDevice(id)}
              >
                <Icon strokeWidth={2.5} />
                {label}
              </Button>
            ))}
          </div>
        </div>
        <div className="overflow-hidden rounded-xl border border-border bg-white">
          <div className="flex flex-col gap-0.5 border-b border-border px-4 py-3 font-[system-ui]">
            <span className="text-[13px] text-muted-foreground">From DrupalAsia</span>
            <span className="truncate text-[15px] font-bold">{subject.trim() || "No subject line yet"}</span>
            {preheader.trim() ? <span className="truncate text-[13px] text-muted-foreground">{preheader}</span> : null}
          </div>
          <div className="flex justify-center bg-ice-100 p-3">
            {previewHtml.trim() ? (
              <iframe
                title="Email preview"
                // No scripts, forms or same-origin access: the template can't touch the app.
                sandbox=""
                srcDoc={previewHtml}
                className={cn(
                  "h-[70vh] min-h-[480px] bg-white",
                  device === "mobile" ? "w-[375px] max-w-full rounded-lg border border-border" : "w-full",
                )}
              />
            ) : (
              <p className="flex h-60 items-center text-sm font-semibold text-muted-foreground">
                Add HTML to see the email here.
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

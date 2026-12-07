"use client";

import { useDeferredValue, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, Upload } from "lucide-react";
import { toast } from "sonner";

import { EmailPreview } from "@/components/emails/email-preview";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { friendlyDbError } from "@/lib/errors";
import { createClient } from "@/lib/supabase/client";
import { contentPath, type Content, type Profile } from "@/lib/types";

/** The database refuses templates over 1 MB. */
const MAX_HTML_BYTES = 1_000_000;
const NONE = "none";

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

/**
 * Create or edit a broadcast email (content with kind 'email'). The HTML can come later,
 * so an email can start as an idea with just a title, date and people.
 */
export function EmailForm({
  team,
  me,
  initial,
  defaultDate,
}: {
  /** People who can open emails: the only ones who can be assignee or reviewer. */
  team: Profile[];
  me: Profile;
  initial?: Content;
  defaultDate?: string;
}) {
  const router = useRouter();
  const start = toLocalParts(initial?.publish_at ?? null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [brief, setBrief] = useState(initial?.brief ?? "");
  const [subject, setSubject] = useState(initial?.email_subject ?? "");
  const [preheader, setPreheader] = useState(initial?.email_preheader ?? "");
  const [html, setHtml] = useState(initial?.email_html ?? "");
  const [date, setDate] = useState(start.date || defaultDate || "");
  const [time, setTime] = useState(start.time || "10:00");
  const [assignee, setAssignee] = useState(initial ? (initial.assignee_id ?? NONE) : me.id);
  const [reviewer, setReviewer] = useState(
    initial ? (initial.reviewer_id ?? NONE) : (team.find((p) => p.role === "owner" && p.id !== me.id)?.id ?? NONE),
  );
  const [saving, setSaving] = useState(false);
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
    if (bytes > MAX_HTML_BYTES) return toast.error("The HTML is over 1 MB. Host images elsewhere and link them.");
    if (time && !date) return toast.error("Pick a target date, or clear the time.");

    setSaving(true);
    const row = {
      title: title.trim(),
      brief: brief.trim() || null,
      email_subject: subject.trim() || null,
      email_preheader: preheader.trim() || null,
      email_html: html.trim() ? html : null,
      publish_at: date ? new Date(`${date}T${time || "10:00"}`).toISOString() : null,
      assignee_id: assignee === NONE ? null : assignee,
      reviewer_id: reviewer === NONE ? null : reviewer,
    };
    const supabase = createClient();
    const { data, error } = initial
      ? await supabase.from("content").update(row).eq("id", initial.id).select("id").single()
      : await supabase
          .from("content")
          .insert({ ...row, kind: "email", platforms: [], author_id: me.id })
          .select("id")
          .single();
    setSaving(false);
    if (error) return toast.error(friendlyDbError(error.message));
    toast.success(initial ? "Email saved." : "Email created. It's in Todo on the email board.");
    router.push(contentPath({ id: data.id, kind: "email" }));
    router.refresh();
  }

  const people = (label: string, id: string, value: string, set: (v: string) => void, none: string) => (
    <div className="flex flex-col gap-2">
      <Label id={id}>{label}</Label>
      <Select value={value} onValueChange={set}>
        <SelectTrigger aria-labelledby={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>{none}</SelectItem>
          {team.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.full_name ?? "Team member"}
              {p.id === me.id ? " (you)" : ""}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );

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
              <Label htmlFor="email-brief">
                Brief <span className="font-medium text-muted-foreground">(optional)</span>
              </Label>
              <Textarea
                id="email-brief"
                rows={3}
                className="min-h-20"
                placeholder="What the email is for, who gets it, links to include"
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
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
            <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-5">
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-date">Target send date</Label>
                <Input id="email-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="email-time">Time</Label>
                <Input id="email-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-5">
              {people("Assignee", "email-assignee", assignee, setAssignee, "Unassigned")}
              {people("Reviewer", "email-reviewer", reviewer, setReviewer, "No reviewer")}
            </div>
            <span className="-mt-2 text-[13px] text-muted-foreground">
              Only people who can open Broadcast emails are listed (set on the Permissions page).
            </span>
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
                tabIndex={-1}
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
                <Label htmlFor="email-html">
                  HTML <span className="font-medium text-muted-foreground">(add it now or later)</span>
                </Label>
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

        <div className="flex justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push(initial ? contentPath(initial) : "/emails")}
          >
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : initial ? "Save changes" : "Create email"}
          </Button>
        </div>
      </form>

      <div className="flex min-w-0 flex-[1_1_420px] flex-col lg:sticky lg:top-6">
        <EmailPreview subject={subject} preheader={preheader} html={previewHtml} />
      </div>
    </div>
  );
}

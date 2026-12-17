"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ImagePlus, Palette, X as XIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { RichTextEditor } from "@/components/rich-text-editor";
import { htmlToText } from "@/lib/rich-text";
import { friendlyDbError } from "@/lib/errors";
import { createClient, publicImageUrl } from "@/lib/supabase/client";
import { UTM_MEDIUM, tagLinks } from "@/lib/utm";
import {
  MAX_IMAGES,
  PLATFORMS,
  MASTODON_CHAR_LIMIT,
  mastodonCharCount,
  X_CHAR_LIMIT,
  xCharCount,
  campaignDateRange,
  contentPath,
  isDesigner,
  isEmailManager,
  type Campaign,
  type GraphicStatus,
  readingMinutes,
  type Content,
  type ContentKind,
  type ContentStatus,
  type Platform,
  type Profile,
} from "@/lib/types";

type ImageItem = { kind: "stored"; path: string; url: string } | { kind: "new"; file: File; url: string; key: string };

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

export function ContentForm({
  team: allTeam,
  me,
  campaigns,
  initial,
  initialCampaignId,
  kind = initial?.kind ?? "post",
}: {
  team: Profile[];
  me: Profile;
  campaigns: Campaign[];
  initial?: Content;
  initialCampaignId?: string;
  /** Blogs use the same form without campaigns, platforms or social copy. */
  kind?: ContentKind;
}) {
  const router = useRouter();
  // Email managers can't open posts or blogs, so they aren't offered as assignee, reviewer or designer.
  const team = useMemo(() => allTeam.filter((p) => !isEmailManager(p)), [allTeam]);
  const editing = !!initial;
  const isBlog = kind === "blog";
  const initialWhen = toLocalParts(initial?.publish_at ?? null);
  const startCampaign =
    initial?.campaign_id ?? (campaigns.some((c) => c.id === initialCampaignId) ? initialCampaignId! : NONE);
  const startCampaignRow = campaigns.find((c) => c.id === startCampaign);

  const [campaignId, setCampaignId] = useState<string>(startCampaign);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [brief, setBrief] = useState(initial?.brief ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [keywords, setKeywords] = useState(initial?.keywords ?? "");
  const [startStatus, setStartStatus] = useState<ContentStatus>("todo");
  const [platforms, setPlatforms] = useState<Platform[]>(initial?.platforms ?? ["linkedin", "x", "instagram"]);
  const [copy, setCopy] = useState<Record<Platform, string>>({
    linkedin: initial?.copy_linkedin ?? "",
    x: initial?.copy_x ?? "",
    instagram: initial?.copy_instagram ?? "",
    mastodon: initial?.copy_mastodon ?? "",
  });
  const [hashtags, setHashtags] = useState(initial?.hashtags ?? startCampaignRow?.default_hashtags ?? "");
  const [link, setLink] = useState(initial?.link_url ?? startCampaignRow?.default_link ?? "");
  const [images, setImages] = useState<ImageItem[]>(
    (initial?.images ?? []).map((path) => ({
      kind: "stored",
      path,
      url: publicImageUrl("content-images", path),
    })),
  );
  const [assignee, setAssignee] = useState(initial?.assignee_id ?? me.id);
  const [reviewer, setReviewer] = useState(initial?.reviewer_id ?? team.find((p) => p.role === "owner")?.id ?? NONE);
  const designers = useMemo(() => team.filter((p) => isDesigner(p)), [team]);
  const iAmDesigner = isDesigner(me);
  const [graphicStatus, setGraphicStatus] = useState<GraphicStatus | null>(initial?.graphic_status ?? null);
  const [designerId, setDesignerId] = useState(initial?.designer_id ?? designers[0]?.id ?? NONE);
  const [graphicNote, setGraphicNote] = useState(initial?.graphic_note ?? "");
  const [markDelivered, setMarkDelivered] = useState(
    iAmDesigner && initial?.graphic_status === "requested" && initial?.designer_id === me.id,
  );
  const [date, setDate] = useState(initialWhen.date);
  const [time, setTime] = useState(initialWhen.time || "10:00");
  const [saving, setSaving] = useState(false);

  // Release object URLs for unsaved image previews.
  useEffect(() => {
    return () => {
      images.forEach((im) => im.kind === "new" && URL.revokeObjectURL(im.url));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const campaign = campaigns.find((c) => c.id === campaignId);

  function pickCampaign(id: string) {
    setCampaignId(id);
    const next = campaigns.find((c) => c.id === id);
    if (!next) return;
    // Fill in the campaign's defaults only where the post has nothing yet.
    if (!hashtags.trim() && next.default_hashtags) setHashtags(next.default_hashtags);
    if (!link.trim() && next.default_link) setLink(next.default_link);
  }

  const [xReply, setXReply] = useState(initial?.copy_x_reply ?? "");
  const xChars = xCharCount(copy.x);
  const xOver = xChars > X_CHAR_LIMIT;
  const xOn = platforms.includes("x");
  const mastoChars = mastodonCharCount(copy.mastodon);
  const mastoOver = mastoChars > MASTODON_CHAR_LIMIT;
  const mastoOn = platforms.includes("mastodon");
  const limits = [
    ...(xOn ? [{ id: "x", label: "X copy", chars: xChars, limit: X_CHAR_LIMIT, over: xOver }] : []),
    ...(mastoOn
      ? [
          {
            id: "mastodon",
            label: "Mastodon / Facebook",
            chars: mastoChars,
            limit: MASTODON_CHAR_LIMIT,
            over: mastoOver,
          },
        ]
      : []),
  ];
  const selected = useMemo(() => PLATFORMS.filter((p) => platforms.includes(p.id)), [platforms]);

  function togglePlatform(id: Platform, on: boolean) {
    setPlatforms((cur) => (on ? [...cur, id] : cur.filter((p) => p !== id)));
  }

  function addFiles(files: FileList | null) {
    if (!files) return;
    const room = MAX_IMAGES - images.length;
    const list = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (list.length > room) toast.error(`You can add up to ${MAX_IMAGES} images.`);
    const next = list.slice(0, Math.max(room, 0)).map<ImageItem>((file) => ({
      kind: "new",
      file,
      url: URL.createObjectURL(file),
      key: crypto.randomUUID(),
    }));
    setImages((cur) => [...cur, ...next]);
  }

  function removeImage(index: number) {
    setImages((cur) => {
      const im = cur[index];
      if (im?.kind === "new") URL.revokeObjectURL(im.url);
      return cur.filter((_, i) => i !== index);
    });
  }

  /**
   * Adds UTM tags to every DrupalAsia link in the post copy: utm_source per platform, utm_medium,
   * and utm_campaign from the post's campaign when it has one. Other sites are left alone.
   */
  function utmTagged() {
    const utmCampaign = campaign?.utm_campaign ?? null;
    let changed = 0;
    const tag = (text: string, source: string) => {
      const r = tagLinks(text, { source, campaign: utmCampaign });
      changed += r.changed;
      return r.text;
    };
    const next = {
      copy: {
        linkedin: tag(copy.linkedin, "linkedin"),
        x: tag(copy.x, "x"),
        instagram: tag(copy.instagram, "instagram"),
        mastodon: tag(copy.mastodon, "mastodon_facebook"),
      },
      xReply: tag(xReply, "x"),
      // The link field is shared by all platforms: tag it for the one platform, or as "social".
      link: tag(
        link,
        platforms.length === 1 ? (platforms[0] === "mastodon" ? "mastodon_facebook" : platforms[0]) : "social",
      ),
    };
    return { ...next, changed };
  }

  function applyUtm() {
    const t = utmTagged();
    setCopy(t.copy);
    setXReply(t.xReply);
    setLink(t.link);
    toast.success(
      t.changed
        ? `Tagged ${t.changed} DrupalAsia ${t.changed === 1 ? "link" : "links"}.`
        : "All DrupalAsia links already have these UTM tags.",
    );
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return toast.error("Add a title.");
    if (!isBlog && platforms.length === 0) return toast.error("Pick at least one platform.");
    for (const p of isBlog ? [] : selected) {
      if (!copy[p.id].trim()) return toast.error(`Write the ${p.label} copy.`);
    }
    if (!isBlog && xOn && xOver) return toast.error(`X copy is over ${X_CHAR_LIMIT} characters.`);
    if (!isBlog && mastoOn && mastoOver) {
      return toast.error(`Mastodon / Facebook copy is over ${MASTODON_CHAR_LIMIT} characters.`);
    }
    if (graphicStatus === "requested" && designerId === NONE) return toast.error("Pick a designer for the graphic.");
    if (!isBlog && campaign && date) {
      if ((campaign.start_date && date < campaign.start_date) || (campaign.end_date && date > campaign.end_date)) {
        return toast.error(`Pick a date within the campaign: ${campaignDateRange(campaign)}.`);
      }
    }

    // Tag DrupalAsia links on every save, so they're never missed.
    const tagged = isBlog ? null : utmTagged();
    if (tagged) {
      setCopy(tagged.copy);
      setXReply(tagged.xReply);
      setLink(tagged.link);
    }
    const out = tagged ?? { copy, xReply, link };

    setSaving(true);
    const supabase = createClient();
    const uploaded: string[] = [];
    try {
      const paths: string[] = [];
      for (const im of images) {
        if (im.kind === "stored") {
          paths.push(im.path);
          continue;
        }
        const ext = im.file.name.split(".").pop()?.toLowerCase() || "png";
        const path = `${me.id}/${crypto.randomUUID()}.${ext}`;
        const { error } = await supabase.storage
          .from("content-images")
          .upload(path, im.file, { contentType: im.file.type, upsert: false });
        if (error) throw error;
        uploaded.push(path);
        paths.push(path);
      }

      const publishAt = date ? new Date(`${date}T${time || "10:00"}`).toISOString() : null;
      const row = {
        title: title.trim(),
        brief: brief.trim() || null,
        kind,
        platforms: isBlog ? [] : platforms,
        copy_linkedin: !isBlog && platforms.includes("linkedin") ? out.copy.linkedin.trim() : null,
        copy_x: !isBlog && platforms.includes("x") ? out.copy.x.trim() : null,
        copy_x_reply: !isBlog && platforms.includes("x") ? out.xReply.trim() || null : null,
        copy_instagram: !isBlog && platforms.includes("instagram") ? out.copy.instagram.trim() : null,
        copy_mastodon: !isBlog && mastoOn ? out.copy.mastodon.trim() : null,
        hashtags: isBlog ? null : hashtags.trim() || null,
        // HTML from the formatted text box; empty when only an idea.
        body: isBlog && htmlToText(body).trim() ? body : null,
        keywords: isBlog ? keywords.trim() || null : null,
        link_url: out.link.trim() || null,
        images: paths,
        assignee_id: assignee === NONE ? null : assignee,
        reviewer_id: reviewer === NONE ? null : reviewer,
        publish_at: publishAt,
        campaign_id: isBlog || campaignId === NONE ? null : campaignId,
        graphic_status: graphicStatus === "requested" && markDelivered ? ("delivered" as const) : graphicStatus,
        designer_id: graphicStatus && designerId !== NONE ? designerId : null,
        graphic_note: graphicStatus ? graphicNote.trim() || null : null,
      };
      const newlyRequested =
        row.graphic_status === "requested" &&
        (initial?.graphic_status !== "requested" || initial?.designer_id !== row.designer_id);

      let id = initial?.id;
      if (editing && id) {
        const { error } = await supabase.from("content").update(row).eq("id", id);
        if (error) throw error;
        const removed = (initial?.images ?? []).filter((p) => !paths.includes(p));
        if (removed.length) await supabase.storage.from("content-images").remove(removed);
      } else {
        const { data, error } = await supabase
          .from("content")
          .insert({ ...row, status: startStatus, author_id: me.id })
          .select("id")
          .single();
        if (error) throw error;
        id = data.id as string;
      }

      const designerName = designers.find((d) => d.id === row.designer_id)?.full_name ?? "the designer";
      toast.success(
        newlyRequested
          ? `${editing ? "Saved" : "Created"}. Graphic requested from ${designerName}.`
          : row.graphic_status === "delivered" && initial?.graphic_status !== "delivered"
            ? "Saved and marked the graphic as delivered."
            : editing
              ? `${isBlog ? "Blog" : "Content"} updated.`
              : `${isBlog ? "Blog" : "Content"} created.`,
      );
      router.push(contentPath({ id: id!, kind }));
      router.refresh();
    } catch (err) {
      if (uploaded.length) await supabase.storage.from("content-images").remove(uploaded);
      toast.error(err instanceof Error ? friendlyDbError(err.message) : "Could not save content.");
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-wrap items-start gap-6">
      <form onSubmit={onSubmit} className="flex min-w-0 flex-[999_1_560px] flex-col gap-6" noValidate>
        <Card>
          <fieldset className="flex flex-col gap-5">
            <legend className="mb-5 text-xl font-extrabold">Basics</legend>
            {!isBlog ? (
              <div className="flex flex-col gap-2">
                <Label id="campaign-label">Campaign</Label>
                <Select value={campaignId} onValueChange={pickCampaign}>
                  <SelectTrigger aria-labelledby="campaign-label" className="sm:w-96">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No campaign</SelectItem>
                    {campaigns.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        <span className="flex items-center gap-2">
                          <span aria-hidden className="size-2.5 rounded-full" style={{ background: c.color }} />
                          {c.name}
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {campaign ? <span className="text-sm text-muted-foreground">{campaignDateRange(campaign)}</span> : null}
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <Label htmlFor="title">Title</Label>
              <Input
                id="title"
                required
                maxLength={200}
                placeholder={
                  isBlog
                    ? "For example: What we learned building Drupal CMS sites with Canvas"
                    : "For example: AI Summit announcement"
                }
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>
            {!editing ? (
              <div className="flex flex-col gap-2">
                <Label id="start-label">Start in</Label>
                <Select value={startStatus} onValueChange={(v) => setStartStatus(v as ContentStatus)}>
                  <SelectTrigger aria-labelledby="start-label" className="sm:w-64">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todo">Todo</SelectItem>
                    <SelectItem value="in_progress">In progress</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="flex flex-col gap-2">
              <Label htmlFor="brief">{isBlog ? "Summary" : "Brief"}</Label>
              <Textarea
                id="brief"
                rows={2}
                className="min-h-16"
                placeholder={
                  isBlog
                    ? "What's the blog about, who is it for, and what should readers take away?"
                    : "What should this post achieve, and for whom?"
                }
                value={brief}
                onChange={(e) => setBrief(e.target.value)}
              />
            </div>
          </fieldset>
        </Card>

        {isBlog ? (
          <Card>
            <fieldset className="flex flex-col gap-5">
              <legend className="mb-5 text-xl font-extrabold">Blog</legend>
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-2">
                  <Label id="body-label" htmlFor="body">
                    Blog text
                  </Label>
                  <span aria-live="polite" className="text-sm font-medium text-muted-foreground">
                    {readingMinutes(body).words} words
                    {readingMinutes(body).minutes ? ` · ${readingMinutes(body).minutes} min read` : ""}
                  </span>
                </div>
                <RichTextEditor
                  id="body"
                  labelledBy="body-label"
                  placeholder="Write the blog here. Leave it empty for now if this is just an idea."
                  value={body}
                  onChange={setBody}
                />
              </div>
              <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="keywords">SEO keywords</Label>
                  <Input
                    id="keywords"
                    placeholder="Drupal Canvas, headless Drupal"
                    value={keywords}
                    onChange={(e) => setKeywords(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="link">Published link</Label>
                  <Input
                    id="link"
                    type="url"
                    placeholder="https://drupalasia.org/blog/…"
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                  />
                </div>
              </div>
            </fieldset>
          </Card>
        ) : null}

        {!isBlog ? (
          <>
            <Card>
              <fieldset className="flex flex-col gap-5">
                <legend className="mb-5 text-xl font-extrabold">Platforms</legend>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
                  {PLATFORMS.map((p) => {
                    const on = platforms.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={
                          on
                            ? "flex cursor-pointer items-center gap-3 rounded-md border-2 border-blue-600 bg-ice-100 px-4 py-3.5"
                            : "flex cursor-pointer items-center gap-3 rounded-md border border-input bg-white px-4 py-3.5"
                        }
                      >
                        <Checkbox checked={on} onCheckedChange={(v) => togglePlatform(p.id, v === true)} />
                        <span className="text-[15px] font-bold">{p.label}</span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            </Card>

            <Card>
              <fieldset className="flex flex-col gap-5">
                <legend className="mb-5 text-xl font-extrabold">Post copy</legend>
                <div className="-mt-2 flex flex-wrap items-center justify-between gap-3 rounded-md bg-ice-100 px-4 py-3">
                  <p className="min-w-0 flex-1 text-[13px] leading-snug text-muted-foreground [overflow-wrap:anywhere]">
                    DrupalAsia links get UTM tags when you save:{" "}
                    <code className="font-mono font-bold text-navy-800">
                      utm_source=&lt;platform&gt;&amp;utm_medium={UTM_MEDIUM}
                      {campaign?.utm_campaign ? `&utm_campaign=${campaign.utm_campaign}` : ""}
                    </code>
                    {campaign && !campaign.utm_campaign ? (
                      <>. This campaign has no UTM campaign yet; add one in the campaign&apos;s settings.</>
                    ) : null}
                  </p>
                  <Button type="button" variant="outline" size="sm" onClick={applyUtm} disabled={selected.length === 0}>
                    Tag links now
                  </Button>
                </div>
                {selected.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Pick a platform to write its copy.</p>
                ) : null}
                {selected.map((p) => (
                  <div key={p.id} className="flex flex-col gap-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <Label htmlFor={`copy-${p.id}`}>{p.label} copy</Label>
                      {p.id === "x" ? (
                        <span
                          aria-live="polite"
                          className={
                            xOver ? "text-sm font-bold text-navy-800" : "text-sm font-medium text-muted-foreground"
                          }
                        >
                          {xChars} / {X_CHAR_LIMIT} characters
                        </span>
                      ) : p.id === "mastodon" ? (
                        <span
                          aria-live="polite"
                          className={
                            mastoOver ? "text-sm font-bold text-navy-800" : "text-sm font-medium text-muted-foreground"
                          }
                        >
                          {mastoChars} / {MASTODON_CHAR_LIMIT} characters
                        </span>
                      ) : null}
                    </div>
                    <Textarea
                      id={`copy-${p.id}`}
                      rows={4}
                      aria-invalid={(p.id === "x" && xOver) || (p.id === "mastodon" && mastoOver) ? true : undefined}
                      aria-describedby={p.id === "mastodon" ? "copy-mastodon-hint" : undefined}
                      placeholder={
                        p.id === "mastodon" ? "One post for both Mastodon and Facebook" : `Write the ${p.label} post`
                      }
                      value={copy[p.id]}
                      onChange={(e) => setCopy((c) => ({ ...c, [p.id]: e.target.value }))}
                    />
                    {p.id === "mastodon" ? (
                      <span id="copy-mastodon-hint" className="text-[13px] text-muted-foreground">
                        Posted as-is on both Mastodon and Facebook. Up to {MASTODON_CHAR_LIMIT} characters
                        (Mastodon&apos;s limit); each link counts as 23.
                      </span>
                    ) : null}
                    {p.id === "x" ? (
                      <div className="mt-2 flex flex-col gap-2 border-l-[3px] border-[#cfd9de] pl-4">
                        <div className="flex items-baseline justify-between gap-2">
                          <Label htmlFor="copy-x-reply">
                            X first reply <span className="font-medium text-muted-foreground">(optional)</span>
                          </Label>
                          <span className="text-sm font-medium text-muted-foreground">
                            {xReply.trim() ? `${xCharCount(xReply)} characters · ` : ""}No limit
                          </span>
                        </div>
                        <Textarea
                          id="copy-x-reply"
                          rows={4}
                          aria-describedby="copy-x-reply-hint"
                          placeholder="The rest of the details: agenda, speakers, ticket info, links…"
                          value={xReply}
                          onChange={(e) => setXReply(e.target.value)}
                        />
                        <span id="copy-x-reply-hint" className="text-[13px] text-muted-foreground">
                          Posted from the same account as a reply under the X post, for the information that
                          doesn&apos;t fit in {X_CHAR_LIMIT} characters.
                        </span>
                      </div>
                    ) : null}
                  </div>
                ))}
                <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="hashtags">Hashtags</Label>
                    <Input
                      id="hashtags"
                      placeholder="#Drupal #DrupalAsia"
                      value={hashtags}
                      onChange={(e) => setHashtags(e.target.value)}
                    />
                  </div>
                  <div className="flex flex-col gap-2">
                    <Label htmlFor="link">Link</Label>
                    <Input
                      id="link"
                      type="url"
                      placeholder="https://"
                      value={link}
                      onChange={(e) => setLink(e.target.value)}
                    />
                  </div>
                </div>
              </fieldset>
            </Card>
          </>
        ) : null}

        <Card>
          <fieldset className="flex flex-col gap-5">
            <legend className="mb-5 text-xl font-extrabold">{isBlog ? "Cover and images" : "Images"}</legend>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="text-sm text-muted-foreground">
                {isBlog ? "The first image is the cover." : "Used on every selected platform."} PNG, JPG or WebP, up to{" "}
                {MAX_IMAGES} images.
              </p>
              <span aria-live="polite" className="text-sm font-bold">
                {images.length} of {MAX_IMAGES}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {images.map((im, i) => (
                <div
                  key={im.kind === "stored" ? im.path : im.key}
                  className="relative aspect-square overflow-hidden rounded-md bg-navy-900"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={im.url} alt={`Image ${i + 1}`} className="size-full object-cover" />
                  <button
                    type="button"
                    onClick={() => removeImage(i)}
                    aria-label={`Remove image ${i + 1}`}
                    className="absolute top-2 right-2 flex size-8 cursor-pointer items-center justify-center rounded-full bg-white text-navy-800"
                  >
                    <XIcon className="size-4" strokeWidth={2.5} />
                  </button>
                </div>
              ))}
              {images.length < MAX_IMAGES ? (
                <label className="flex aspect-square cursor-pointer flex-col items-center justify-center gap-1.5 rounded-md border-2 border-dashed border-input bg-ice-100 text-sm font-bold focus-within:outline-2 focus-within:outline-blue-600">
                  <ImagePlus className="size-6 text-blue-600" strokeWidth={2.5} aria-hidden />
                  Add image
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    multiple
                    className="sr-only"
                    onChange={(e) => {
                      addFiles(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              ) : null}
            </div>
          </fieldset>
        </Card>

        <Card>
          <fieldset className="flex flex-col gap-5">
            <legend id="graphic" className="mb-5 scroll-mt-6 text-xl font-extrabold">
              Graphic
            </legend>
            {graphicStatus === null ? (
              <div className="flex flex-col items-start gap-3">
                <p className="text-sm text-muted-foreground">
                  {iAmDesigner
                    ? "No graphic has been requested for this post."
                    : "Need a custom graphic? Request one and a designer is added to this post to provide it later."}
                </p>
                {!iAmDesigner ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={designers.length === 0}
                      onClick={() => {
                        setGraphicStatus("requested");
                        if (designerId === NONE && designers[0]) setDesignerId(designers[0].id);
                      }}
                    >
                      <Palette className="text-blue-600" strokeWidth={2.5} />
                      Request graphic
                    </Button>
                    {designers.length === 0 ? (
                      <p className="text-[13px] text-muted-foreground">
                        {me.role === "owner" ? (
                          <>
                            No designers on the team yet. Give someone the Designer role under{" "}
                            <Link href="/team" className="font-bold text-blue-600">
                              Team access
                            </Link>
                            .
                          </>
                        ) : (
                          "No designers on the team yet. Ask the owner to add one."
                        )}
                      </p>
                    ) : null}
                  </>
                ) : null}
              </div>
            ) : (
              <div className="flex flex-col gap-4">
                <span
                  className={
                    graphicStatus === "requested"
                      ? "flex items-center gap-2 self-start rounded-md border-l-4 border-cyan-300 bg-ice-100 px-3 py-2 text-sm font-bold"
                      : "flex items-center gap-2 self-start rounded-md border-l-4 border-blue-600 bg-ice-100 px-3 py-2 text-sm font-bold"
                  }
                >
                  {graphicStatus === "requested" ? (
                    <Palette className="size-4 text-blue-600" strokeWidth={2.5} aria-hidden />
                  ) : (
                    <CheckCircle2 className="size-4 text-blue-600" strokeWidth={2.5} aria-hidden />
                  )}
                  {graphicStatus === "requested"
                    ? initial?.graphic_status === "requested"
                      ? "Graphic requested"
                      : "Graphic will be requested when you save"
                    : "Graphic delivered"}
                </span>
                <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
                  <div className="flex flex-col gap-2">
                    <Label id="designer-label">Designer</Label>
                    <Select value={designerId} onValueChange={setDesignerId} disabled={iAmDesigner}>
                      <SelectTrigger aria-labelledby="designer-label">
                        <SelectValue placeholder="Pick a designer" />
                      </SelectTrigger>
                      <SelectContent>
                        {designerId === NONE ? (
                          <SelectItem value={NONE} disabled>
                            Pick a designer
                          </SelectItem>
                        ) : null}
                        {designers.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.full_name ?? "Designer"}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="graphic-note">What should the graphic show?</Label>
                  <Textarea
                    id="graphic-note"
                    rows={3}
                    maxLength={1000}
                    className="min-h-20"
                    readOnly={iAmDesigner}
                    placeholder="For example: speaker card for Priya with her photo, talk title and session time"
                    value={graphicNote}
                    onChange={(e) => setGraphicNote(e.target.value)}
                  />
                  <span className="text-[13px] text-muted-foreground">
                    The designer uploads the graphic in the Images section.
                  </span>
                </div>
                {iAmDesigner && graphicStatus === "requested" ? (
                  <label className="flex cursor-pointer items-center gap-3 rounded-md border border-input px-4 py-3">
                    <Checkbox checked={markDelivered} onCheckedChange={(v) => setMarkDelivered(v === true)} />
                    <span className="text-[15px] font-bold">
                      The graphic is in the Images section: mark it delivered
                    </span>
                  </label>
                ) : null}
                {!iAmDesigner ? (
                  <div className="flex flex-wrap gap-3">
                    {graphicStatus === "delivered" ? (
                      <Button type="button" variant="outline" onClick={() => setGraphicStatus("requested")}>
                        <Palette className="text-blue-600" strokeWidth={2.5} />
                        Request a new version
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        if (initial?.graphic_status === "delivered" && graphicStatus === "requested") {
                          setGraphicStatus("delivered");
                        } else {
                          setGraphicStatus(null);
                        }
                      }}
                    >
                      {graphicStatus === "requested" && initial?.graphic_status === "delivered"
                        ? "Keep the delivered graphic"
                        : graphicStatus === "requested"
                          ? "Cancel graphic request"
                          : "Remove designer"}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </fieldset>
        </Card>

        <Card>
          <fieldset className="flex flex-col gap-5">
            <legend className="mb-5 text-xl font-extrabold">Team and timing</legend>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(240px,1fr))] gap-5">
              <div className="flex flex-col gap-2">
                <Label id="assignee-label">Assignee</Label>
                <Select value={assignee} onValueChange={setAssignee}>
                  <SelectTrigger aria-labelledby="assignee-label">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Unassigned</SelectItem>
                    {team.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name ?? "Team member"}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label id="reviewer-label">Reviewer</Label>
                <Select value={reviewer} onValueChange={setReviewer}>
                  <SelectTrigger aria-labelledby="reviewer-label">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No reviewer</SelectItem>
                    {team.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.full_name ?? "Team member"}
                        {p.role === "owner" ? " (Owner)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="date">Target publish date</Label>
                <Input
                  id="date"
                  type="date"
                  min={campaign?.start_date ?? undefined}
                  max={campaign?.end_date ?? undefined}
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="time">Time</Label>
                <Input id="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
              </div>
            </div>
          </fieldset>
        </Card>

        <div className="flex flex-wrap justify-end gap-3">
          <Button variant="ghost" asChild>
            <Link href={editing ? contentPath(initial!) : isBlog ? "/blogs" : "/board"}>Cancel</Link>
          </Button>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : isBlog ? "Create blog" : "Create content"}
          </Button>
        </div>
      </form>

      <aside className="flex min-w-0 flex-[1_1_320px] flex-col gap-4 lg:sticky lg:top-6">
        {isBlog ? (
          <Card aria-labelledby="length-h">
            <h2 id="length-h" className="text-xl font-extrabold">
              Length
            </h2>
            <div className="flex items-baseline justify-between">
              <span className="text-4xl font-extrabold tabular-nums">{readingMinutes(body).words}</span>
              <span className="text-sm font-semibold text-muted-foreground">
                words{readingMinutes(body).minutes ? ` · about ${readingMinutes(body).minutes} min read` : ""}
              </span>
            </div>
            <p className="text-[13px] text-muted-foreground">
              Blogs stay out of campaigns and the social calendar. They show on the board under Blogs.
            </p>
          </Card>
        ) : (
          <Card aria-labelledby="xlimit-h">
            <h2 id="xlimit-h" className="text-xl font-extrabold">
              Character limits
            </h2>
            {limits.length ? (
              limits.map((l) => (
                <div key={l.id} className="flex flex-col gap-2">
                  <div className="flex justify-between gap-2 text-sm">
                    <span className="font-bold">{l.label}</span>
                    <span className="font-semibold">
                      {l.chars} / {l.limit} characters
                    </span>
                  </div>
                  <div aria-hidden className="h-2 overflow-hidden rounded-full bg-ice-100">
                    <div
                      className={l.over ? "h-full rounded-full bg-orange-500" : "h-full rounded-full bg-blue-600"}
                      style={{ width: `${Math.min(100, Math.round((l.chars / l.limit) * 100))}%` }}
                    />
                  </div>
                  {l.over ? (
                    <span className="flex items-center gap-1.5 text-[13px] font-bold">
                      <AlertTriangle className="size-4 text-orange-500" strokeWidth={2.5} aria-hidden />
                      Over by {l.chars - l.limit} characters
                    </span>
                  ) : null}
                  <p className="text-[13px] text-muted-foreground">
                    {l.id === "x"
                      ? "Links in the copy, the Link field and hashtags don’t count."
                      : "Each link counts as 23. The Link field and hashtags don’t count, so leave room for them."}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">Select X or Mastodon / Facebook to check their limits.</p>
            )}
          </Card>
        )}
        <section className="night flex flex-col gap-3 rounded-2xl bg-navy-900 p-6 text-white">
          <h2 className="text-base font-extrabold">What happens next</h2>
          <ol className="flex list-decimal flex-col gap-2 pl-5 text-sm leading-relaxed text-ice-100/70">
            <li>The card appears on the board with your avatar.</li>
            <li>Move it to Ready for review when the {isBlog ? "text and cover are" : "copy and images are"} in.</li>
            <li>The owner or a content approver approves it or suggests changes.</li>
          </ol>
        </section>
      </aside>
    </div>
  );
}

"use client";

import { useState } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import Highlight from "@tiptap/extension-highlight";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import Image from "@tiptap/extension-image";
import { TableKit } from "@tiptap/extension-table";
import { Placeholder } from "@tiptap/extensions";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Code,
  Highlighter,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  SquareCode,
  Strikethrough,
  Subscript as SubIcon,
  Superscript as SupIcon,
  Table as TableIcon,
  Underline as UnderlineIcon,
  Undo2,
  Unlink,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toHtml } from "@/lib/rich-text";
import { cn } from "@/lib/utils";

type Panel = "link" | "image" | null;

/**
 * A formatted text box for blog text: headings, bold/italic/underline/strike, highlight,
 * sub/superscript, inline code, lists, quotes, code blocks, alignment, links, images by URL,
 * tables, dividers and undo/redo. onChange gets HTML ("" when empty).
 */
export function RichTextEditor({
  id,
  value,
  onChange,
  placeholder,
  labelledBy,
}: {
  id: string;
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  labelledBy?: string;
}) {
  const editor = useEditor({
    // Rendered on the server too, so it must wait for the browser before drawing.
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3, 4] },
        link: { openOnClick: false, autolink: true, defaultProtocol: "https" },
      }),
      TextAlign.configure({ types: ["heading", "paragraph"] }),
      Highlight,
      Subscript,
      Superscript,
      Image,
      TableKit.configure({ table: { resizable: false } }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
    ],
    content: toHtml(value),
    editorProps: {
      attributes: {
        id,
        class: "rich-text min-h-80 px-4 py-3 focus:outline-none",
        role: "textbox",
        "aria-multiline": "true",
        ...(labelledBy ? { "aria-labelledby": labelledBy } : {}),
      },
    },
    onUpdate: ({ editor: e }) => onChange(e.isEmpty ? "" : e.getHTML()),
  });

  return (
    <div className="overflow-hidden rounded-md border border-input bg-white focus-within:border-blue-600 focus-within:ring-[3px] focus-within:ring-blue-600/20">
      {editor ? <Toolbar editor={editor} /> : <div className="h-[46px] border-b border-border bg-ice-100" />}
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: Editor }) {
  const [panel, setPanel] = useState<Panel>(null);
  const [url, setUrl] = useState("");
  // Re-render the buttons as the selection moves, so active states stay right.
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      block: e.isActive("heading", { level: 1 })
        ? "h1"
        : e.isActive("heading", { level: 2 })
          ? "h2"
          : e.isActive("heading", { level: 3 })
            ? "h3"
            : e.isActive("heading", { level: 4 })
              ? "h4"
              : "p",
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      strike: e.isActive("strike"),
      highlight: e.isActive("highlight"),
      sub: e.isActive("subscript"),
      sup: e.isActive("superscript"),
      code: e.isActive("code"),
      link: e.isActive("link"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      codeBlock: e.isActive("codeBlock"),
      table: e.isActive("table"),
      left: e.isActive({ textAlign: "left" }),
      center: e.isActive({ textAlign: "center" }),
      right: e.isActive({ textAlign: "right" }),
      justify: e.isActive({ textAlign: "justify" }),
      canUndo: e.can().undo(),
      canRedo: e.can().redo(),
    }),
  });
  const c = () => editor.chain().focus();

  function openPanel(p: Panel) {
    setUrl(p === "link" ? ((editor.getAttributes("link").href as string | undefined) ?? "") : "");
    setPanel((cur) => (cur === p ? null : p));
  }

  function applyPanel() {
    const v = url.trim();
    if (panel === "link") {
      if (!v) c().extendMarkRange("link").unsetLink().run();
      else
        c()
          .extendMarkRange("link")
          .setLink({ href: /^(https?:|mailto:)/i.test(v) ? v : `https://${v}` })
          .run();
    } else if (panel === "image" && /^https?:\/\//i.test(v)) {
      c().setImage({ src: v }).run();
    }
    setPanel(null);
    setUrl("");
  }

  return (
    <div className="border-b border-border bg-ice-100">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap items-center gap-0.5 px-1.5 py-1.5">
        <select
          aria-label="Text style"
          value={s.block}
          onChange={(e) => {
            const v = e.target.value;
            if (v === "p") c().setParagraph().run();
            else
              c()
                .toggleHeading({ level: Number(v.slice(1)) as 1 | 2 | 3 | 4 })
                .run();
          }}
          className="mr-1 h-8 rounded-md border border-input bg-white px-2 text-sm font-semibold"
        >
          <option value="p">Paragraph</option>
          <option value="h1">Heading 1</option>
          <option value="h2">Heading 2</option>
          <option value="h3">Heading 3</option>
          <option value="h4">Heading 4</option>
        </select>
        <Sep />
        <Tool label="Bold" shortcut="Ctrl+B" on={s.bold} onClick={() => c().toggleBold().run()} icon={Bold} />
        <Tool label="Italic" shortcut="Ctrl+I" on={s.italic} onClick={() => c().toggleItalic().run()} icon={Italic} />
        <Tool
          label="Underline"
          shortcut="Ctrl+U"
          on={s.underline}
          onClick={() => c().toggleUnderline().run()}
          icon={UnderlineIcon}
        />
        <Tool label="Strikethrough" on={s.strike} onClick={() => c().toggleStrike().run()} icon={Strikethrough} />
        <Tool label="Highlight" on={s.highlight} onClick={() => c().toggleHighlight().run()} icon={Highlighter} />
        <Tool label="Subscript" on={s.sub} onClick={() => c().toggleSubscript().run()} icon={SubIcon} />
        <Tool label="Superscript" on={s.sup} onClick={() => c().toggleSuperscript().run()} icon={SupIcon} />
        <Tool label="Inline code" on={s.code} onClick={() => c().toggleCode().run()} icon={Code} />
        <Sep />
        <Tool label="Add or edit link" on={s.link || panel === "link"} onClick={() => openPanel("link")} icon={Link2} />
        {s.link ? (
          <Tool label="Remove link" onClick={() => c().extendMarkRange("link").unsetLink().run()} icon={Unlink} />
        ) : null}
        <Tool label="Image from a link" on={panel === "image"} onClick={() => openPanel("image")} icon={ImagePlus} />
        <Sep />
        <Tool label="Bulleted list" on={s.bullet} onClick={() => c().toggleBulletList().run()} icon={List} />
        <Tool label="Numbered list" on={s.ordered} onClick={() => c().toggleOrderedList().run()} icon={ListOrdered} />
        <Tool label="Quote" on={s.quote} onClick={() => c().toggleBlockquote().run()} icon={Quote} />
        <Tool label="Code block" on={s.codeBlock} onClick={() => c().toggleCodeBlock().run()} icon={SquareCode} />
        <Tool label="Divider" onClick={() => c().setHorizontalRule().run()} icon={Minus} />
        <Tool
          label="Insert table"
          on={s.table}
          onClick={() => c().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
          icon={TableIcon}
        />
        <Sep />
        <Tool label="Align left" on={s.left} onClick={() => c().setTextAlign("left").run()} icon={AlignLeft} />
        <Tool label="Align center" on={s.center} onClick={() => c().setTextAlign("center").run()} icon={AlignCenter} />
        <Tool label="Align right" on={s.right} onClick={() => c().setTextAlign("right").run()} icon={AlignRight} />
        <Tool label="Justify" on={s.justify} onClick={() => c().setTextAlign("justify").run()} icon={AlignJustify} />
        <Sep />
        <Tool label="Clear formatting" onClick={() => c().unsetAllMarks().clearNodes().run()} icon={RemoveFormatting} />
        <Tool label="Undo" shortcut="Ctrl+Z" disabled={!s.canUndo} onClick={() => c().undo().run()} icon={Undo2} />
        <Tool
          label="Redo"
          shortcut="Ctrl+Shift+Z"
          disabled={!s.canRedo}
          onClick={() => c().redo().run()}
          icon={Redo2}
        />
      </div>

      {s.table ? (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-border px-2 py-1.5 text-[13px]">
          <span className="font-bold">Table:</span>
          {(
            [
              ["Row above", () => c().addRowBefore().run()],
              ["Row below", () => c().addRowAfter().run()],
              ["Column left", () => c().addColumnBefore().run()],
              ["Column right", () => c().addColumnAfter().run()],
              ["Delete row", () => c().deleteRow().run()],
              ["Delete column", () => c().deleteColumn().run()],
              ["Header row on/off", () => c().toggleHeaderRow().run()],
              ["Delete table", () => c().deleteTable().run()],
            ] as const
          ).map(([label, run]) => (
            <Button
              key={label}
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-[13px]"
              onClick={run}
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}

      {panel ? (
        <div
          role="group"
          className="flex flex-wrap items-center gap-2 border-t border-border px-2 py-2"
          aria-label={panel === "link" ? "Link" : "Image"}
        >
          <Input
            autoFocus
            type="url"
            inputMode="url"
            className="h-8 min-w-60 flex-1 text-sm"
            placeholder={panel === "link" ? "https://… (leave empty to remove the link)" : "https://… image address"}
            aria-label={panel === "link" ? "Link address" : "Image address"}
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              // The editor sits inside the page's form: Enter applies here instead of saving the page.
              if (e.key === "Enter") {
                e.preventDefault();
                applyPanel();
              }
              if (e.key === "Escape") setPanel(null);
            }}
          />
          <Button type="button" size="sm" className="h-8" onClick={applyPanel}>
            {panel === "link" ? "Apply link" : "Insert image"}
          </Button>
          <Button type="button" size="sm" variant="outline" className="h-8" onClick={() => setPanel(null)}>
            Cancel
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function Sep() {
  return <span aria-hidden className="mx-1 h-5 w-px bg-input" />;
}

function Tool({
  label,
  shortcut,
  icon: Icon,
  on = false,
  disabled = false,
  onClick,
}: {
  label: string;
  shortcut?: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  on?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={shortcut ? `${label} (${shortcut})` : label}
      aria-label={label}
      aria-pressed={on}
      disabled={disabled}
      // Keep the text selection while clicking a button.
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "flex size-8 items-center justify-center rounded-md text-navy-800 hover:bg-white disabled:opacity-40",
        on && "bg-navy-800 text-white hover:bg-navy-800",
      )}
    >
      <Icon className="size-4" strokeWidth={2.25} />
    </button>
  );
}

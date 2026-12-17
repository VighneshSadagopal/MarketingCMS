/**
 * Blog text is stored as HTML from the rich-text editor. Older blogs (and text sent through the
 * MCP connector) may be plain text, so everything that reads it goes through these helpers.
 */

/** True when the text already looks like HTML from the editor. */
export function isHtml(text: string | null | undefined) {
  return /<\/?(p|h[1-6]|ul|ol|li|blockquote|pre|table|strong|em|a|br|hr|img|div|span)\b/i.test(text ?? "");
}

function escapeHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Plain text to HTML: blank lines start new paragraphs, single line breaks are kept. */
export function plainToHtml(text: string) {
  return text
    .trim()
    .split(/\n\s*\n/)
    .map((para) => `<p>${escapeHtml(para.trim()).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

/** What the editor and the preview start from, whichever way the text was saved. */
export function toHtml(text: string | null | undefined) {
  if (!text?.trim()) return "";
  return isHtml(text) ? text : plainToHtml(text);
}

/** The words in the text, without tags: for word counts and "is this still an idea?". */
export function htmlToText(text: string | null | undefined) {
  if (!text) return "";
  if (!isHtml(text)) return text;
  return text
    .replace(/<(br|\/p|\/h[1-6]|\/li|\/blockquote|\/pre|\/tr|\/td|\/th|hr)[^>]*>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

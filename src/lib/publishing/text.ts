/** Post text as the previews show it: the copy, then the link, then the hashtags. */
export function composePost(
  copy: string | null | undefined,
  hashtags: string | null | undefined,
  link?: string | null,
) {
  return [copy?.trim(), link?.trim(), hashtags?.trim()].filter(Boolean).join("\n\n");
}

// LinkedIn reads post text as "little text format": these characters are markup unless escaped.
const LITTLE_TEXT_RESERVED = /[\\|{}@[\]()<>#*_~]/g;
const escapeLittleText = (s: string) => s.replace(LITTLE_TEXT_RESERVED, (m) => `\\${m}`);

/**
 * Post text for LinkedIn's Posts API: everything escaped so it shows exactly as written,
 * with #hashtags turned into LinkedIn's hashtag template so they stay clickable.
 */
export function linkedinCommentary(text: string) {
  return text
    .split(/(#[\p{L}\p{N}_]+)/u)
    .map((part) =>
      /^#[\p{L}\p{N}_]+$/u.test(part) ? `{hashtag|\\#|${escapeLittleText(part.slice(1))}}` : escapeLittleText(part),
    )
    .join("");
}

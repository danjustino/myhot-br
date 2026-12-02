import { decodeHTMLStrict } from "entities/decode";

export function collapseWhitespace(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

// Function words common in one language and rare in the others; enough to tell Portuguese from English and Spanish.
const PT_WORDS = new Set("não é com em um uns uma umas os para novo nova novos novas do da dos das no na nos nas ao aos à às pelo pela pelos pelas também são está estão você isso essa esse seu sua foi mais muito já então até após sobre entre agora".split(" "));
const ES_WORDS = new Set("el los las del una y es está pero muy más también usted sus fue sobre hasta ahora".split(" "));
const EN_WORDS = new Set("the and of to in is are was for with on that this it as by from be have has will its their".split(" "));

/**
 * Whether the text is already in the site's language (Portuguese), so it needs no translation.
 * A declared language wins; otherwise Portuguese function words must outnumber English and Spanish ones.
 */
export function isTargetLanguage(text: string, language?: string | null): boolean {
  const declared = language?.toLowerCase().split(/[-_]/)[0];
  if (declared === "pt") return true;
  if (declared && !["und", "unknown", "other", "zxx"].includes(declared)) return false;
  let pt = 0, es = 0, en = 0;
  for (const w of text.toLowerCase().match(/\p{L}+/gu) ?? []) {
    if (PT_WORDS.has(w)) pt++;
    if (ES_WORDS.has(w)) es++;
    if (EN_WORDS.has(w)) en++;
  }
  pt += Math.min(3, (text.match(/[ãõç]/giu) ?? []).length); // ã, õ and ç are Portuguese; Spanish has none of them
  return pt >= 2 && pt > en && pt > es;
}

export function truncate(s: string, max: number, ellipsis = "…"): string {
  const chars = [...s];
  if (chars.length <= max) return s;
  return chars.slice(0, Math.max(0, max - ellipsis.length)).join("").trimEnd() + ellipsis;
}

/**
 * Removes element markup while keeping `>` inside quoted attribute values: a link
 * title such as `title="Platforms > Xbox"` must not end the tag there and leak the
 * rest of it into the text.
 * This follows the small part of the HTML tokenizer needed here: an equals sign
 * starts a quoted value only after an attribute name. A comment ends at its own
 * close (`-->` or `--!>`), so a tag inside it does not cut it short; an unfinished
 * comment, a doctype and `< a>` keep the old first-`>` behavior because they are
 * not element tags here.
 */
export function stripTagMarkup(html: string, replacement = " "): string {
  let out = "";
  let at = 0;
  // Once a comment finds no close, no later one can: the rest of the page is part of what was searched.
  let closeAhead = true;
  while (at < html.length) {
    const start = html.indexOf("<", at);
    if (start < 0) return out + html.slice(at);
    out += html.slice(at, start);

    const firstEnd = html.indexOf(">", start + 1);
    if (firstEnd < 0) return out + html.slice(start);
    let end = firstEnd;
    // A comment ends at its own close: a tag it carries has a `>` before the `--`, and stopping there leaves the tail as text.
    if (closeAhead && html.startsWith("<!--", start)) {
      // `<!-->` and `<!--->` are empty comments that close at once, so `-->` counts from inside the opener and
      // `--!>` only after it. One scan stops at the first close: a page of many comments stays linear.
      const closer = /--!?>/g;
      closer.lastIndex = start + 2;
      let close = closer.exec(html);
      while (close && close[0] === "--!>" && close.index < start + 4) {
        closer.lastIndex = close.index + 1;
        close = closer.exec(html);
      }
      if (close) end = close.index + close[0].length - 1;
      else closeAhead = false;
    }
    // Only element attributes need quote handling; other markup keeps its existing behavior.
    if (/^<\/?[a-z]/i.test(html.slice(start, start + 3))) {
      let quote = "";
      let tagName = true;
      let attributeName = false;
      let value: "none" | "start" | "unquoted" = "none";
      let i = start + 1;
      for (; i < html.length; i += 1) {
        const char = html[i]!;
        if (quote) {
          if (char === quote) quote = "";
        } else if (char === ">") {
          end = i;
          break;
        } else if (value === "unquoted") {
          if (/[\t\n\f\r ]/.test(char)) value = "none";
        } else if (value === "start") {
          if (/[\t\n\f\r ]/.test(char)) continue;
          value = "none";
          if (char === '"' || char === "'") quote = char;
          else value = "unquoted";
        } else if (tagName) {
          if (/[\t\n\f\r ]/.test(char)) tagName = false;
          else if (char === "/") continue;
          else if (char === "=") {
            tagName = false;
            attributeName = true;
          }
        } else if (char === "=") {
          if (attributeName) {
            attributeName = false;
            value = "start";
          } else {
            // A bare `=` is an attribute name in malformed HTML, not a value prefix.
            attributeName = true;
          }
        } else if (!/[\t\n\f\r ]/.test(char)) {
          attributeName = true;
        }
      }
      // An unfinished quoted tag consumes the rest of the document in the browser tokenizer.
      if (i === html.length) return out + replacement;
    }
    // Preserve the old result for the empty `<>` construct, which the old regex did not match.
    out += end === start + 1 ? "<>" : replacement;
    at = end + 1;
  }
  return out;
}

/**
 * Character references, numeric and named, as browsers read them in text; only those ending in a semicolon,
 * so an address keeps its "&copy=". Feeds escape text twice ("AI&amp;#8217;s", code shown as "&amp;lt;"),
 * and the text they mean is what readers expect, so "&amp;" goes first.
 */
export function decodeEntities(s: string): string {
  return decodeHTMLStrict(s.replace(/&amp;/g, "&"));
}

/** The text of HTML: without scripts and styles, every tag a word boundary, references decoded, whitespace collapsed. */
export function stripTags(html: string): string {
  return collapseWhitespace(decodeEntities(stripTagMarkup(html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " "))));
}

/** HTML rendered into newline-separated blocks, every tag a word boundary and entities decoded. */
export function htmlBlockText(html: string | null | undefined): string {
  if (!html) return "";
  const withBreaks = html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<\/?(?:p|div|li|h[1-6]|blockquote|figcaption|tr|dt|dd|caption|pre|section|article|aside|header|footer|br)\b[^>]*>/gi, "\n");
  return decodeEntities(stripTagMarkup(withBreaks, " "))
    .split(/\n+/)
    .map((line) => collapseWhitespace(line))
    .filter(Boolean)
    .join("\n");
}

/**
 * Combines text representations of the same document (such as plain body_text and rendered body_html)
 * without duplicating shared paragraphs or dropping blocks unique to a shorter representation.
 */
export function mergeDistinctText(...parts: Array<string | null | undefined>): string {
  const out: string[] = [];
  const seenWhole = new Set<string>();
  const seenBlocks = new Set<string>();
  for (const part of parts) {
    if (!part) continue;
    const whole = collapseWhitespace(part);
    if (!whole || seenWhole.has(whole)) continue;
    seenWhole.add(whole);
    for (const rawBlock of part.split(/\n+/)) {
      const clean = collapseWhitespace(rawBlock);
      if (!clean) continue;
      if (clean.length >= 40 && seenBlocks.has(clean)) continue;
      if (clean.length >= 40) seenBlocks.add(clean);
      out.push(clean);
    }
  }
  return out.join("\n\n");
}

export function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    // XML 1.0 forbids most control characters.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

/** Share of CJK characters among letters; used to decide whether a title needs translation. */
export function cjkRatio(s: string): number {
  const letters = s.match(/[\p{L}]/gu) ?? [];
  if (letters.length === 0) return 0;
  const cjk = s.match(/[㐀-鿿豈-﫿]/g) ?? [];
  return cjk.length / letters.length;
}

export function guessLanguage(s: string): "zh" | "en" | "other" {
  const ratio = cjkRatio(s);
  if (ratio > 0.3) return "zh";
  if (/[a-z]/i.test(s)) return "en";
  return "other";
}

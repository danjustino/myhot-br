import { beijingDate } from "@aihot/contracts/time";
import { describePublicationTime } from "../sources/dates.ts";
// The writing side of the analysis: the prefilter's and the content understanding's inputs, the
// title/summary prompts for everything else, the output parsing and the deterministic guards. The
// wording lives in the industry pack (industry/prompts/); a failed guard falls back without a repair call.
import { IDENTITY_CONTEXT_ALIASES, IDENTITY_LEXICON, PUBLISHER_DOMAINS } from "@aihot/industry/taxonomy";
import { stripTagMarkup, isTargetLanguage as looksZh } from "../lib/text.ts";
export { isTargetLanguage as looksZh } from "../lib/text.ts";
import { onlyXArticleLink } from "../sources/x.ts";
import type { AnalyzeInputArticle } from "./input.ts";
import { promptText } from "./prompts.ts";

export const PREFILTER_SYSTEM = promptText("prefilter");
export const UNDERSTAND_SYSTEM = promptText("understand");

/** Long bodies are truncated head+tail (9,000 head + 3,000 tail codepoints) so opening facts and closing conditions both stay visible. */
export const MAX_BODY_CHARS = 12_000;
export const MAX_BODY_HEAD_CHARS = 9_000;
export const MAX_BODY_TAIL_CHARS = 3_000;

/** Codepoint-safe head+tail truncation that never splits UTF-16 surrogate pairs (e.g. emojis). */
export function truncateBodyHeadTail(
  s: string,
  maxChars = MAX_BODY_CHARS,
  headChars = MAX_BODY_HEAD_CHARS,
  tailChars = MAX_BODY_TAIL_CHARS,
): string {
  const limit = Math.max(0, Math.floor(maxChars));
  // UTF-16 length <= limit guarantees Unicode codepoint count <= limit without allocating.
  if (s.length <= limit) return s;
  const cps = Array.from(s);
  if (cps.length <= limit) return s;
  const head = Math.min(Math.max(0, Math.floor(headChars)), limit);
  const tail = Math.min(Math.max(0, Math.floor(tailChars)), limit - head);
  const omitted = cps.length - head - tail;
  const headText = cps.slice(0, head).join("");
  if (tail === 0) return `${headText}\n[O original tem ${cps.length} caracteres; os ${omitted} caracteres finais foram omitidos]`;
  const tailText = cps.slice(cps.length - tail).join("");
  return `${headText}\n\n[O original tem ${cps.length} caracteres; ${omitted} caracteres do meio foram omitidos aqui; abaixo, um trecho do final]\n\n${tailText}`;
}

const capBody = (s: string) => truncateBodyHeadTail(s);

// Text helpers

export function clampText(s: string, maxChars: number): string {
  const codepoints = Array.from(s);
  return codepoints.length <= maxChars ? s : codepoints.slice(0, maxChars).join("") + "…";
}

/** Short tweet: under 100 characters of Chinese, under 500 of other text. */
export function isShortTweet(text: string): boolean {
  if (!text) return false;
  const cjk = (text.match(/[一-鿿]/g) || []).length;
  return text.length < (cjk > text.length * 0.3 ? 100 : 500);
}

/** HTML, URLs (whose /2025/ paths models took for years) and entities out of article text. */
export function cleanArticleTextForLLM(s: string): string {
  if (!s) return "";
  return stripTagMarkup(s.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, " "))
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/[ \t]*\n[ \t]*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const stripNoise = (s: string) => s.replace(/https?:\/\/\S+/g, " ").replace(/@[A-Za-z0-9_]+/g, " ").replace(/#[A-Za-z0-9_]+/g, " ");

/** A short tweet in Portuguese needs no translation; others do. English tech terms inside Portuguese are normal. */
export function needsShortTweetTranslation(text: string): boolean {
  return !looksZh(stripNoise(text));
}

// The material as the prefilter and the content understanding read it

/** The post is an X Article's link whose article could not be fetched. */
const unfetchedXArticle = (a: AnalyzeInputArticle) => !!a.xPost && a.bodyStatus !== "ok" && onlyXArticleLink(String(a.xPost.text ?? ""));

function materialQuality(a: AnalyzeInputArticle): string {
  if (a.xPost) return "Texto completo (do campo content do RSS / API)";
  if (a.bodyText) return a.source.fetchesBody ? "Texto completo (extraído da página original)" : "Texto completo (do campo content do RSS / API)";
  if (a.excerpt) return "Só o resumo (o feed não traz o texto completo)";
  if (a.bodyStatus === "unconfirmed") return "Falha na coleta; só o título está disponível";
  return "Sem texto aproveitável";
}

/** The material as the prefilter and the content understanding read it. */
export function renderContext(a: AnalyzeInputArticle, opts: { annotateQuoted?: boolean } = {}): string {
  const lines: string[] = [];
  lines.push(`[Fonte] ${a.source.name} (${a.source.kind}, tier=${a.source.tier || "sem nível"})`);
  if (a.source.tags?.length) lines.push(`[Tags da fonte] ${a.source.tags.join(", ")}`);
  const name = a.xPost?.authorName || a.author;
  const handle = a.xPost?.handle;
  if (name || handle) lines.push(`[Autor] ${[name, handle ? `@${handle}` : null].filter(Boolean).join(" · ")}`);
  if (a.publishedAt) lines.push(`[Publicado em] ${describePublicationTime(a.publishedAt, a.publicationTime)}`);
  const media = (a.xPost?.media ?? a.media ?? []) as Array<{ kind?: string }>;
  const images = media.filter((m) => m.kind === "image").length;
  const videos = media.filter((m) => m.kind === "video").length;
  const mediaParts = [images ? `${images} imagem(ns)` : null, videos ? `${videos} vídeo(s)` : null, unfetchedXArticle(a) ? "contém link de artigo longo do X (texto não coletado)" : null].filter(Boolean);
  if (mediaParts.length) lines.push(`[Mídia] ${mediaParts.join(" · ")}`);
  lines.push(`[Link original] ${a.url}`);
  lines.push(`[Título] ${a.title}`);
  const quoted = a.xPost?.quoted?.text ? a.xPost.quoted : null;
  if (quoted) {
    const label = quoted.handle ? `@${quoted.handle}` : "post original";
    const quotedBody = capBody(String(quoted.text));
    if (opts.annotateQuoted) {
      lines.push(`[Citação de ${label}] (o que segue é conteúdo de **outra pessoa** que o autor repostou/citou, não produção do próprio autor)`);
      lines.push(quotedBody);
    } else {
      lines.push(`[Citação de ${label}] ${quotedBody}`);
    }
  }
  lines.push("");
  lines.push(opts.annotateQuoted && quoted ? "[Texto (conteúdo do próprio autor)]" : "[Texto]");
  lines.push(capBody(a.xPost ? String(a.xPost.text ?? a.title) : (a.bodyText ?? a.excerpt ?? "(sem texto)")));
  lines.push("");
  lines.push(`[Qualidade do material] ${materialQuality(a)}`);
  return lines.join("\n");
}

/** The prefilter's user message: the context as a JSON string (the prompt was tuned on this form). */
export const prefilterUser = (a: AnalyzeInputArticle) => JSON.stringify(renderContext(a));

/** No text beyond the title: no body, feed excerpt, post or quoted text. */
export function missingEvidence(a: AnalyzeInputArticle): boolean {
  return !a.bodyText?.trim() && !a.excerpt?.trim() && !String(a.xPost?.text ?? "").trim() && !String(a.xPost?.quoted?.text ?? "").trim();
}

export const understandUser = (a: AnalyzeInputArticle) =>
  ["Compreenda o material abaixo segundo as regras do sistema e devolva os seis campos de uma vez.", renderContext(a, { annotateQuoted: true })].join("\n\n");

// Identity context and guard

const lexiconName = (id: string) => IDENTITY_LEXICON.find((e) => e.id === id)?.name ?? null;

/** Known companies the texts name, by the pack's identity lexicon (each text on its own). */
export function matchEntityIds(texts: Array<string | null | undefined>): string[] {
  const list = texts.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
  return IDENTITY_LEXICON.filter((e) => e.patterns.some((p) => list.some((t) => p.test(t)))).map((e) => e.id);
}

/** A translation may rejoin a name (GPT 5.5 → GPT-5.5): the input counts in both spellings. */
const surfaceVariants = (texts: Array<string | undefined>) => {
  const exact = texts.filter((t): t is string => typeof t === "string" && t.trim().length > 0);
  return [...exact, ...exact.map((t) => t.replace(/\b(gpt|glm)\s+(?=[o\d])/gi, "$1-"))];
};

function publisherEntityId(url?: string): string | null {
  let host: string;
  try {
    host = new URL(url ?? "").hostname.toLowerCase();
  } catch {
    return null;
  }
  return PUBLISHER_DOMAINS.find((e) => e.domains.some((d) => host === d || host.endsWith(`.${d}`)))?.entityId ?? null;
}

export interface TranslateInput {
  title: string;
  text: string;
  sourceKind: string;
  sourceName?: string;
  documentUrl?: string;
  sourceOwnerEntityId?: string | null;
  /** The main post of a tweet (not the quoted one), for the short/long decision. */
  mainText?: string;
  quotedText?: string;
  quotedAuthor?: string;
  publishedAt?: Date;
  publicationTime?: string | null;
  discoveredAt?: Date | null;
}

export function translateInputOf(a: AnalyzeInputArticle): TranslateInput {
  const isX = a.source.kind === "x_search" || !!a.xPost;
  const mainText = isX ? String(a.xPost?.text ?? a.title) : undefined;
  return {
    title: a.title,
    text: isX ? (mainText ?? "") : (a.bodyText ?? a.excerpt ?? ""),
    sourceKind: isX ? "x_search" : a.source.kind,
    sourceName: a.source.name,
    documentUrl: a.url,
    sourceOwnerEntityId: a.source.ownerEntityId ?? null,
    mainText,
    quotedText: a.xPost?.quoted?.text ? String(a.xPost.quoted.text) : undefined,
    quotedAuthor: a.xPost?.quoted?.handle ? String(a.xPost.quoted.handle) : undefined,
    publishedAt: a.publishedAt ?? undefined,
    publicationTime: a.publicationTime,
    discoveredAt: a.discoveredAt ?? null,
  };
}

function identityContext(input: TranslateInput) {
  const publisher = publisherEntityId(input.documentUrl);
  const owner = input.sourceOwnerEntityId && lexiconName(input.sourceOwnerEntityId) ? input.sourceOwnerEntityId : null;
  const texts = [input.title, input.text, input.mainText, input.quotedText, input.sourceName];
  const allowed = new Set(matchEntityIds(surfaceVariants(texts)));
  const joined = texts.filter(Boolean).join("\n");
  for (const alias of IDENTITY_CONTEXT_ALIASES) if (alias.pattern.test(joined)) allowed.add(alias.entityId);
  if (publisher) allowed.add(publisher);
  if (owner) allowed.add(owner);
  return { allowed: [...allowed].sort(), publisher, owner };
}

function identityPrompt(input: TranslateInput): string {
  const ctx = identityContext(input);
  const facts: string[] = [];
  if (ctx.publisher) facts.push(`entidade do domínio que publicou o documento=${lexiconName(ctx.publisher) ?? ctx.publisher}`);
  if (ctx.owner) facts.push(`entidade dona da conta de origem=${lexiconName(ctx.owner) ?? ctx.owner}`);
  return promptText("identity-context", { facts: facts.length > 0 ? facts.join("; ") : "nenhuma entidade publicadora clara identificada" });
}

export interface IdentityGuard {
  outcome: "pass" | "fallback";
  unsupportedTitleEntityIds: string[];
  unsupportedSummaryEntityIds: string[];
}

/**
 * A model only words the copy; it cannot introduce a company the input does not name. A title that
 * does falls back to the original Chinese title (or nothing), a summary that does is dropped.
 */
export function enforceIdentity(input: TranslateInput, copy: { titleZh: string; summaryZh: string }) {
  const allowed = new Set(identityContext(input).allowed);
  const unsupportedTitleEntityIds = matchEntityIds([copy.titleZh]).filter((id) => !allowed.has(id));
  const unsupportedSummaryEntityIds = matchEntityIds([copy.summaryZh]).filter((id) => !allowed.has(id));
  return {
    titleZh: unsupportedTitleEntityIds.length ? (looksZh(input.title) ? input.title : "") : copy.titleZh,
    summaryZh: unsupportedSummaryEntityIds.length ? "" : copy.summaryZh,
    identityGuard: {
      outcome: unsupportedTitleEntityIds.length || unsupportedSummaryEntityIds.length ? "fallback" : "pass",
      unsupportedTitleEntityIds,
      unsupportedSummaryEntityIds,
    } as IdentityGuard,
  };
}

// Answer-first summary length (Portuguese runs about 2.4 times the characters of the Chinese these limits were tuned on)

/** A sentence ends at ! ? or a period followed by a space or the end, so "R$ 7.999" and "iOS 18.1" stay whole. */
export const SENTENCE = /.+?(?:[。！？]+|[!?]+(?=\s|$)|\.(?=\s|$))\s*|.+$/gsu;

export function compactAnswerFirstSummary(summary: string, maxChars = 460): string {
  const text = summary.trim().replace(/\s*\n+\s*/g, " ");
  if (text.length <= maxChars) return text;
  const sentences = text.match(SENTENCE) ?? [text];
  let result = "";
  for (const sentence of sentences) {
    if ((result + sentence).trimEnd().length > maxChars) break;
    result += sentence;
    if (result.length >= 200) break;
  }
  // Whole sentences, even a short one, read better than half of the next.
  if (result) return result.trim();
  // The first sentence alone is too long: cut at a clause boundary, never inside a name, number or enumeration.
  const clauses = text.match(/[^，；,;]+[，；,;]?/gu) ?? [text];
  for (const clause of clauses) {
    if ((result + clause).length + 1 > maxChars) break;
    result += clause;
    if (result.length >= 200) break;
  }
  return result.length >= 120 ? `${result.trimEnd().replace(/[，；,;]$/u, "")}.` : text;
}

function answerFirstSummaryLengthOk(summary: string, input: TranslateInput): boolean {
  const trimmed = summary.trim();
  const sourceLength = (input.sourceKind === "x_search" ? input.text : cleanArticleTextForLLM(input.text)).trim().length;
  const sentences = (trimmed.match(SENTENCE) ?? []).filter((p) => p.trim()).length;
  const rich = sourceLength >= 500;
  return trimmed.length <= 480 && trimmed.length >= (rich ? 200 : 120) && sentences <= 3 && (!rich || sentences >= 2);
}

export const isShortTweetInput = (input: TranslateInput) => input.sourceKind === "x_search" && isShortTweet(input.mainText || input.title);

/** The length rule (compacted without another call) and the identity guard, for any writing model. */
export function finalizeCopy(input: TranslateInput, copy: { titleZh: string; summaryZh: string }) {
  let summaryZh = copy.summaryZh;
  if (!isShortTweetInput(input) && summaryZh && !answerFirstSummaryLengthOk(summaryZh, input)) summaryZh = compactAnswerFirstSummary(summaryZh);
  return enforceIdentity(input, { titleZh: copy.titleZh, summaryZh });
}

// Title/summary prompts for items the content understanding does not write

const sourceName = (name?: string) => name?.trim() || "(não informada)";

function anchorDate(d: Date | undefined): string {
  if (!d || Number.isNaN(d.getTime())) return "não informada";
  return beijingDate(d);
}

export function buildWritingDirectives(input: TranslateInput): string {
  const isX = input.sourceKind === "x_search";
  const short = isShortTweetInput(input);
  const mode = short ? "short_post" : isX ? "long_post" : "article";
  const lines = ["<writing>", `[modo do texto] ${mode}`];
  // Never embed wall-clock `new Date()` here: cross-midnight retries must keep the exact same
  // user prompt hash so completed structure_summarize_article receipts are reused without double billing.
  if (mode === "article") {
    const publishedDate = input.publicationTime?.length === 10 ? input.publicationTime : anchorDate(input.publishedAt);
    const discoveredDate = input.discoveredAt && !Number.isNaN(input.discoveredAt.getTime()) ? beijingDate(input.discoveredAt) : null;
    lines.push(`[Referência de data] Data de publicação do original: ${publishedDate}${discoveredDate ? `; data de coleta: ${discoveredDate}` : ""} (só para entender a ordem dos fatos; não converta tempo relativo em ano no resumo)`);
  }
  lines.push(identityPrompt(input), "</writing>");
  return lines.join("\n");
}

export function buildArticlePrompt(input: TranslateInput): string {
  return promptText("summarize-article", {
    publishedDate: input.publicationTime?.length === 10 ? input.publicationTime : anchorDate(input.publishedAt),
    today: anchorDate(new Date()),
    sourceName: sourceName(input.sourceName),
    identity: identityPrompt(input),
    title: input.title,
    body: input.text ? clampText(cleanArticleTextForLLM(input.text), 6000) : promptText("summarize-article-empty"),
  });
}

/** The quoted post's block, appended after a blank line when there is one. */
function quotedBlock(input: TranslateInput, name: string): string {
  if (!input.quotedText) return "";
  return `\n\n${promptText(name, { quotedLabel: input.quotedAuthor ? `@${input.quotedAuthor}` : "post citado", quotedText: clampText(input.quotedText, 1500) })}`;
}

export function buildShortTweetPrompt(input: TranslateInput): string {
  const post = clampText(input.mainText || input.text || input.title, 4000);
  return promptText("summarize-short-post", { sourceName: sourceName(input.sourceName), identity: identityPrompt(input), post }) + quotedBlock(input, "summarize-short-post-quoted");
}

export function buildLongTweetPrompt(input: TranslateInput): string {
  const post = clampText(input.mainText || input.text || input.title, 4000);
  return promptText("summarize-long-post", { sourceName: sourceName(input.sourceName), identity: identityPrompt(input), post }) + quotedBlock(input, "summarize-long-post-quoted");
}

/** Prompt lines a model sometimes repeats after its answer (来源：…, 【已核验身份上下文】…, 原始标题：…). */
const ECHO_LINE = /^(Fonte[:：]|\[Contexto de identidade verificado\]|Estes fatos servem apenas para evitar|Título original[:：]|\[Referência de data\])/;

/** The answer without prompt lines repeated at its end. */
export function stripEcho(text: string): string {
  const lines = text.split("\n");
  while (lines.length && (lines[lines.length - 1]!.trim() === "" || ECHO_LINE.test(lines[lines.length - 1]!.trim()))) lines.pop();
  return lines.join("\n").trim();
}

/**
 * `titulo:` / `resumo:` / `corpo:` lines, with fallbacks for answers that drop the labels. The original
 * `title_zh:` / `summary_zh:` / `body_zh:` still parse; the prompts dropped them because "_zh" led Qwen into Chinese.
 */
const LABEL = /^(title_zh|summary_zh|body_zh|t[ií]tulo|resumo|corpo)\s*[:：]/i;
export function parseTranslateOutput(text: string): { titleZh: string; summaryZh: string; bodyZh: string } {
  let titleZh = "";
  let summaryZh = "";
  let bodyZh = "";
  let titleLine = -1;
  let summaryLine = -1;
  let bodyLine = -1;
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const t = lines[i]!.trim();
    const title = t.match(/^(?:title_zh|t[ií]tulo)\s*[:：]\s*(.*)$/i);
    if (title) { titleZh = title[1]!.trim(); titleLine = i; continue; }
    const summary = t.match(/^(?:summary_zh|resumo)\s*[:：]\s*(.*)$/i);
    if (summary) { summaryZh = summary[1]!.trim(); summaryLine = i; continue; }
    const body = t.match(/^(?:body_zh|corpo)\s*[:：]\s*(.*)$/i);
    if (body) { bodyZh = body[1]!.trim(); bodyLine = i; continue; }
  }
  // A title without a labelled summary or body: the lines after it are the summary.
  if (titleZh && !summaryZh && bodyLine < 0 && titleLine >= 0) {
    const rest = lines.slice(titleLine + 1).map((l) => l.trim()).filter(Boolean);
    if (rest.length) summaryZh = rest.join("\n");
  }
  // A summary split over lines: join the unlabelled lines after it.
  if (summaryLine >= 0) {
    const more: string[] = [];
    for (let i = summaryLine + 1; i < lines.length; i += 1) {
      const t = lines[i]!.trim();
      if (!t) continue;
      if (LABEL.test(t)) break;
      more.push(t);
    }
    const parts = [summaryZh, ...more].filter(Boolean);
    if (parts.length) summaryZh = parts.join("\n");
  }
  // A body over lines keeps its paragraph breaks.
  if (bodyLine >= 0) {
    const more: string[] = [];
    for (let i = bodyLine + 1; i < lines.length; i += 1) {
      if (LABEL.test(lines[i]!.trim())) break;
      more.push(lines[i]!);
    }
    while (more.length && more[more.length - 1]!.trim() === "") more.pop();
    const parts = bodyZh ? [bodyZh, ...more] : more;
    if (parts.length) bodyZh = parts.join("\n");
  }
  if (!titleZh && !summaryZh && !bodyZh) {
    const rest = text.trim().split(/\r?\n/).filter(Boolean);
    if (rest.length >= 2) {
      titleZh = rest[0]!.trim();
      summaryZh = rest.slice(1).join("\n").trim();
    } else if (rest.length === 1) {
      titleZh = rest[0]!.trim();
    }
  }
  return { titleZh, summaryZh: stripEcho(summaryZh), bodyZh: stripEcho(bodyZh) };
}

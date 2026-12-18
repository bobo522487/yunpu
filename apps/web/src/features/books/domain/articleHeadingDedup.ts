function normalizeHeadingForCompare(text: string): string {
  return text
    .replace(/[《》「」『』【】\s\u3000]/g, '')
    .trim()
    .toLowerCase();
}

function stripTagsQuick(html: string): string {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .trim();
}

export interface LeadingArticleHeading {
  tag: 'h1' | 'h2' | 'h3';
  text: string;
}

/**
 * Inspect whether an article HTML fragment begins with a heading element (ignoring leading whitespace/empty tags).
 */
export function getLeadingArticleHeading(html?: string): LeadingArticleHeading | null {
  if (!html) return null;
  const trimmed = html
    .replace(/^(?:\s|<p>\s*(?:<br\s*\/?>|&nbsp;)*\s*<\/p>)+/i, '')
    .trim();
  const match = trimmed.match(/^<(h[1-3])(?:\s[^>]*)?>([\s\S]*?)<\/\1>/i);
  if (!match) return null;
  const tag = match[1].toLowerCase() as 'h1' | 'h2' | 'h3';
  const text = stripTagsQuick(match[2]).replace(/\s+/g, ' ').trim();
  if (!text) return null;
  return { tag, text };
}

/**
 * ADR-0113: 正文开头标题优先去重。
 * 若谱文正文首块本身为 `<h1>`，或首块 `<h2>` 与目录标题 `pageTitle` 同名，
 * 则由正文首块承担页面主标题，不再额外重复绘制 `pageTitle`。
 */
export function shouldSuppressArticlePageTitle(
  pageTitle?: string,
  contentHtml?: string,
): boolean {
  const title = (pageTitle || '').trim();
  if (!title) return true;
  const leading = getLeadingArticleHeading(contentHtml);
  if (!leading) return false;
  if (leading.tag === 'h1') return true;
  if (
    leading.tag === 'h2' &&
    normalizeHeadingForCompare(leading.text) === normalizeHeadingForCompare(title)
  ) {
    return true;
  }
  return false;
}

const STRIPPED_BOOK_PROSE_STYLE_PROPS = new Set([
  'line-height',
  'font-size',
  'font-family',
]);

const PROSE_TAG_RE = /<(p|span|h[1-6]|li|blockquote|strong|em|u|a)\b([^>]*)>/gi;

/**
 * Strip editor/pasted inline typography declarations (`line-height`, `font-size`,
 * `font-family`) from article prose tags so every article in a compiled book
 * consistently follows the book's layout preset, while preserving alignment
 * (`text-align`), emphasis (`font-weight`, `color`), and system `<table>` blocks.
 */
export function normalizeBookArticleHtml(html?: string): string {
  if (!html) return '';
  return html.replace(PROSE_TAG_RE, (full, tag: string, attrs: string) => {
    if (!/\bstyle\s*=/i.test(attrs)) return full;
    const nextAttrs = attrs.replace(
      /\s*\bstyle\s*=\s*(["'])([\s\S]*?)\1/gi,
      (_m: string, quote: string, styleBody: string) => {
        const kept = styleBody
          .split(';')
          .map((decl) => decl.trim())
          .filter(Boolean)
          .filter((decl) => {
            const colonIdx = decl.indexOf(':');
            if (colonIdx <= 0) return false;
            const prop = decl.slice(0, colonIdx).trim().toLowerCase();
            return !STRIPPED_BOOK_PROSE_STYLE_PROPS.has(prop);
          });
        if (kept.length === 0) return '';
        return ` style=${quote}${kept.join('; ')}${quote}`;
      },
    );
    return `<${tag}${nextAttrs}>`;
  });
}

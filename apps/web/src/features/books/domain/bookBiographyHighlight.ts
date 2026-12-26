import { formatBookSpouseName, type SpouseLike } from './bookSpouseFormat';

export interface BiographyTextSpan {
  text: string;
  bold: boolean;
  /** 是否为内嵌互见页码标记（如 P2、P12），用于现代横排三列表格以小号紧凑字号渲染。 */
  isPageRef?: boolean;
}

const SINGLE_CHAR_PREV_DELIM = new Set([
  '配',
  '娶',
  '适',
  '夫',
  '妻',
  '妣',
  '父',
  '母',
  '子',
  '女',
  '：',
  ':',
  '、',
  '，',
  ',',
  '；',
  ';',
  ' ',
  '　',
]);

const SINGLE_CHAR_NEXT_DELIM = new Set([
  '、',
  '，',
  ',',
  '。',
  '；',
  ';',
  '：',
  ':',
  '（',
  '(',
  '）',
  ')',
  ' ',
  '　',
  '\n',
]);

export function collectBiographyHighlightNames(params: {
  selfName?: string | null;
  fatherName?: string | null;
  spouses?: readonly SpouseLike[];
  childrenNames?: readonly string[];
}): string[] {
  const unique = new Set<string>();
  const add = (val?: string | null) => {
    const trimmed = val?.trim();
    if (trimmed) unique.add(trimmed);
  };

  add(params.selfName);
  add(params.fatherName);
  for (const sp of params.spouses ?? []) {
    add(formatBookSpouseName(sp));
  }
  for (const childName of params.childrenNames ?? []) {
    add(childName);
  }

  return Array.from(unique).sort(
    (a, b) => Array.from(b).length - Array.from(a).length,
  );
}

/**
 * Split biography prose into normal/bold spans so referenced person names
 * (spouses, children, father, etc.) render in bold without false-positive
 * bolding inside dates or ordinary words for single-character names (ADR-0119).
 */
export function tokenizeBiographyWithBoldNames(
  text: string,
  names?: readonly string[],
): BiographyTextSpan[] {
  if (!text) return [];
  const cleaned = Array.from(
    new Set((names ?? []).map((n) => n.trim()).filter(Boolean)),
  ).sort((a, b) => Array.from(b).length - Array.from(a).length);

  if (cleaned.length === 0) {
    return [{ text, bold: false }];
  }

  const spans: BiographyTextSpan[] = [];
  const pushSpan = (chunk: string, bold: boolean) => {
    if (!chunk) return;
    const prev = spans[spans.length - 1];
    if (prev && prev.bold === bold) {
      prev.text += chunk;
    } else {
      spans.push({ text: chunk, bold });
    }
  };

  const chars = Array.from(text);
  const nameCharsList = cleaned.map((n) => Array.from(n));

  let i = 0;
  while (i < chars.length) {
    let matchedLen = 0;

    for (const nc of nameCharsList) {
      const len = nc.length;
      if (i + len > chars.length) continue;

      let matches = true;
      for (let k = 0; k < len; k++) {
        if (chars[i + k] !== nc[k]) {
          matches = false;
          break;
        }
      }
      if (!matches) continue;

      if (len === 1) {
        const prevCh = i > 0 ? chars[i - 1] : '';
        const nextCh = i + 1 < chars.length ? chars[i + 1] : '';
        const prevOk = i === 0 || SINGLE_CHAR_PREV_DELIM.has(prevCh);
        const nextOk = i + 1 === chars.length || SINGLE_CHAR_NEXT_DELIM.has(nextCh);
        if (!prevOk || !nextOk) continue;
      }

      matchedLen = len;
      break;
    }

    if (matchedLen > 0) {
      pushSpan(chars.slice(i, i + matchedLen).join(''), true);
      i += matchedLen;
    } else {
      pushSpan(chars[i], false);
      i += 1;
    }
  }

  return spans;
}

export function partitionChildrenRefsBySex<
  T extends { name: string; sex?: 'male' | 'female' | 'other' | 'unknown' },
>(refs: readonly T[] | undefined): { sons: T[]; daughters: T[] } {
  const sons: T[] = [];
  const daughters: T[] = [];
  for (const item of refs ?? []) {
    if (item.sex === 'female') {
      daughters.push(item);
    } else {
      sons.push(item);
    }
  }
  return { sons, daughters };
}

/**
 * 合并行传模板输出的加粗片段与亲属人名高亮（ADR-0121）：
 * 已加粗片段保持加粗，非加粗片段仍按亲属人名自动高亮加粗。
 */
export function mergeBiographyRunsWithBoldNames(
  runs: readonly BiographyTextSpan[] | undefined,
  fallbackText: string,
  names?: readonly string[],
): BiographyTextSpan[] {
  if (!runs || runs.length === 0) {
    return tokenizeBiographyWithBoldNames(fallbackText, names);
  }
  const result: BiographyTextSpan[] = [];
  const push = (chunk: string, bold: boolean) => {
    if (!chunk) return;
    const prev = result[result.length - 1];
    if (prev && prev.bold === bold) {
      prev.text += chunk;
    } else {
      result.push({ text: chunk, bold });
    }
  };
  for (const run of runs) {
    if (!run.text) continue;
    if (run.bold) {
      push(run.text, true);
    } else {
      for (const seg of tokenizeBiographyWithBoldNames(run.text, names)) {
        push(seg.text, seg.bold);
      }
    }
  }
  return result;
}

const INLINE_PAGE_REF_PATTERN =
  /(☞(?:\d+|[零〇一二三四五六七八九十百千]+)|(?<![A-Za-z0-9])P(?:\d+|[零〇一二三四五六七八九十百千]+))(?![A-Za-z0-9])/g;

/**
 * 将行传富文本 span 中的互见页码（如 `P2`、`P12`、`P五`）拆分为独立 `isPageRef: true` 片段，
 * 供现代横排三列表格在 Web 预览与 PDF 矢量绘制中统一以小号紧凑字号呈现（ADR-0195）。
 */
export function splitInlinePageRefSpans(
  spans: readonly BiographyTextSpan[],
): BiographyTextSpan[] {
  const out: BiographyTextSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    INLINE_PAGE_REF_PATTERN.lastIndex = 0;
    let lastIdx = 0;
    let match: RegExpExecArray | null;
    while ((match = INLINE_PAGE_REF_PATTERN.exec(span.text)) !== null) {
      if (match.index > lastIdx) {
        out.push({
          text: span.text.slice(lastIdx, match.index),
          bold: span.bold,
        });
      }
      out.push({
        text: match[1]!,
        bold: false,
        isPageRef: true,
      });
      lastIdx = match.index + match[0].length;
    }
    if (lastIdx < span.text.length) {
      out.push({
        text: span.text.slice(lastIdx),
        bold: span.bold,
      });
    }
  }
  return out;
}

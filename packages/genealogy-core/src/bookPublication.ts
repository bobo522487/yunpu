/**
 * 跨端共享谱书出版物（CompiledPage）纯展示视图模型模块。
 * 零外部依赖，同时供 Web（预览渲染、打印校样、阅读器目录）与小程序（经 core:cjs:gen 编译）复用。
 */

export interface CoreCompiledTocEntryInput {
  title?: string | null;
  sectionLabel?: string | null;
  pageNo?: number | null;
  level?: number | null;
}

export interface CoreCompiledIndexRowInput {
  generation?: number | string | null;
  name?: string | null;
  fatherName?: string | null;
  pageRef?: number | string | null;
}

export interface CoreCompiledTreePersonInput {
  id?: string | null;
  generation?: number | string | null;
  name?: string | null;
  rank?: string | null;
}

export interface CoreCompiledLineageEntryInput {
  id?: string | null;
  generation?: number | string | null;
  name?: string | null;
  fatherName?: string | null;
  summaryText?: string | null;
}

export type CoreFrontMatterStyle =
  | "none"
  | "pine_gold"
  | "indigo_gold"
  | "ochre_ivory"
  | "cinnabar_gold"
  | "traditional"
  | "song_landscape"
  | "palace_dragon"
  | "modern";

export type CoreFrontMatterFontFamily =
  | "zhaohua"
  | "kinghwa"
  | "qijic"
  | "song"
  | "kai"
  | "fangsong"
  | "mashanzheng"
  | "hei";

export interface CoreFrontMatterFieldTypography {
  fontFamily?: CoreFrontMatterFontFamily;
  fontSize?: number;
  letterSpacing?: number;
  color?: string;
  textAlign?: "left" | "center" | "right";
  fontWeight?: "normal" | "bold";
  fontStyle?: "normal" | "italic";
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  backgroundColor?: string;
  backgroundImage?: string;
  writingMode?: "horizontal" | "vertical";
  opacity?: number;
}

export interface CoreFrontMatterCopyrightRow {
  key: string;
  label: string;
  value: string;
  fieldKey?: string;
  multiline?: boolean;
}

export interface CoreFrontMatterPayload {
  style: CoreFrontMatterStyle;
  eyebrow?: string;
  junwang?: string;
  hallName?: string;
  title?: string;
  subtitle?: string;
  volumeNo?: string;
  volumeTitle?: string;
  backgroundColor?: string;
  backgroundImageUrl?: string;
  direction?: "vertical" | "horizontal";
  sealText?: string;
  editor?: string;
  responsibleEditor?: string;
  publisher?: string;
  compilationDate?: string;
  summary?: string;
  custodyNote?: string;
  archiveCode?: string;
  receiptNo?: string;
  coverPattern?: "none" | "pattern_1" | "pattern_2" | "pattern_3" | "pattern_4";
  coverTitleSlipStyle?: "white" | "gold";
  qrImageDataUrl?: string;
  qrUrl?: string;
  copyrightRows?: CoreFrontMatterCopyrightRow[];
  footerNote?: string;
  visibleFields?: string[];
  fieldStyles?: Record<string, CoreFrontMatterFieldTypography>;
}

export interface CoreCompiledPageInput {
  pageNo?: number | null;
  type?: string | null;
  sectionCode?: string | null;
  headerTitle?: string | null;
  eyebrowTitle?: string | null;
  hallName?: string | null;
  title?: string | null;
  author?: string | null;
  contentHtml?: string | null;
  content?: string | null;
  pageTemplate?: CoreFrontMatterStyle | null;
  frontMatter?: CoreFrontMatterPayload | null;
  tocEntries?: CoreCompiledTocEntryInput[] | null;
  indexRows?: CoreCompiledIndexRowInput[] | null;
  treePersons?: CoreCompiledTreePersonInput[] | null;
  lineageEntries?: CoreCompiledLineageEntryInput[] | null;
}

export interface CoreBookTocItem {
  key: string;
  title: string;
  sectionLabel: string;
  level: number;
  pageNo: number;
  pageIndex: number;
}

export interface CoreNormalizedTocEntry {
  key: string;
  title: string;
  pageNo: number;
  level: number;
  sectionLabel: string;
}

export interface CoreNormalizedIndexRow {
  key: string;
  generation: string;
  generationLabel: string;
  name: string;
  fatherName: string;
  pageRef: string;
  refLabel: string;
  targetPageNo: number;
}

export interface CoreNormalizedTreePerson {
  key: string;
  generation: string;
  generationLabel: string;
  indentLevel: number;
  name: string;
  rank: string;
}

export interface CoreNormalizedLineageEntry {
  key: string;
  generation: string;
  generationLabel: string;
  bracketGenerationLabel: string;
  name: string;
  fatherName: string;
  fatherText: string;
  summaryText: string;
}

export interface CoreCompiledPageViewModel {
  pageIndex: number;
  pageNo: number;
  type: string;
  sectionCode: string;
  sectionLabel: string;
  headerTitle: string;
  eyebrowTitle: string;
  hallName: string;
  title: string;
  author: string;
  contentHtml: string;
  pageTemplate?: CoreFrontMatterStyle;
  frontMatter?: CoreFrontMatterPayload;
  paragraphs: string[];
  tocEntries: CoreNormalizedTocEntry[];
  indexRows: CoreNormalizedIndexRow[];
  treePersons: CoreNormalizedTreePerson[];
  lineageEntries: CoreNormalizedLineageEntry[];
}

export const BOOK_SECTION_LABELS: Readonly<Record<string, string>> = {
  cover: "封面",
  cover_inside: "封面内页",
  title_page: "扉页",
  copyright: "版权",
  back_cover_inside: "封底内页",
  back_cover: "封底",
  blank_spacer: "空白衬页",
  toc: "目录",
  preface: "卷首",
  body: "正文",
  lineage: "世系",
  appendix: "附录",
};

const HTML_ENTITY_MAP: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&ldquo;": "“",
  "&rdquo;": "”",
  "&mdash;": "—",
};

function decodeHtmlEntities(text: string): string {
  return String(text || "").replace(
    /&(?:nbsp|amp|lt|gt|quot|#39|ldquo|rdquo|mdash);/g,
    (match) => HTML_ENTITY_MAP[match] || match,
  );
}

function parsePositiveGeneration(
  raw: number | string | null | undefined,
): number | null {
  if (raw == null) return null;
  if (typeof raw === "string" && raw.trim() === "") return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.floor(num);
}

/**
 * 谱书版面中文数字（古籍排版域）：
 * 1 → 一，10 → 十，12 → 十二，20 → 二十，100 → 一百，105 → 一百零五，110 → 一百一十，128 → 一百二十八。
 */
export function toChineseNumeral(num: number): string {
  const value = Math.floor(Number(num));
  if (!Number.isFinite(value) || value <= 0) return String(num ?? "");
  const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

  const formatUnder100 = (n: number, omitLeadingOneForTen: boolean): string => {
    if (n < 10) return digits[n];
    const tens = Math.floor(n / 10);
    const ones = n % 10;
    const tensPrefix =
      tens === 1 && omitLeadingOneForTen ? "十" : `${digits[tens]}十`;
    return `${tensPrefix}${ones > 0 ? digits[ones] : ""}`;
  };

  if (value < 100) {
    return formatUnder100(value, true);
  }
  if (value < 1000) {
    const hundreds = Math.floor(value / 100);
    const rem = value % 100;
    if (rem === 0) return `${digits[hundreds]}百`;
    if (rem < 10) return `${digits[hundreds]}百零${digits[rem]}`;
    return `${digits[hundreds]}百${formatUnder100(rem, false)}`;
  }
  if (value < 10000) {
    const thousands = Math.floor(value / 1000);
    const rem = value % 1000;
    if (rem === 0) return `${digits[thousands]}千`;
    if (rem < 100) {
      return `${digits[thousands]}千零${formatUnder100(rem, false)}`;
    }
    const hundreds = Math.floor(rem / 100);
    const subRem = rem % 100;
    if (subRem === 0) return `${digits[thousands]}千${digits[hundreds]}百`;
    if (subRem < 10) {
      return `${digits[thousands]}千${digits[hundreds]}百零${digits[subRem]}`;
    }
    return `${digits[thousands]}千${digits[hundreds]}百${formatUnder100(subRem, false)}`;
  }
  return String(value);
}

/**
 * 将谱文 HTML 安全转为纯文本段落数组，供小程序等无富文本端渲染。
 */
export function htmlToParagraphs(html: string): string[] {
  const raw = String(html || "");
  if (!raw.trim()) return [];
  const withBreaks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|tr)>/gi, "\n");
  const stripped = decodeHtmlEntities(withBreaks.replace(/<[^>]+>/g, ""));
  return stripped
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export function getBookPageDisplayTitle(
  page: CoreCompiledPageInput | null | undefined,
): string {
  if (!page) return "";
  if (page.title) return String(page.title);
  if (page.headerTitle) return String(page.headerTitle);
  if (page.eyebrowTitle) return String(page.eyebrowTitle);
  const sectionLabel = page.sectionCode
    ? BOOK_SECTION_LABELS[page.sectionCode]
    : undefined;
  return sectionLabel || `第 ${page.pageNo || 1} 页`;
}

/**
 * 从谱书页面序列提取目录条目：
 * 优先复用编译产出的 `toc` 页 `tocEntries`，若无则按页标题自动去重归并。
 */
export function extractBookToc(
  pages: readonly CoreCompiledPageInput[] | null | undefined,
): CoreBookTocItem[] {
  const list = Array.isArray(pages) ? pages : [];
  if (list.length === 0) return [];

  const pageNoToIndex = new Map<number, number>();
  list.forEach((p, idx) => {
    const num = Number(p?.pageNo);
    if (Number.isFinite(num) && !pageNoToIndex.has(num)) {
      pageNoToIndex.set(num, idx);
    }
  });

  const tocPage = list.find(
    (p) =>
      p &&
      p.type === "toc" &&
      Array.isArray(p.tocEntries) &&
      p.tocEntries.length > 0,
  );
  if (tocPage?.tocEntries) {
    return tocPage.tocEntries.map(
      (entry: CoreCompiledTocEntryInput, idx: number) => {
        const targetPageNo = Number(entry.pageNo) || 1;
        const pageIndex = pageNoToIndex.has(targetPageNo)
          ? (pageNoToIndex.get(targetPageNo) as number)
          : Math.max(0, Math.min(list.length - 1, targetPageNo - 1));
        return {
          key: `toc_${idx}_${targetPageNo}`,
          title: String(entry.title || `第 ${targetPageNo} 页`),
          sectionLabel: String(entry.sectionLabel || ""),
          level: Number(entry.level) || 1,
          pageNo: targetPageNo,
          pageIndex,
        };
      },
    );
  }

  const items: CoreBookTocItem[] = [];
  let lastKey = "";
  list.forEach((p, idx) => {
    const title = getBookPageDisplayTitle(p);
    const dedupKey = `${p?.type ?? ""}:${title}`;
    if (dedupKey === lastKey) return;
    lastKey = dedupKey;
    items.push({
      key: `auto_${idx}`,
      title,
      sectionLabel:
        (p?.sectionCode && BOOK_SECTION_LABELS[p.sectionCode]) || "",
      level: p?.type === "cover" || p?.type === "toc" ? 1 : 2,
      pageNo: Number(p?.pageNo) || idx + 1,
      pageIndex: idx,
    });
  });
  return items;
}

/**
 * 归一化单页 CompiledPage 为平台无关展示视图模型。
 * 统一 6 类页型的世次写法、吊线缩进层级（indentLevel）、父讳括注与页码引用，
 * Web（预览/打印）与小程序只需按自身单位映射展示。
 */
export function normalizeCompiledPage(
  rawPage: CoreCompiledPageInput | null | undefined,
  index = 0,
): CoreCompiledPageViewModel {
  const page = rawPage || {};
  const type = String(page.type || "article");
  const sectionCode = String(page.sectionCode || "body");
  const rawHtml = String(page.contentHtml || page.content || "");

  const base: CoreCompiledPageViewModel = {
    pageIndex: index,
    pageNo: Number(page.pageNo) || index + 1,
    type,
    sectionCode,
    sectionLabel: BOOK_SECTION_LABELS[sectionCode] || "谱书正文",
    headerTitle: String(page.headerTitle || ""),
    eyebrowTitle: String(page.eyebrowTitle || ""),
    hallName: String(page.hallName || ""),
    title: String(page.title || page.headerTitle || ""),
    author: String(page.author || ""),
    contentHtml: rawHtml,
    pageTemplate:
      page.pageTemplate === "none" ||
      page.pageTemplate === "pine_gold" ||
      page.pageTemplate === "indigo_gold" ||
      page.pageTemplate === "ochre_ivory" ||
      page.pageTemplate === "cinnabar_gold" ||
      page.pageTemplate === "song_landscape" ||
      page.pageTemplate === "palace_dragon" ||
      page.pageTemplate === "modern" ||
      page.pageTemplate === "traditional"
        ? page.pageTemplate
        : undefined,
    frontMatter: page.frontMatter ?? undefined,
    paragraphs: [],
    tocEntries: [],
    indexRows: [],
    treePersons: [],
    lineageEntries: [],
  };

  if (type === "article") {
    base.paragraphs = htmlToParagraphs(rawHtml);
  } else if (type === "toc") {
    base.tocEntries = Array.isArray(page.tocEntries)
      ? page.tocEntries.map((e, i) => ({
          key: `e_${i}`,
          title: String(e.title || ""),
          pageNo: Number(e.pageNo) || 1,
          level: Number(e.level) || 1,
          sectionLabel: String(e.sectionLabel || ""),
        }))
      : [];
  } else if (type === "lineage_index") {
    base.indexRows = Array.isArray(page.indexRows)
      ? page.indexRows.map((r, i) => {
          const gen = parsePositiveGeneration(r.generation);
          return {
            key: `idx_${i}`,
            generation: gen != null ? String(gen) : "",
            generationLabel: gen != null ? `第${toChineseNumeral(gen)}世` : "",
            name: String(r.name || ""),
            fatherName: String(r.fatherName || ""),
            pageRef: r.pageRef != null ? String(r.pageRef) : "",
            refLabel: r.pageRef != null ? `P.${r.pageRef}` : "",
            targetPageNo: Number(r.pageRef) || 0,
          };
        })
      : [];
  } else if (type === "lineage_tree") {
    const treePersons = Array.isArray(page.treePersons) ? page.treePersons : [];
    const parsedGenerations = treePersons.map((tp) =>
      parsePositiveGeneration(tp.generation),
    );
    const validGenerations = parsedGenerations.filter(
      (gen): gen is number => gen != null,
    );
    const minGeneration =
      validGenerations.length > 0 ? Math.min(...validGenerations) : 1;
    base.treePersons = treePersons.map((tp, i) => {
      const generation = parsedGenerations[i];
      return {
        key: tp.id ? `${tp.id}_${i}` : `tp_${i}`,
        generation: generation != null ? String(generation) : "",
        generationLabel:
          generation != null ? `[${toChineseNumeral(generation)}世]` : "",
        indentLevel:
          generation != null ? Math.max(0, generation - minGeneration) : 0,
        name: String(tp.name || ""),
        rank: String(tp.rank || ""),
      };
    });
  } else if (type === "lineage_table") {
    base.lineageEntries = Array.isArray(page.lineageEntries)
      ? page.lineageEntries.map((le, i) => {
          const gen = parsePositiveGeneration(le.generation);
          const genLabel = gen != null ? `第${toChineseNumeral(gen)}世` : "";
          return {
            key: le.id ? `${le.id}_${i}` : `le_${i}`,
            generation: gen != null ? String(gen) : "",
            generationLabel: genLabel,
            bracketGenerationLabel: genLabel ? `[${genLabel}]` : "",
            name: String(le.name || ""),
            fatherName: String(le.fatherName || ""),
            fatherText: le.fatherName ? `（${le.fatherName}之子）` : "",
            summaryText: String(le.summaryText || ""),
          };
        })
      : [];
  }

  return base;
}

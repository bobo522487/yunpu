/**
 * 云谱小程序谱书结构化只读阅读器纯逻辑模块（ADR-0082）。
 * 直接消费后端 BookEdition.pages（CompiledPageSchema[]），
 * 零 PDF/图片渲染依赖，无编辑与导出入口。
 */

const ENTITY_MAP = {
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

function decodeEntities(text) {
  return String(text || "").replace(
    /&(?:nbsp|amp|lt|gt|quot|#39|ldquo|rdquo|mdash);/g,
    (m) => ENTITY_MAP[m] || m,
  );
}

/**
 * 将谱文 HTML 安全转为纯文本段落数组，适配小程序原生 <text> 渲染与字号切换。
 */
function htmlToParagraphs(html) {
  const raw = String(html || "");
  if (!raw.trim()) return [];
  const withBreaks = raw
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|div|h[1-6]|li|blockquote|tr)>/gi, "\n");
  const stripped = decodeEntities(withBreaks.replace(/<[^>]+>/g, ""));
  return stripped
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

const SECTION_LABELS = {
  cover: "封面",
  toc: "目录",
  preface: "序跋凡例",
  body: "族谱正文",
  lineage: "吊线图",
  appendix: "附录",
};

function getPageDisplayTitle(page) {
  if (!page) return "";
  if (page.title) return String(page.title);
  if (page.headerTitle) return String(page.headerTitle);
  if (page.eyebrowTitle) return String(page.eyebrowTitle);
  return SECTION_LABELS[page.sectionCode] || `第 ${page.pageNo || 1} 页`;
}

/**
 * 从 BookEdition.pages 提取目录抽屉项。
 * 优先复用编译生成的 toc 页 tocEntries，若无则按页眉/标题自动归并章节。
 */
function extractBookToc(pages) {
  const list = Array.isArray(pages) ? pages : [];
  if (list.length === 0) return [];

  const pageNoToIndex = new Map();
  list.forEach((p, idx) => {
    const num = Number(p && p.pageNo);
    if (Number.isFinite(num) && !pageNoToIndex.has(num)) {
      pageNoToIndex.set(num, idx);
    }
  });

  const tocPage = list.find(
    (p) => p && p.type === "toc" && Array.isArray(p.tocEntries) && p.tocEntries.length > 0,
  );
  if (tocPage) {
    return tocPage.tocEntries.map((entry, idx) => {
      const targetPageNo = Number(entry.pageNo) || 1;
      const pageIndex = pageNoToIndex.has(targetPageNo)
        ? pageNoToIndex.get(targetPageNo)
        : Math.max(0, Math.min(list.length - 1, targetPageNo - 1));
      return {
        key: `toc_${idx}_${targetPageNo}`,
        title: String(entry.title || `第 ${targetPageNo} 页`),
        sectionLabel: String(entry.sectionLabel || ""),
        level: Number(entry.level) || 1,
        pageNo: targetPageNo,
        pageIndex,
      };
    });
  }

  // Fallback: deduplicate consecutive identical section/title headings
  const items = [];
  let lastKey = "";
  list.forEach((p, idx) => {
    const title = getPageDisplayTitle(p);
    const dedupKey = `${p.type}:${title}`;
    if (dedupKey === lastKey) return;
    lastKey = dedupKey;
    items.push({
      key: `auto_${idx}`,
      title,
      sectionLabel: SECTION_LABELS[p.sectionCode] || "",
      level: p.type === "cover" || p.type === "toc" ? 1 : 2,
      pageNo: Number(p.pageNo) || idx + 1,
      pageIndex: idx,
    });
  });
  return items;
}

/**
 * 谱书版面中文数字（古籍排版域）：1 → 一，12 → 十二。
 * 与 Web `lib/banxinTypography.toChineseNumeral` 同口径；画布 UI 的世次
 * 仍走共享核心 `第 3 世`（ADR-0085 PR3 第六批）。
 */
function toChineseNumeral(num) {
  const value = Math.floor(Number(num));
  if (!Number.isFinite(value) || value <= 0) return String(num ?? "");
  const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  if (value < 10) return digits[value];
  if (value === 10) return "十";
  if (value < 20) return `十${digits[value % 10]}`;
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    return `${digits[tens]}十${ones > 0 ? digits[ones] : ""}`;
  }
  return String(value);
}

/**
 * 归一化单页 CompiledPage 为 WXML 可直接渲染的只读视图模型。
 * 三种谱系页型的行文（世次写法、缩进、父讳括注、页码引用）与 Web
 * `CompiledPageRenderer` 同口径，逐行标签在此预计算，WXML 只做展示。
 */
function normalizeCompiledPage(rawPage, index) {
  const page = rawPage || {};
  const type = String(page.type || "article");
  const base = {
    pageIndex: index,
    pageNo: Number(page.pageNo) || index + 1,
    type,
    sectionCode: String(page.sectionCode || "body"),
    sectionLabel: SECTION_LABELS[page.sectionCode] || "谱书正文",
    headerTitle: String(page.headerTitle || ""),
    eyebrowTitle: String(page.eyebrowTitle || ""),
    hallName: String(page.hallName || ""),
    title: String(page.title || page.headerTitle || ""),
    author: String(page.author || ""),
    paragraphs: [],
    tocEntries: [],
    indexRows: [],
    treePersons: [],
    lineageEntries: [],
  };

  if (type === "article") {
    base.paragraphs = htmlToParagraphs(page.contentHtml || page.content || "");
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
      ? page.indexRows.map((r, i) => ({
          key: `idx_${i}`,
          generation: r.generation != null ? String(r.generation) : "",
          generationLabel:
            r.generation != null
              ? `第${toChineseNumeral(r.generation)}世`
              : "",
          name: String(r.name || ""),
          fatherName: String(r.fatherName || ""),
          pageRef: r.pageRef != null ? String(r.pageRef) : "",
          refLabel: r.pageRef != null ? `P.${r.pageRef}` : "",
          targetPageNo: Number(r.pageRef) || 0,
        }))
      : [];
  } else if (type === "lineage_tree") {
    const treePersons = Array.isArray(page.treePersons) ? page.treePersons : [];
    const generations = treePersons
      .map((tp) => Number(tp.generation))
      .filter((gen) => Number.isFinite(gen));
    const minGeneration = generations.length > 0 ? Math.min(...generations) : 1;
    base.treePersons = treePersons.map((tp, i) => {
      const generation = Number(tp.generation);
      const hasGeneration = Number.isFinite(generation);
      return {
        key: tp.id || `tp_${i}`,
        generation: tp.generation != null ? String(tp.generation) : "",
        generationLabel: hasGeneration
          ? `[${toChineseNumeral(generation)}世]`
          : "",
        indentRpx: hasGeneration
          ? Math.max(0, generation - minGeneration) * 28
          : 0,
        name: String(tp.name || ""),
        rank: String(tp.rank || ""),
      };
    });
  } else if (type === "lineage_table") {
    base.lineageEntries = Array.isArray(page.lineageEntries)
      ? page.lineageEntries.map((le, i) => ({
          key: le.id || `le_${i}`,
          generation: le.generation != null ? String(le.generation) : "",
          generationLabel:
            le.generation != null
              ? `第${toChineseNumeral(le.generation)}世`
              : "",
          name: String(le.name || ""),
          fatherName: String(le.fatherName || ""),
          fatherText: le.fatherName ? `（${le.fatherName}之子）` : "",
          summaryText: String(le.summaryText || ""),
        }))
      : [];
  }

  return base;
}

module.exports = {
  toChineseNumeral,
  htmlToParagraphs,
  extractBookToc,
  normalizeCompiledPage,
};

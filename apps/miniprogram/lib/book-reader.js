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
  lineage: "世系吊线",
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
 * 归一化单页 CompiledPage 为 WXML 可直接渲染的只读视图模型。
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
          name: String(r.name || ""),
          fatherName: String(r.fatherName || ""),
          pageRef: r.pageRef != null ? String(r.pageRef) : "",
        }))
      : [];
  } else if (type === "lineage_tree") {
    base.treePersons = Array.isArray(page.treePersons)
      ? page.treePersons.map((tp, i) => ({
          key: tp.id || `tp_${i}`,
          generation: tp.generation != null ? String(tp.generation) : "",
          name: String(tp.name || ""),
          rank: String(tp.rank || ""),
        }))
      : [];
  } else if (type === "lineage_table") {
    base.lineageEntries = Array.isArray(page.lineageEntries)
      ? page.lineageEntries.map((le, i) => ({
          key: le.id || `le_${i}`,
          generation: le.generation != null ? String(le.generation) : "",
          name: String(le.name || ""),
          fatherName: String(le.fatherName || ""),
          summaryText: String(le.summaryText || ""),
        }))
      : [];
  }

  return base;
}

module.exports = {
  htmlToParagraphs,
  extractBookToc,
  normalizeCompiledPage,
};

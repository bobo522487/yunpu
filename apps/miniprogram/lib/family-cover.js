/**
 * 将项目摘要（含 latestBookCover）映射为与 Web 端 FamilyCard 同源的封面渲染模型。
 * 显式剔除卷号（volumeNo），保持家族封面纯净。
 */

const COVER_PALETTES = {
  pine_gold: {
    style: "pine_gold",
    clothBg: "#132220",
    clothBorder: "#0B1615",
    threadColor: "#F3F4F2",
    slipBg: "#F4DA6B",
    slipBorder: "#161412",
    slipText: "#141210",
    sealBg: "#B8332A",
    isThreadBound: true,
  },
  indigo_gold: {
    style: "indigo_gold",
    clothBg: "#0F213A",
    clothBorder: "#091527",
    threadColor: "#F3F4F6",
    slipBg: "#F4DA6B",
    slipBorder: "#161412",
    slipText: "#141210",
    sealBg: "#B8332A",
    isThreadBound: true,
  },
  ochre_ivory: {
    style: "ochre_ivory",
    clothBg: "#C9A735",
    clothBorder: "#A88824",
    threadColor: "#FAF7EE",
    slipBg: "#FAF7EE",
    slipBorder: "#1B1916",
    slipText: "#1A1815",
    sealBg: "#B8332A",
    isThreadBound: true,
  },
  cinnabar_gold: {
    style: "cinnabar_gold",
    clothBg: "#8C221C",
    clothBorder: "#631612",
    threadColor: "#FAF5EB",
    slipBg: "#F4DA6B",
    slipBorder: "#161412",
    slipText: "#141210",
    sealBg: "#B8332A",
    isThreadBound: true,
  },
  modern: {
    style: "modern",
    clothBg: "#FAFAF8",
    clothBorder: "#E4E2DC",
    threadColor: "#1F2933",
    slipBg: "#FAFAF8",
    slipBorder: "#1F2933",
    slipText: "#1F2933",
    sealBg: "#B8332A",
    isThreadBound: false,
  },
};

/**
 * 规范化封面模板键，兼容历史字段值。
 * @param {string | null | undefined} raw
 * @returns {'pine_gold' | 'indigo_gold' | 'ochre_ivory' | 'cinnabar_gold' | 'modern'}
 */
function normalizeCoverStyle(raw) {
  const val = String(raw || "").trim();
  if (val === "cinnabar_gold") return "cinnabar_gold";
  if (val === "indigo_gold") return "indigo_gold";
  if (val === "ochre_ivory") return "ochre_ivory";
  if (val === "modern") return "modern";
  return "pine_gold";
}

/**
 * 构造 4 字方印文本（2×2 朱红方印）。
 * @param {string} hallName
 * @param {string} surname
 * @returns {string[]}
 */
function buildSealChars(hallName, surname) {
  const cleanHall = String(hallName || "").trim();
  let text = "宗谱珍藏";
  if (cleanHall.length === 3) {
    text = `${cleanHall}印`;
  } else if (cleanHall.length === 2) {
    text = `${cleanHall}之印`;
  } else if (cleanHall.length >= 4) {
    text = cleanHall.slice(0, 4);
  } else {
    const cleanSurname = String(surname || "").trim();
    if (cleanSurname.length === 1) {
      text = `${cleanSurname}氏宗谱`;
    } else if (cleanSurname.length === 2) {
      text = `${cleanSurname}宗谱`;
    }
  }
  const chars = Array.from(text).slice(0, 4);
  while (chars.length < 4) chars.push("印");
  return chars;
}

/**
 * 按标题字数自适应字号（单位 rpx），保证题签竖排舒展不裁切。
 * @param {string} title
 * @returns {number}
 */
function resolveTitleFontSizeRpx(title) {
  const len = Array.from(String(title || "")).length;
  if (len <= 4) return 46;
  if (len <= 6) return 42;
  if (len <= 8) return 36;
  if (len <= 10) return 30;
  return 26;
}

/**
 * 从版式配置提取公共封面视觉参数，供家族门户与谱书书架共享。
 * @param {Record<string, any> | null | undefined} rawLayout
 */
function resolveCoverChrome(rawLayout) {
  const layout = rawLayout || {};
  const rawPub = layout.publishingMeta || {};
  const rawTemplates = rawPub.pageTemplates || layout.pageTemplates || {};
  const style = normalizeCoverStyle(
    rawTemplates.cover || layout.coverTemplate || "pine_gold",
  );
  const palette = COVER_PALETTES[style] || COVER_PALETTES.pine_gold;
  return {
    style,
    palette,
    isThreadBound: palette.isThreadBound,
    isThreadBinding: layout.bindingStyle !== "hardcover",
    spineSide: layout.readingDirection === "rtl" ? "right" : "left",
    rawPub,
  };
}

/**
 * @param {Record<string, any> | null | undefined} project
 */
function buildFamilyCoverModel(project) {
  if (!project) {
    const palette = COVER_PALETTES.pine_gold;
    return {
      style: palette.style,
      palette,
      isThreadBound: true,
      isThreadBinding: true,
      spineSide: "left",
      junwang: "",
      hallName: "",
      eyebrow: "",
      title: "我的家族",
      titleFontSizeRpx: 46,
      subtitle: "",
      volumeNo: "",
      sealChars: ["宗", "谱", "珍", "藏"],
    };
  }

  const latest = project.latestBookCover || null;
  const chrome = resolveCoverChrome(latest && latest.layoutConfig);
  const title =
    (latest && String(latest.bookName || "").trim()) ||
    String(project.name || "").trim() ||
    "我的家族";
  const hallName =
    (latest && String(latest.hallName || "").trim()) ||
    String(project.hallName || "").trim();
  const junwang =
    (latest && String(chrome.rawPub.junwang || "").trim()) ||
    String(project.junwang || "").trim();
  const subtitle =
    (latest && String(chrome.rawPub.coverSubtitle || "").trim()) ||
    String(project.ancestor || "").trim();
  const eyebrow =
    junwang && hallName ? `${junwang} · ${hallName}` : junwang || hallName;

  return {
    style: chrome.style,
    palette: chrome.palette,
    isThreadBound: chrome.isThreadBound,
    isThreadBinding: chrome.isThreadBinding,
    spineSide: chrome.spineSide,
    junwang,
    hallName,
    eyebrow,
    title,
    titleFontSizeRpx: resolveTitleFontSizeRpx(title),
    subtitle,
    volumeNo: "",
    sealChars: buildSealChars(hallName, project.surname || ""),
  };
}

/**
 * 将单部谱书与所属家族映射为与家族门户同源的封面渲染模型（ADR-0150）。
 * 保留每部谱书各自的封面样式与卷号（volumeNo）。
 * @param {Record<string, any> | null | undefined} book
 * @param {Record<string, any> | null | undefined} project
 */
function buildBookCoverModel(book, project) {
  if (!book) {
    return buildFamilyCoverModel(project);
  }
  const chrome = resolveCoverChrome(book.layoutConfig);
  const title =
    String(book.bookName || "").trim() ||
    (project && String(project.name || "").trim()) ||
    "家族谱书";
  const hallName =
    String(book.hallName || "").trim() ||
    (project && String(project.hallName || "").trim()) ||
    "";
  const junwang =
    String(chrome.rawPub.junwang || "").trim() ||
    (project && String(project.junwang || "").trim()) ||
    "";
  const volumeNo = String(book.volumeNo || "").trim();
  const coverSubtitle = String(chrome.rawPub.coverSubtitle || "").trim();
  const subtitle = coverSubtitle || volumeNo;
  const eyebrow =
    junwang && hallName ? `${junwang} · ${hallName}` : junwang || hallName;

  return {
    style: chrome.style,
    palette: chrome.palette,
    isThreadBound: chrome.isThreadBound,
    isThreadBinding: chrome.isThreadBinding,
    spineSide: chrome.spineSide,
    junwang,
    hallName,
    eyebrow,
    title,
    titleFontSizeRpx: resolveTitleFontSizeRpx(title),
    subtitle,
    volumeNo: coverSubtitle && volumeNo ? volumeNo : "",
    sealChars: buildSealChars(hallName, (project && project.surname) || ""),
  };
}

module.exports = {
  COVER_PALETTES,
  buildFamilyCoverModel,
  buildBookCoverModel,
  normalizeCoverStyle,
};

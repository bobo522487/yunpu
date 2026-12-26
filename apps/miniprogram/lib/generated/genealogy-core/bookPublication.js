"use strict";
/**
 * 跨端共享谱书出版物（CompiledPage）纯展示视图模型模块。
 * 零外部依赖，同时供 Web（预览渲染、打印校样、阅读器目录）与小程序（经 core:cjs:gen 编译）复用。
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.BOOK_SECTION_LABELS = void 0;
exports.toChineseNumeral = toChineseNumeral;
exports.htmlToParagraphs = htmlToParagraphs;
exports.getBookPageDisplayTitle = getBookPageDisplayTitle;
exports.extractBookToc = extractBookToc;
exports.normalizeCompiledPage = normalizeCompiledPage;
exports.buildFlipSpreads = buildFlipSpreads;
exports.findSpreadIndexForPage = findSpreadIndexForPage;
exports.resolveSpreadVisualSlots = resolveSpreadVisualSlots;
exports.resolveDirectionStep = resolveDirectionStep;
exports.BOOK_SECTION_LABELS = {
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
const HTML_ENTITY_MAP = {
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
function decodeHtmlEntities(text) {
    return String(text || "").replace(/&(?:nbsp|amp|lt|gt|quot|#39|ldquo|rdquo|mdash);/g, (match) => HTML_ENTITY_MAP[match] || match);
}
function parsePositiveGeneration(raw) {
    if (raw == null)
        return null;
    if (typeof raw === "string" && raw.trim() === "")
        return null;
    const num = Number(raw);
    if (!Number.isFinite(num) || num <= 0)
        return null;
    return Math.floor(num);
}
/**
 * 谱书版面中文数字（古籍排版域）：
 * 1 → 一，10 → 十，12 → 十二，20 → 二十，100 → 一百，105 → 一百零五，110 → 一百一十，128 → 一百二十八。
 */
function toChineseNumeral(num) {
    const value = Math.floor(Number(num));
    if (!Number.isFinite(value) || value <= 0)
        return String(num !== null && num !== void 0 ? num : "");
    const digits = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
    const formatUnder100 = (n, omitLeadingOneForTen) => {
        if (n < 10)
            return digits[n];
        const tens = Math.floor(n / 10);
        const ones = n % 10;
        const tensPrefix = tens === 1 && omitLeadingOneForTen ? "十" : `${digits[tens]}十`;
        return `${tensPrefix}${ones > 0 ? digits[ones] : ""}`;
    };
    if (value < 100) {
        return formatUnder100(value, true);
    }
    if (value < 1000) {
        const hundreds = Math.floor(value / 100);
        const rem = value % 100;
        if (rem === 0)
            return `${digits[hundreds]}百`;
        if (rem < 10)
            return `${digits[hundreds]}百零${digits[rem]}`;
        return `${digits[hundreds]}百${formatUnder100(rem, false)}`;
    }
    if (value < 10000) {
        const thousands = Math.floor(value / 1000);
        const rem = value % 1000;
        if (rem === 0)
            return `${digits[thousands]}千`;
        if (rem < 100) {
            return `${digits[thousands]}千零${formatUnder100(rem, false)}`;
        }
        const hundreds = Math.floor(rem / 100);
        const subRem = rem % 100;
        if (subRem === 0)
            return `${digits[thousands]}千${digits[hundreds]}百`;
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
function htmlToParagraphs(html) {
    const raw = String(html || "");
    if (!raw.trim())
        return [];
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
function getBookPageDisplayTitle(page) {
    if (!page)
        return "";
    if (page.title)
        return String(page.title);
    if (page.headerTitle)
        return String(page.headerTitle);
    if (page.eyebrowTitle)
        return String(page.eyebrowTitle);
    const sectionLabel = page.sectionCode
        ? exports.BOOK_SECTION_LABELS[page.sectionCode]
        : undefined;
    return sectionLabel || `第 ${page.pageNo || 1} 页`;
}
/**
 * 从谱书页面序列提取目录条目：
 * 优先复用编译产出的 `toc` 页 `tocEntries`，若无则按页标题自动去重归并。
 */
function extractBookToc(pages) {
    const list = Array.isArray(pages) ? pages : [];
    if (list.length === 0)
        return [];
    const pageNoToIndex = new Map();
    list.forEach((p, idx) => {
        const num = Number(p === null || p === void 0 ? void 0 : p.pageNo);
        if (Number.isFinite(num) && !pageNoToIndex.has(num)) {
            pageNoToIndex.set(num, idx);
        }
    });
    const tocPage = list.find((p) => p &&
        p.type === "toc" &&
        Array.isArray(p.tocEntries) &&
        p.tocEntries.length > 0);
    if (tocPage === null || tocPage === void 0 ? void 0 : tocPage.tocEntries) {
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
    const items = [];
    let lastKey = "";
    list.forEach((p, idx) => {
        var _a;
        const title = getBookPageDisplayTitle(p);
        const dedupKey = `${(_a = p === null || p === void 0 ? void 0 : p.type) !== null && _a !== void 0 ? _a : ""}:${title}`;
        if (dedupKey === lastKey)
            return;
        lastKey = dedupKey;
        items.push({
            key: `auto_${idx}`,
            title,
            sectionLabel: ((p === null || p === void 0 ? void 0 : p.sectionCode) && exports.BOOK_SECTION_LABELS[p.sectionCode]) || "",
            level: (p === null || p === void 0 ? void 0 : p.type) === "cover" || (p === null || p === void 0 ? void 0 : p.type) === "toc" ? 1 : 2,
            pageNo: Number(p === null || p === void 0 ? void 0 : p.pageNo) || idx + 1,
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
function normalizeCompiledPage(rawPage, index = 0) {
    var _a;
    const page = rawPage || {};
    const type = String(page.type || "article");
    const sectionCode = String(page.sectionCode || "body");
    const rawHtml = String(page.contentHtml || page.content || "");
    const base = {
        pageIndex: index,
        pageNo: Number(page.pageNo) || index + 1,
        type,
        sectionCode,
        sectionLabel: exports.BOOK_SECTION_LABELS[sectionCode] || "谱书正文",
        headerTitle: String(page.headerTitle || ""),
        eyebrowTitle: String(page.eyebrowTitle || ""),
        hallName: String(page.hallName || ""),
        title: String(page.title || page.headerTitle || ""),
        author: String(page.author || ""),
        contentHtml: rawHtml,
        pageTemplate: page.pageTemplate === "none" ||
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
        frontMatter: (_a = page.frontMatter) !== null && _a !== void 0 ? _a : undefined,
        paragraphs: [],
        tocEntries: [],
        indexRows: [],
        treePersons: [],
        lineageEntries: [],
    };
    if (type === "article") {
        base.paragraphs = htmlToParagraphs(rawHtml);
    }
    else if (type === "toc") {
        base.tocEntries = Array.isArray(page.tocEntries)
            ? page.tocEntries.map((e, i) => ({
                key: `e_${i}`,
                title: String(e.title || ""),
                pageNo: Number(e.pageNo) || 1,
                level: Number(e.level) || 1,
                sectionLabel: String(e.sectionLabel || ""),
            }))
            : [];
    }
    else if (type === "lineage_index") {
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
    }
    else if (type === "lineage_tree") {
        const treePersons = Array.isArray(page.treePersons) ? page.treePersons : [];
        const parsedGenerations = treePersons.map((tp) => parsePositiveGeneration(tp.generation));
        const validGenerations = parsedGenerations.filter((gen) => gen != null);
        const minGeneration = validGenerations.length > 0 ? Math.min(...validGenerations) : 1;
        base.treePersons = treePersons.map((tp, i) => {
            const generation = parsedGenerations[i];
            return {
                key: tp.id ? `${tp.id}_${i}` : `tp_${i}`,
                generation: generation != null ? String(generation) : "",
                generationLabel: generation != null ? `[${toChineseNumeral(generation)}世]` : "",
                indentLevel: generation != null ? Math.max(0, generation - minGeneration) : 0,
                name: String(tp.name || ""),
                rank: String(tp.rank || ""),
            };
        });
    }
    else if (type === "lineage_table") {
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
/**
 * 将谱书页序列组织为符合物理装订规律的翻书页组：
 * - 单页模式：每页独立成组；
 * - 双页对开：封面单页居中 → 衬页/扉页对开 → 内页两两对开 → 封底单页居中。
 * 与 Web 历史 bookFlipReaderModel.buildFlipSpreads 行为逐字一致（下沉到 core，ADR-0139）。
 */
function buildFlipSpreads(totalPages, spreadMode, pages) {
    var _a, _b, _c, _d;
    if (totalPages <= 0)
        return [];
    const hasPagesHint = Array.isArray(pages) && pages.length > 0;
    const hasExactPages = hasPagesHint && pages.length === totalPages;
    const startsWithCover = hasPagesHint ? ((_a = pages[0]) === null || _a === void 0 ? void 0 : _a.type) === "cover" : true;
    const endsWithBackCover = hasExactPages
        ? ((_b = pages[totalPages - 1]) === null || _b === void 0 ? void 0 : _b.type) === "back_cover"
        : hasPagesHint
            ? ((_c = pages[pages.length - 1]) === null || _c === void 0 ? void 0 : _c.type) === "back_cover"
            : totalPages > 1;
    if (!spreadMode) {
        return Array.from({ length: totalPages }, (_, i) => ({
            indices: [i],
            isCover: i === 0 && startsWithCover,
            isBackCover: i === totalPages - 1 && endsWithBackCover,
        }));
    }
    if (hasPagesHint && !startsWithCover) {
        const spreads = [];
        for (let i = 0; i < totalPages; i += 2) {
            if (i + 1 < totalPages) {
                spreads.push({ indices: [i, i + 1] });
            }
            else {
                spreads.push({ indices: [i, null] });
            }
        }
        return spreads;
    }
    if (totalPages === 1) {
        return [{ indices: [0], isCover: startsWithCover }];
    }
    if (totalPages === 2) {
        return [
            { indices: [0], isCover: startsWithCover },
            { indices: [1], isBackCover: endsWithBackCover },
        ];
    }
    const hasRealInsideCover = hasPagesHint && ((_d = pages[1]) === null || _d === void 0 ? void 0 : _d.type) === "cover_inside";
    const spreads = [{ indices: [0], isCover: true }];
    const innerEnd = endsWithBackCover ? totalPages - 1 : totalPages;
    if (hasRealInsideCover) {
        for (let i = 1; i < innerEnd; i += 2) {
            if (i + 1 < innerEnd) {
                spreads.push({ indices: [i, i + 1] });
            }
            else {
                spreads.push({ indices: [i, null] });
            }
        }
    }
    else {
        spreads.push({ indices: [null, 1] });
        for (let i = 2; i < innerEnd; i += 2) {
            if (i + 1 < innerEnd) {
                spreads.push({ indices: [i, i + 1] });
            }
            else {
                spreads.push({ indices: [i, null] });
            }
        }
    }
    if (endsWithBackCover) {
        spreads.push({ indices: [totalPages - 1], isBackCover: true });
    }
    return spreads;
}
/** 按逻辑页索引定位其所在页组索引；找不到时回退到末组。 */
function findSpreadIndexForPage(spreads, pageIndex) {
    if (spreads.length === 0)
        return 0;
    const clamped = Math.max(0, pageIndex);
    const found = spreads.findIndex((s) => s.indices.includes(clamped));
    return found >= 0 ? found : spreads.length - 1;
}
/** 按开本方向解析对开页的左右槽位。右Open 先读右页，左Open 先读左页。 */
function resolveSpreadVisualSlots(spread, openDirection) {
    if (spread.indices.length <= 1) {
        const only = spread.indices[0];
        return { singleIndex: typeof only === "number" ? only : 0 };
    }
    const [first, second] = spread.indices;
    if (openDirection === "right") {
        return { rightIndex: first, leftIndex: second };
    }
    return { leftIndex: first, rightIndex: second };
}
/** 把点按方向（left/right）映射为页组步进；右开向左翻为下一组。 */
function resolveDirectionStep(side, openDirection) {
    if (openDirection === "right") {
        return side === "left" ? 1 : -1;
    }
    return side === "right" ? 1 : -1;
}

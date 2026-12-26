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
export type CoreFrontMatterStyle = "none" | "pine_gold" | "indigo_gold" | "ochre_ivory" | "cinnabar_gold" | "traditional" | "song_landscape" | "palace_dragon" | "modern";
export type CoreFrontMatterFontFamily = "zhaohua" | "kinghwa" | "qijic" | "song" | "kai" | "fangsong" | "mashanzheng" | "hei";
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
export declare const BOOK_SECTION_LABELS: Readonly<Record<string, string>>;
/**
 * 谱书版面中文数字（古籍排版域）：
 * 1 → 一，10 → 十，12 → 十二，20 → 二十，100 → 一百，105 → 一百零五，110 → 一百一十，128 → 一百二十八。
 */
export declare function toChineseNumeral(num: number): string;
/**
 * 将谱文 HTML 安全转为纯文本段落数组，供小程序等无富文本端渲染。
 */
export declare function htmlToParagraphs(html: string): string[];
export declare function getBookPageDisplayTitle(page: CoreCompiledPageInput | null | undefined): string;
/**
 * 从谱书页面序列提取目录条目：
 * 优先复用编译产出的 `toc` 页 `tocEntries`，若无则按页标题自动去重归并。
 */
export declare function extractBookToc(pages: readonly CoreCompiledPageInput[] | null | undefined): CoreBookTocItem[];
/**
 * 归一化单页 CompiledPage 为平台无关展示视图模型。
 * 统一 6 类页型的世次写法、吊线缩进层级（indentLevel）、父讳括注与页码引用，
 * Web（预览/打印）与小程序只需按自身单位映射展示。
 */
export declare function normalizeCompiledPage(rawPage: CoreCompiledPageInput | null | undefined, index?: number): CoreCompiledPageViewModel;
/** 开本方向：古籍右开（先读右页）或现代左开（先读左页）。 */
export type CoreBookOpenDirection = "left" | "right";
/** 物理对开页组：indices 为逻辑页索引（按阅读顺序）；null 表示素白衬页。 */
export interface CoreFlipSpread {
    indices: Array<number | null>;
    isCover?: boolean;
    isBackCover?: boolean;
}
/** 对开页在屏幕上的左右槽位：单页用 singleIndex，双页用 leftIndex/rightIndex。 */
export interface CoreSpreadVisualSlots {
    singleIndex?: number;
    leftIndex?: number | null;
    rightIndex?: number | null;
}
/** 仅取页型的最小结构，Web CompiledPage 与 core view model 均兼容。 */
export interface CoreBookPageTypeInput {
    type?: string | null;
}
/**
 * 将谱书页序列组织为符合物理装订规律的翻书页组：
 * - 单页模式：每页独立成组；
 * - 双页对开：封面单页居中 → 衬页/扉页对开 → 内页两两对开 → 封底单页居中。
 * 与 Web 历史 bookFlipReaderModel.buildFlipSpreads 行为逐字一致（下沉到 core，ADR-0139）。
 */
export declare function buildFlipSpreads(totalPages: number, spreadMode: boolean, pages?: readonly CoreBookPageTypeInput[] | null): CoreFlipSpread[];
/** 按逻辑页索引定位其所在页组索引；找不到时回退到末组。 */
export declare function findSpreadIndexForPage(spreads: readonly CoreFlipSpread[], pageIndex: number): number;
/** 按开本方向解析对开页的左右槽位。右Open 先读右页，左Open 先读左页。 */
export declare function resolveSpreadVisualSlots(spread: CoreFlipSpread, openDirection: CoreBookOpenDirection): CoreSpreadVisualSlots;
/** 把点按方向（left/right）映射为页组步进；右开向左翻为下一组。 */
export declare function resolveDirectionStep(side: "left" | "right", openDirection: CoreBookOpenDirection): -1 | 1;

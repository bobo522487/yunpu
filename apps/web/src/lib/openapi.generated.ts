/**
 * 由 `contracts/openapi.json` 自动生成的 Web OpenAPI 类型映射（ADR-0120）。
 * 禁止手工编辑；修改服务端契约后请运行 `pnpm contract:export && pnpm clients:gen`。
 * CI 使用 `pnpm clients:check` 校验零漂移。
 */

import type * as Shared from '@yunpu/shared';
export interface OpenApiComponents {
  Uuid: string;
  IsoDateTime: string;
  AcceptInvitePayloadSchema: {
    status: "accepted" | "already_member" | "pending_approval";
    projectId: OpenApiComponents["Uuid"];
    projectName?: string | null;
    role?: "owner" | "admin" | "editor" | "viewer";
    joinRequestId?: OpenApiComponents["Uuid"] | null;
  };
  AcceptInviteSchema: {
    token: string;
  };
  AccountProfileSchema: {
    sex?: "male" | "female" | "unknown" | null;
    birthDate?: string | null;
    birthPlace?: string | null;
    alias?: string | null;
    education?: string | null;
    occupation?: string | null;
    phone?: string | null;
    email?: string | null;
    currentResidence?: string | null;
    biography?: string | null;
  };
  AccountProfileUpdateSchema: {
    sex: "male" | "female" | "unknown";
    birthDate: string;
    birthPlace?: string | null;
    alias?: string | null;
    education?: string | null;
    occupation?: string | null;
    phone?: string | null;
    email?: string | null;
    currentResidence?: string | null;
    biography?: string | null;
  };
  AccountSchema: {
    id: OpenApiComponents["Uuid"];
    email: string;
    name: string;
    phoneNumber?: string | null;
    wechatBound?: boolean;
    hasPassword?: boolean;
    profile?: OpenApiComponents["AccountProfileSchema"] | null;
    profilePrivacy?: "public" | "partial" | "private";
  };
  AdminBindMemberPersonSchema: {
    personId: OpenApiComponents["Uuid"];
  };
  ApproveCensusSubmissionInputSchema: {
    attachParentPersonId?: OpenApiComponents["Uuid"] | null;
    attachRelationKind?: "biological_parent" | "adoptive_parent" | "ritual_heir";
    decisions: Array<OpenApiComponents["CensusMemberReviewDecisionSchema"]>;
  };
  ApproveCensusSubmissionResultSchema: {
    submissionId: OpenApiComponents["Uuid"];
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    resolvedPersonMap: Record<string, OpenApiComponents["Uuid"]>;
    createdCount: number;
    mergedCount: number;
    skippedCount: number;
    reviewedAt: string;
  };
  ApproveJoinRequestSchema: {
    mode?: "approve_only" | "bind_existing" | "create_person";
    personId?: OpenApiComponents["Uuid"];
    lineageId?: OpenApiComponents["Uuid"];
    relativePersonId?: OpenApiComponents["Uuid"];
    relativeRole?: "father" | "mother" | "spouse";
  };
  ArticleCitationSchema: {
    id: string;
    label: string;
    sourceType: "old_genealogy" | "stele" | "gazetteer" | "oral" | "archive";
    detail?: string;
    mediaAssetId?: string;
  };
  ArticleContentJsonSchema: {
    type: string;
  } & Record<string, unknown>;
  ArticleIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    articleId: OpenApiComponents["Uuid"];
  };
  ArticleLayoutOverrideSchema: {
    startOnOddPage?: boolean;
    endWithEvenPage?: boolean;
    fontSizeDeltaPt?: number;
    lineHeightDelta?: number;
    direction?: "vertical" | "horizontal";
    backgroundColor?: string;
    backgroundImage?: string;
  };
  ArticleMediaLibraryPayloadSchema: {
    folders: Array<OpenApiComponents["FolderSchema"]>;
    assets: Array<OpenApiComponents["MediaAssetSchema"]>;
  };
  ArticleRevisionIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    articleId: OpenApiComponents["Uuid"];
    revisionId: OpenApiComponents["Uuid"];
  };
  ArticleRevisionSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    articleId: OpenApiComponents["Uuid"];
    version: number;
    kind: "manual" | "auto";
    title: string;
    status: "draft" | "review" | "approved";
    contentJson: OpenApiComponents["ArticleContentJsonSchema"];
    wordCount: number;
    summary: string;
    authorName: string;
    createdBy: OpenApiComponents["Uuid"] | null;
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  ArticleSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    folderId: OpenApiComponents["Uuid"] | null;
    seq: number;
    title: string;
    subtitle: string;
    author: string;
    docType: "preface" | "rules" | "origin" | "motto" | "biography" | "inscription" | "custom";
    status: "draft" | "review" | "approved";
    privacy: "public" | "clan" | "editors";
    contentJson: OpenApiComponents["ArticleContentJsonSchema"];
    linkedPersonIds: Array<string>;
    linkedChartIds: Array<string>;
    citations: Array<OpenApiComponents["ArticleCitationSchema"]>;
    wordCount: number;
    version: number;
    updatedBy: OpenApiComponents["Uuid"] | null;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  ArticlesDirectoryPayloadSchema: {
    folders: Array<OpenApiComponents["FolderSchema"]>;
    articles: Array<OpenApiComponents["ArticleSchema"]>;
  };
  AuthDataSchema: {
    user: OpenApiComponents["AccountSchema"];
    invite?: OpenApiComponents["AuthInviteOutcomeSchema"];
  };
  AuthInviteOutcomeSchema: {
    accepted: boolean;
    reason?: "email_mismatch" | "expired" | "revoked" | "already_used" | "pending_approval";
  };
  BindAccountPhoneSchema: {
    phone: OpenApiComponents["normalizedCnPhone"];
    code: string;
  };
  BindAccountWechatSchema: {
    ticket: string;
  };
  BookBiographyItemConfigSchema: {
    key: "rank" | "zi" | "hao" | "generation_word" | "title" | "common_name" | "other_names" | "birth_date" | "birth_place" | "education" | "career" | "residence" | "death_date" | "age" | "posthumous" | "burial_place" | "cremation" | "reburial" | "spouses" | "children" | "other_facts";
    enabled: boolean;
    prefix?: string;
    suffix?: string;
    separator?: "auto" | "space" | "newline" | "none";
    newline?: boolean;
    space?: boolean;
    bold?: boolean;
    format?: OpenApiComponents["BookBiographyItemFormatSchema"];
  };
  BookBiographyItemFormatSchema: {
    dateStyle?: "three_era" | "gregorian" | "lunar";
    includeTime?: boolean;
    missingPolicy?: "mark" | "omit";
    ageConvention?: "virtual" | "actual";
    placeGranularity?: "full" | "detail_only" | "region_only";
    childrenPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
  };
  BookBiographyTemplateSchema: {
    splitByGender?: boolean;
    overrideManualBiography?: boolean;
    customized?: boolean;
    member?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
    spouse?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
    maleMember?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
    femaleMember?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
    maleSpouse?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
    femaleSpouse?: Array<OpenApiComponents["BookBiographyItemConfigSchema"]>;
  };
  BookCoverPatternSchema: "none" | "pattern_1" | "pattern_2" | "pattern_3" | "pattern_4";
  BookCoverTitleSlipStyleSchema: "white" | "gold";
  BookCustomPageMarginsSchema: {
    topMm: number;
    bottomMm: number;
    leftMm: number;
    rightMm: number;
  };
  BookEditionIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
    editionId: OpenApiComponents["Uuid"];
  };
  BookEditionSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
    editionSeq?: number;
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    pageCount: number;
    memberCount: number;
    wordCount: number;
    printStatus: "none" | "finalized";
    publishedAt: OpenApiComponents["IsoDateTime"] | null;
    contentHash?: string | null;
    hasPdf?: boolean;
    hasPrintPdf?: boolean;
    layoutSnapshot: OpenApiComponents["BookLayoutConfigSchema"];
    createdAt: OpenApiComponents["IsoDateTime"];
    pages: Array<OpenApiComponents["CompiledPageSchema"]>;
  };
  BookEditionSummarySchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
    editionSeq?: number;
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    pageCount: number;
    memberCount: number;
    wordCount: number;
    printStatus: "none" | "finalized";
    publishedAt: OpenApiComponents["IsoDateTime"] | null;
    contentHash?: string | null;
    hasPdf?: boolean;
    hasPrintPdf?: boolean;
    layoutSnapshot: OpenApiComponents["BookLayoutConfigSchema"];
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  BookFontStyleSchema: "normal" | "italic";
  BookFontWeightSchema: "normal" | "bold";
  BookFrontMatterStyleSchema: "none" | "pine_gold" | "indigo_gold" | "ochre_ivory" | "cinnabar_gold" | "traditional" | "song_landscape" | "palace_dragon" | "modern";
  BookIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
  };
  BookImageFitModeSchema: "cover" | "contain" | "fill";
  BookLayoutConfigSchema: {
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    borderStyle: "double" | "single" | "ornate" | "none";
    fontFamily: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    density: "loose" | "standard" | "compact";
    fishtailStyle: "black" | "white" | "double" | "none";
    showHallName: boolean;
    showHeaderName: boolean;
    pageNumberStyle: "chinese" | "arabic";
    startPageNo?: number;
    showCoverJunwang?: boolean;
    showCoverHallName?: boolean;
    showCoverVolume?: boolean;
    showCoverEditor?: boolean;
    showCoverBookName?: boolean;
    showCoverVolumeNo?: boolean;
    showCoverVolumeTitle?: boolean;
    showCoverEditionRound?: boolean;
    showCoverCompilationDate?: boolean;
    showTitlePageBookName?: boolean;
    showTitlePageVolumeTitle?: boolean;
    showTitlePageVolumeNo?: boolean;
    showTitlePageJunwang?: boolean;
    showTitlePageHallName?: boolean;
    showBackCoverJunwang?: boolean;
    showBackCoverHallName?: boolean;
    showBackCoverSeal?: boolean;
    showBackCoverCustodyNote?: boolean;
    coverPattern?: OpenApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: OpenApiComponents["BookCoverTitleSlipStyleSchema"];
    publishingMeta?: OpenApiComponents["BookPublishingMetaSchema"];
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: OpenApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: OpenApiComponents["BookTocTypographySchema"];
    articleDirection?: "vertical" | "horizontal";
    headerStyle?: "style_1" | "style_2" | "classical_3" | "style_3" | "tongzi" | "tongzi_center" | "none";
    showDiaoxian?: boolean;
    showShixi?: boolean;
    showIndexTable?: boolean;
    indexTableStyle?: "vertical" | "horizontal";
    indexTableColumns?: 3 | 4 | 5 | 6;
    scriptConversion?: "none" | "simplified" | "traditional";
    generationTitleBorderStyle?: "style_1" | "style_2" | "style_3" | "style_4" | "style_5" | "style_6" | "style_7" | "style_8" | "none";
    lineageTreeStyle?: "vertical" | "horizontal";
    lineageTreeVariant?: "euler" | "style_1" | "style_2" | "style_3";
    lineageLineColor?: "black" | "red";
    lineagePersonPageRef?: "below_arabic" | "beside_chinese" | "none";
    lineageTreeGenerations?: number;
    showTreeSpouse?: boolean;
    chartMemberScope?: "all_members" | "male_only_in_chart";
    registerStyle?: "euler_grid" | "flow" | "modern_table";
    registerDirection?: "vertical" | "horizontal";
    eulerChartMode?: "split" | "inline_brief";
    showBiography?: boolean;
    biographyFields?: Array<"aliases" | "rank" | "birth_date" | "birth_place" | "spouses" | "children" | "life_facts" | "death_date" | "age" | "burial_place">;
    biographyPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    childrenPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    photoDisplayMode?: "none" | "inline_euler" | "standalone";
    emptyBiographyPolicy?: "all" | "male_only" | "female_only" | "none" | "self_none";
    lineageEntryOrder?: "by_branch" | "by_generation";
    childrenOrderPolicy?: "sons_first" | "birth_mixed";
    birthDateFormat?: "born_in" | "date_born" | "born_date";
    deathDateFormat?: "died_in" | "date_died" | "zu_date";
    biographyTemplate?: OpenApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: OpenApiComponents["BookPageMarginsSchema"];
    customPageMargins?: OpenApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: OpenApiComponents["BookProseTypographySchema"];
  };
  BookLayoutOverrideSchema: {
    bindingStyle?: "thread" | "hardcover";
    lineageStyle?: "euler" | "su" | "modern_double";
    paperSize?: "thread_185x290" | "d16_210x285" | "k16_185x260";
    borderStyle?: "double" | "single" | "ornate" | "none";
    fontFamily?: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    density?: "loose" | "standard" | "compact";
    fishtailStyle?: "black" | "white" | "double" | "none";
    showHallName?: boolean;
    showHeaderName?: boolean;
    pageNumberStyle?: "chinese" | "arabic";
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: OpenApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: OpenApiComponents["BookTocTypographySchema"];
    articleDirection?: "vertical" | "horizontal";
    headerStyle?: "style_1" | "style_2" | "classical_3" | "style_3" | "tongzi" | "tongzi_center" | "none";
    showDiaoxian?: boolean;
    showShixi?: boolean;
    showIndexTable?: boolean;
    indexTableStyle?: "vertical" | "horizontal";
    indexTableColumns?: 3 | 4 | 5 | 6;
    scriptConversion?: "none" | "simplified" | "traditional";
    generationTitleBorderStyle?: "style_1" | "style_2" | "style_3" | "style_4" | "style_5" | "style_6" | "style_7" | "style_8" | "none";
    lineageTreeStyle?: "vertical" | "horizontal";
    lineageTreeVariant?: "euler" | "style_1" | "style_2" | "style_3";
    lineageLineColor?: "black" | "red";
    lineagePersonPageRef?: "below_arabic" | "beside_chinese" | "none";
    lineageTreeGenerations?: number;
    showTreeSpouse?: boolean;
    chartMemberScope?: "all_members" | "male_only_in_chart";
    registerStyle?: "euler_grid" | "flow" | "modern_table";
    registerDirection?: "vertical" | "horizontal";
    eulerChartMode?: "split" | "inline_brief";
    showBiography?: boolean;
    biographyFields?: Array<"aliases" | "rank" | "birth_date" | "birth_place" | "spouses" | "children" | "life_facts" | "death_date" | "age" | "burial_place">;
    biographyPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    childrenPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    photoDisplayMode?: "none" | "inline_euler" | "standalone";
    emptyBiographyPolicy?: "all" | "male_only" | "female_only" | "none" | "self_none";
    lineageEntryOrder?: "by_branch" | "by_generation";
    childrenOrderPolicy?: "sons_first" | "birth_mixed";
    birthDateFormat?: "born_in" | "date_born" | "born_date";
    deathDateFormat?: "died_in" | "date_died" | "zu_date";
    biographyTemplate?: OpenApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: OpenApiComponents["BookPageMarginsSchema"];
    customPageMargins?: OpenApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: OpenApiComponents["BookProseTypographySchema"];
  };
  BookPageMarginsSchema: {
    topMm: number;
    bottomMm: number;
    spineMm: number;
    foreEdgeMm: number;
  };
  BookPageTemplatesSchema: {
    cover?: OpenApiComponents["BookFrontMatterStyleSchema"];
    title?: OpenApiComponents["BookFrontMatterStyleSchema"];
    cover_inside?: "none" | "cover_inside";
    back_cover_inside?: "none" | "back_cover_inside";
  };
  BookPdfExportProfileSchema: "print" | "digital";
  BookPresetProfileSchema: {
    bindingStyle?: "thread" | "hardcover";
    paperSize?: "thread_185x290" | "d16_210x285" | "k16_185x260";
    borderStyle?: "double" | "single" | "ornate" | "none";
    generationTitleBorderStyle?: "style_1" | "style_2" | "style_3" | "style_4" | "style_5" | "style_6" | "style_7" | "style_8" | "none";
    headerStyle?: "style_1" | "style_2" | "classical_3" | "style_3" | "tongzi" | "tongzi_center" | "none";
    pageNumberStyle?: "chinese" | "arabic";
    lineageTreeStyle?: "vertical" | "horizontal";
    lineageTreeVariant?: "euler" | "style_1" | "style_2" | "style_3";
    lineageLineColor?: "black" | "red";
    lineagePersonPageRef?: "below_arabic" | "beside_chinese" | "none";
    lineageTreeGenerations?: number;
    registerStyle?: "euler_grid" | "flow" | "modern_table";
    eulerChartMode?: "split" | "inline_brief";
    photoDisplayMode?: "none" | "inline_euler" | "standalone";
  };
  BookPresetProfilesMapSchema: {
    modern_horizontal?: OpenApiComponents["BookPresetProfileSchema"];
    euler_vertical?: OpenApiComponents["BookPresetProfileSchema"];
    euler_horizontal?: OpenApiComponents["BookPresetProfileSchema"];
    su_vertical?: OpenApiComponents["BookPresetProfileSchema"];
    su_horizontal?: OpenApiComponents["BookPresetProfileSchema"];
  };
  BookPrintFallbackGlyphSchema: {
    char: string;
    codePoint: string;
    requestedFont: string;
    fallbackFont: string;
    count: number;
  };
  BookPrintJobIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
    editionId: OpenApiComponents["Uuid"];
    jobId: OpenApiComponents["Uuid"];
  };
  BookPrintJobSchema: {
    jobId: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    bookId: OpenApiComponents["Uuid"];
    editionId: OpenApiComponents["Uuid"];
    profile?: OpenApiComponents["BookPdfExportProfileSchema"];
    status: OpenApiComponents["BookPrintJobStatusSchema"];
    includeCropMarks: boolean;
    pageCount: number | null;
    errorMessage: string | null;
    fallbackGlyphs?: Array<OpenApiComponents["BookPrintFallbackGlyphSchema"]>;
    missingImages?: Array<OpenApiComponents["BookPrintMissingImageSchema"]>;
    createdAt: OpenApiComponents["IsoDateTime"];
    startedAt: OpenApiComponents["IsoDateTime"] | null;
    completedAt: OpenApiComponents["IsoDateTime"] | null;
  };
  BookPrintJobStatusSchema: "queued" | "running" | "completed" | "failed";
  BookPrintMissingImageSchema: {
    imageRef: string;
    pageIndex: number;
    reason: string;
  };
  BookProseTextStyleSchema: {
    fontFamily: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    fontSizePt: number;
  };
  BookProseTypographySchema: {
    body?: OpenApiComponents["BookProseTextStyleSchema"];
    h1?: OpenApiComponents["BookProseTextStyleSchema"];
    h2?: OpenApiComponents["BookProseTextStyleSchema"];
    h3?: OpenApiComponents["BookProseTextStyleSchema"];
    lineHeight?: number;
  };
  BookPublishingMetaSchema: {
    showCoverPage?: boolean;
    showTitlePage?: boolean;
    junwang?: string;
    coverSubtitle?: string;
    ancestorLine?: string;
    editionNo?: number;
    subtitleOverride?: string;
    editionRound?: string;
    summary?: string;
    responsibleEditor?: string;
    editorialBoard?: string;
    publisher?: string;
    archiveCode?: string;
    receiptNoMode?: "hidden" | "blank" | "manual";
    coverPattern?: OpenApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: OpenApiComponents["BookCoverTitleSlipStyleSchema"];
    volumeTitle?: string;
    customPageBgModes?: OpenApiComponents["FrontMatterBgModesSchema"];
    customPageImages?: OpenApiComponents["FrontMatterBgImagesSchema"];
    customPageBackgroundColors?: OpenApiComponents["FrontMatterBgColorsSchema"];
    customPageDirections?: OpenApiComponents["FrontMatterPageDirectionsSchema"];
    customPageWidgets?: OpenApiComponents["FrontMatterPageWidgetsSchema"];
    coverInsideText?: string;
    backCoverInsideText?: string;
    bookFormat?: string;
    printSheets?: string;
    printRun?: string;
    issueDate?: string;
    hiddenFields?: Array<string>;
    pageTemplates?: OpenApiComponents["BookPageTemplatesSchema"];
    fieldStyles?: Record<string, OpenApiComponents["FrontMatterFieldTypographySchema"]>;
    showCoverJunwang?: boolean;
    showCoverHallName?: boolean;
    showCoverVolume?: boolean;
    showCoverEditor?: boolean;
    showCoverBookName?: boolean;
    showCoverVolumeNo?: boolean;
    showCoverVolumeTitle?: boolean;
    showCoverEditionRound?: boolean;
    showCoverCompilationDate?: boolean;
    showTitlePageBookName?: boolean;
    showTitlePageVolumeTitle?: boolean;
    showTitlePageVolumeNo?: boolean;
    showTitlePageJunwang?: boolean;
    showTitlePageHallName?: boolean;
    coverYear?: string;
    showBackCoverJunwang?: boolean;
    showBackCoverHallName?: boolean;
    showBackCoverSeal?: boolean;
    showBackCoverCustodyNote?: boolean;
    showCopyrightQr?: boolean;
    copyrightQrImageUrl?: string;
    layoutOverride?: OpenApiComponents["BookLayoutOverrideSchema"];
  };
  BookQrCodeResponseSchema: {
    code: string;
    qrUrl: string;
    qrImageDataUrl?: string;
    mode: "miniprogram" | "dev" | "fallback";
    fallbackReason?: string | null;
  };
  BookSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    folderId: OpenApiComponents["Uuid"] | null;
    bookName: string;
    headerName: string;
    hallName: string;
    volumeNo: string;
    editor: string;
    compilationDate: string;
    sections: OpenApiComponents["BookSectionsSchema"];
    publishingMeta?: OpenApiComponents["BookPublishingMetaSchema"];
    startPageNo?: number;
    layoutConfig: OpenApiComponents["BookLayoutConfigSchema"];
    seq: number;
    version: number;
    latestPublishedEditionId?: OpenApiComponents["Uuid"] | null;
    latestPublishedHasPdf?: boolean;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  BookSectionsSchema: {
    preface: OpenApiComponents["CatalogSectionStateSchema"];
    body: OpenApiComponents["CatalogSectionStateSchema"];
    lineage: OpenApiComponents["CatalogSectionStateSchema"];
    appendix: OpenApiComponents["CatalogSectionStateSchema"];
    volumes?: Array<OpenApiComponents["CatalogVolumeSchema"]>;
    enabledFixedPages?: Array<OpenApiComponents["FixedBookPageKeySchema"]>;
    fixedLabels?: Record<string, string>;
    fixedInToc?: Record<string, boolean>;
    disabledFixedSubPages?: Array<OpenApiComponents["FixedBookSubPageKeySchema"]>;
    topLevelOrder?: Array<string>;
    freeformCatalog?: boolean;
  };
  BookTextAlignSchema: "left" | "center" | "right";
  BookTocLevelConfigSchema: {
    visible?: boolean;
    indentMm?: number;
  };
  BookTocLevelsConfigSchema: {
    level1?: OpenApiComponents["BookTocLevelConfigSchema"];
    level2?: OpenApiComponents["BookTocLevelConfigSchema"];
    level3?: OpenApiComponents["BookTocLevelConfigSchema"];
  };
  BookTocTypographySchema: {
    title?: OpenApiComponents["BookProseTextStyleSchema"];
    chapter?: OpenApiComponents["BookProseTextStyleSchema"];
    entry?: OpenApiComponents["BookProseTextStyleSchema"];
  };
  BookWidgetInstanceSchema: {
    id: string;
    type: "text" | "image" | "heading_plaque" | "rich_text" | "family_stats" | "timeline" | "qr_card" | "seal_divider" | "lineage_excerpt" | "person_roster" | "generation_poem";
    hidden?: boolean;
    span?: 1 | 2;
    title?: string;
    subtitle?: string;
    body?: string;
    align?: "left" | "center" | "right";
    variant?: string;
    metrics?: Array<"members" | "generations" | "charts" | "articles">;
    items?: Array<OpenApiComponents["BookWidgetTimelineItemSchema"]>;
    sealText?: string;
    caption?: string;
    chartId?: string;
    startMemberId?: string;
    maxGenerations?: number;
    personIds?: Array<string>;
    generationStart?: number;
    generationEnd?: number;
    columns?: 2 | 3;
    charsPerLine?: 4 | 5 | 7 | 8;
    showLifespan?: boolean;
    showSpouse?: boolean;
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    backgroundColor?: string;
    backgroundImage?: string;
    writingMode?: "horizontal" | "vertical";
    opacity?: number;
    color?: string;
    fontFamily?: "zhaohua" | "kinghwa" | "song" | "hei" | "qijic" | "kai" | "mashanzheng" | "fangsong";
    fontSize?: number;
    textAlign?: OpenApiComponents["BookTextAlignSchema"];
    fontWeight?: OpenApiComponents["BookFontWeightSchema"];
    fontStyle?: OpenApiComponents["BookFontStyleSchema"];
    letterSpacing?: number;
    imageUrl?: string;
    imageFit?: OpenApiComponents["BookImageFitModeSchema"];
  };
  BookWidgetTimelineItemSchema: {
    id: string;
    year: string;
    title: string;
    description?: string;
  };
  BoundPersonSummarySchema: {
    personId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    lineageName?: string | null;
    displayName: string;
    verificationMethod?: "direct" | "sms_phone";
  };
  CalendarDatePointSchema: {
    calendar: "gregorian";
    precision: OpenApiComponents["DatePrecisionSchema"];
    date: OpenApiComponents["GregorianIsoDateSchema"];
  } | {
    calendar: "lunar";
    precision: OpenApiComponents["DatePrecisionSchema"];
    date?: OpenApiComponents["GregorianIsoDateSchema"] | null;
    lunar: OpenApiComponents["LunarPartsSchema"];
  };
  CalendarTypeSchema: "gregorian" | "lunar";
  CatalogArticleNodeSchema: {
    id: string;
    nodeType: "article";
    sourceArticleId: string;
    sourceTitle: string;
    displayTitle: string;
    templateId?: string;
    inToc?: boolean;
    pageBreakBefore?: boolean;
    layoutOverride?: OpenApiComponents["ArticleLayoutOverrideSchema"];
  };
  CatalogCanvasPageNodeSchema: {
    id: string;
    nodeType: "canvas_page";
    displayTitle: string;
    inToc?: boolean;
    pageBreakBefore?: boolean;
    gridLayout?: "single" | "two_col" | "hero_two_col";
    preset?: string;
    direction?: "vertical" | "horizontal";
    backgroundColor?: string;
    backgroundImage?: string;
    widgets: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
  };
  CatalogChapterNodeSchema: {
    id: string;
    nodeType: "chapter";
    title: string;
    collapsed?: boolean;
    inToc?: boolean;
    pageBreakBefore?: boolean;
    children: Array<OpenApiComponents["CatalogLeafNodeSchema"]>;
  };
  CatalogLeafNodeSchema: OpenApiComponents["CatalogArticleNodeSchema"] | OpenApiComponents["CatalogLineageNodeSchema"] | OpenApiComponents["CatalogSystemNodeSchema"] | OpenApiComponents["CatalogCanvasPageNodeSchema"];
  CatalogLineageNodeSchema: {
    id: string;
    nodeType: "lineage";
    inToc?: boolean;
    totalTitle: string;
    eyebrowTitle: string;
    chartId: string;
    chartName: string;
    startMemberId: string;
    startMemberName: string;
    descendantScope: "all" | "member" | "member_inclusive" | "generations";
    endMemberId?: string;
    endMemberName?: string;
    maxGenerations?: number;
    indexConfig: OpenApiComponents["LineageSubTableConfigSchema"];
    diaoxianConfig: OpenApiComponents["LineageSubTableConfigSchema"];
    shixiConfig: OpenApiComponents["LineageSubTableConfigSchema"];
  };
  CatalogNodeSchema: OpenApiComponents["CatalogChapterNodeSchema"] | OpenApiComponents["CatalogArticleNodeSchema"] | OpenApiComponents["CatalogLineageNodeSchema"] | OpenApiComponents["CatalogSystemNodeSchema"] | OpenApiComponents["CatalogCanvasPageNodeSchema"];
  CatalogSectionStateSchema: {
    code: "preface" | "body" | "lineage" | "appendix";
    label: string;
    hint: string;
    collapsed: boolean;
    items: Array<OpenApiComponents["CatalogNodeSchema"]>;
  };
  CatalogSystemNodeSchema: {
    id: string;
    nodeType: "system";
    kind: "zibei" | "title_page";
    displayTitle: string;
    inToc?: boolean;
    pageBreakBefore?: boolean;
  };
  CatalogVolumeSchema: {
    id: string;
    title: string;
    collapsed: boolean;
    inToc?: boolean;
    items: Array<OpenApiComponents["CatalogNodeSchema"]>;
  };
  CensusAnchorRelationSchema: "child" | "grandchild" | "sibling" | "parent" | "self" | "other";
  CensusDuplicateCandidateSchema: {
    id: OpenApiComponents["Uuid"];
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generationWord: string | null;
    courtesyName: string | null;
    artName: string | null;
    isLiving: boolean;
    birthYear: number | null;
    deathYear: number | null;
    education: string | null;
    occupation: string | null;
    currentResidence: string | null;
    biography: string | null;
    phoneMasked: string | null;
    idCardMasked: string | null;
    avatarAssetId: OpenApiComponents["Uuid"] | null;
    matchScore: number;
    matchReasons: Array<string>;
  };
  CensusExistingPersonSnapshotSchema: {
    id: OpenApiComponents["Uuid"];
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generationWord: string | null;
    courtesyName: string | null;
    artName: string | null;
    isLiving: boolean;
    birthYear: number | null;
    deathYear: number | null;
    education: string | null;
    occupation: string | null;
    currentResidence: string | null;
    biography: string | null;
    phoneMasked: string | null;
    idCardMasked: string | null;
    avatarAssetId: OpenApiComponents["Uuid"] | null;
  };
  CensusHouseholdPayloadSchema: {
    relationToAnchor?: OpenApiComponents["CensusAnchorRelationSchema"];
    relationNote?: string | null;
    mainPerson: OpenApiComponents["CensusMemberPayloadSchema"];
    spouse?: OpenApiComponents["CensusMemberPayloadSchema"] | null;
    children?: Array<OpenApiComponents["CensusMemberPayloadSchema"]>;
  };
  CensusLineagePersonOptionSchema: {
    id: OpenApiComponents["Uuid"];
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generationWord: string | null;
    birthYear: number | null;
  };
  CensusMemberPayloadSchema: {
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generationWord?: string | null;
    courtesyName?: string | null;
    artName?: string | null;
    isLiving?: boolean;
    birthDate?: string | null;
    deathDate?: string | null;
    education?: string | null;
    occupation?: string | null;
    currentResidence?: string | null;
    biography?: string | null;
    phone?: string | null;
    idCard?: string | null;
    avatarMediaId?: OpenApiComponents["Uuid"] | null;
  };
  CensusMemberReviewDecisionSchema: {
    memberKey: string;
    action: "create" | "merge" | "skip";
    targetPersonId?: OpenApiComponents["Uuid"] | null;
    overrideFields?: Array<OpenApiComponents["CensusMergeableFieldSchema"]>;
  };
  CensusMergeableFieldSchema: "displayName" | "sex" | "generationWord" | "courtesyName" | "artName" | "isLiving" | "birthDate" | "deathDate" | "education" | "occupation" | "currentResidence" | "biography" | "phone" | "idCard" | "avatarMediaId";
  CensusPendingCountSchema: {
    pendingCount: number;
  };
  CensusReviewMemberSchema: {
    memberKey: string;
    role: "main" | "spouse" | "child";
    roleLabel: string;
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generationWord: string | null;
    courtesyName: string | null;
    artName: string | null;
    isLiving: boolean;
    birthDate: string | null;
    deathDate: string | null;
    education: string | null;
    occupation: string | null;
    currentResidence: string | null;
    biography: string | null;
    phone: string | null;
    phoneMasked: string | null;
    idCard: string | null;
    idCardMasked: string | null;
    avatarMediaId: OpenApiComponents["Uuid"] | null;
    avatarPreviewUrl?: string | null;
    duplicateCandidates: Array<OpenApiComponents["CensusDuplicateCandidateSchema"]>;
  };
  CensusSubmissionDetailSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    lineageName: string;
    taskId: OpenApiComponents["Uuid"];
    taskTitle: string;
    anchorPersonId: OpenApiComponents["Uuid"] | null;
    anchorPersonName: string | null;
    relationToAnchor: OpenApiComponents["CensusAnchorRelationSchema"];
    relationNote: string | null;
    submitterPhone: string | null;
    submitterPhoneMasked: string | null;
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    rejectReason: string | null;
    reviewedBy: OpenApiComponents["Uuid"] | null;
    reviewedAt: string | null;
    resolvedPersonMap: Record<string, OpenApiComponents["Uuid"]>;
    members: Array<OpenApiComponents["CensusReviewMemberSchema"]>;
    parentOptions: Array<OpenApiComponents["CensusLineagePersonOptionSchema"]>;
    defaultAttachParentPersonId: OpenApiComponents["Uuid"] | null;
    createdAt: string;
    updatedAt: string;
  };
  CensusSubmissionIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    submissionId: OpenApiComponents["Uuid"];
  };
  CensusSubmissionStatusSchema: "pending" | "approved" | "rejected" | "withdrawn";
  CensusSubmissionSummarySchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    lineageName: string;
    taskId: OpenApiComponents["Uuid"];
    taskTitle: string;
    anchorPersonId: OpenApiComponents["Uuid"] | null;
    anchorPersonName: string | null;
    mainPersonName: string;
    mainPersonSex: "male" | "female" | "unknown" | "other";
    hasSpouse: boolean;
    childrenCount: number;
    memberCount: number;
    relationToAnchor: OpenApiComponents["CensusAnchorRelationSchema"];
    relationNote: string | null;
    submitterPhoneMasked: string | null;
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    rejectReason: string | null;
    reviewedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  CensusTaskFieldConfigSchema: {
    collectIdCard?: boolean;
  };
  CensusTaskIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    taskId: OpenApiComponents["Uuid"];
  };
  CensusTaskQrSchema: {
    code: string;
    qrUrl: string;
    qrImageDataUrl?: string;
    mode: "h5" | "miniprogram" | "dev" | "fallback";
    fallbackReason?: string | null;
  };
  CensusTaskSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    lineageName: string;
    anchorPersonId: OpenApiComponents["Uuid"] | null;
    anchorPersonName: string | null;
    code: string;
    title: string;
    status: OpenApiComponents["CensusTaskStatusSchema"];
    expiresAt: string | null;
    hasPasscode: boolean;
    fieldConfig: OpenApiComponents["CensusTaskFieldConfigSchema"];
    pendingCount: number;
    approvedCount: number;
    createdBy: OpenApiComponents["Uuid"];
    createdAt: string;
    updatedAt: string;
  };
  CensusTaskStatusSchema: "active" | "paused" | "closed";
  ChangePasswordSchema: {
    currentPassword?: string;
    newPassword: string;
  };
  CommitExcelLineageSchema: {
    fileName: string;
    contentBase64: string;
    lineageName?: string;
    folderId?: OpenApiComponents["Uuid"] | null;
    mode?: "create" | "merge";
    targetLineageId?: OpenApiComponents["Uuid"];
  };
  CompiledPageSchema: {
    pageNo: number;
    sourceNodeId?: string;
    type: "cover" | "cover_inside" | "title_page" | "copyright" | "back_cover_inside" | "back_cover" | "blank_spacer" | "toc" | "article" | "lineage_index" | "lineage_tree" | "lineage_table" | "canvas_page";
    sectionCode: "preface" | "body" | "lineage" | "appendix" | "cover" | "cover_inside" | "title_page" | "copyright" | "back_cover_inside" | "back_cover" | "blank_spacer" | "toc";
    headerTitle: string;
    eyebrowTitle: string;
    hallName: string;
    writingDirection?: "vertical" | "horizontal";
  } & Record<string, unknown>;
  ConfirmPersonBindingSmsSchema: {
    personId: OpenApiComponents["Uuid"];
    phone: string;
    code: string;
  };
  CreateArticleRevisionSchema: {
    summary?: string;
    authorName?: string;
  };
  CreateArticleSchema: {
    folderId?: OpenApiComponents["Uuid"] | null;
    seq?: number;
    title: string;
    subtitle?: string;
    author?: string;
    docType?: "preface" | "rules" | "origin" | "motto" | "biography" | "inscription" | "custom";
    status?: "draft" | "review" | "approved";
    privacy?: "public" | "clan" | "editors";
    contentJson?: OpenApiComponents["ArticleContentJsonSchema"];
    citations?: Array<OpenApiComponents["ArticleCitationSchema"]>;
    wordCount?: number;
  };
  CreateBookEditionSchema: {
    pageCount: number;
    memberCount: number;
    wordCount: number;
    layoutSnapshot: OpenApiComponents["BookLayoutConfigSchema"];
    pages: Array<OpenApiComponents["CompiledPageSchema"]>;
    publishToMobile?: boolean;
  };
  CreateBookPrintJobSchema: {
    profile?: "print" | "digital";
    includeCropMarks?: boolean;
    displayListGzipBase64?: string;
  };
  CreateBookSchema: {
    folderId?: OpenApiComponents["Uuid"] | null;
    seq?: number;
    bookName: string;
    headerName?: string;
    hallName?: string;
    volumeNo?: string;
    editor?: string;
    compilationDate?: string;
    sections?: OpenApiComponents["BookSectionsSchema"];
    publishingMeta?: OpenApiComponents["BookPublishingMetaSchema"];
    startPageNo?: number;
    layoutConfig?: OpenApiComponents["BookLayoutConfigSchema"];
  };
  CreateCensusTaskSchema: {
    lineageId: OpenApiComponents["Uuid"];
    anchorPersonId?: OpenApiComponents["Uuid"] | null;
    title: string;
    expiresAt?: string | null;
    passcode?: string | null;
    fieldConfig?: {
      collectIdCard?: boolean;
    };
  };
  CreateFamilyAnnouncementSchema: {
    title: string;
    content: string;
    isPinned?: boolean;
    notifyWechat?: boolean;
  };
  CreateFolderSchema: {
    name: string;
    kind: "lineage" | "article" | "book" | "media";
    seq?: number;
  };
  CreateInviteResultSchema: {
    outcome: "added_member" | "already_member" | "invited";
    projectMember?: OpenApiComponents["ProjectMemberSchema"];
    invite?: OpenApiComponents["InviteSchema"];
    inviteUrl?: string;
    delivery?: OpenApiComponents["InviteDeliverySchema"];
  };
  CreateInviteSchema: {
    kind?: "targeted" | "link";
    identifier?: string;
    email?: string;
    phone?: OpenApiComponents["normalizedCnPhone"];
    role?: OpenApiComponents["RoleSchema"];
    expiresInHours?: number;
    maxUses?: number | null;
    requireApproval?: boolean;
  };
  CreateLineageSchema: {
    name: string;
    folderId?: OpenApiComponents["Uuid"] | null;
    surname?: string;
    hallName?: string;
    progenitor?: string;
    startGeneration?: number;
    region?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    seq?: number;
  };
  CreateMediaLinkSchema: {
    assetId: OpenApiComponents["Uuid"];
    targetType: "person" | "person_event" | "person_relation";
    targetId: OpenApiComponents["Uuid"];
    role?: "avatar" | "gallery" | "document" | "tombstone";
    cropRect?: OpenApiComponents["CropRectSchema"] | null;
    sortOrder?: number;
  };
  CreatePersonAttributeSchema: {
    kind: "phone" | "wechat" | "email" | "address" | "custom";
    label?: string;
    value: string;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    validPeriod?: OpenApiComponents["GenealogyDateSchema"] | null;
    metadata?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  CreatePersonBindingRequestSchema: {
    personId: OpenApiComponents["Uuid"];
    contactPhone?: string;
    verificationNote?: string;
  };
  CreatePersonEventSchema: {
    type: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: OpenApiComponents["Uuid"] | null;
    structuredDate?: OpenApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description?: string;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  CreatePersonNameSchema: {
    kind: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value: string;
    surname?: string;
    label?: string;
    isPrimary?: boolean;
  };
  CreatePersonSchema: {
    lineageId?: OpenApiComponents["Uuid"];
    displayName: string;
    sex?: "male" | "female" | "unknown" | "other";
    surname?: string;
    birthYear?: number;
    deathYear?: number;
    isLiving?: boolean;
    generationWord?: string;
    relationTitle?: string;
    biography?: string;
    notes?: string;
    extras?: Record<string, unknown> | null;
  };
  CreateProjectInviteSchema: {
    kind?: "targeted" | "link";
    identifier?: string;
    email?: string;
    phone?: OpenApiComponents["normalizedCnPhone"];
    role?: OpenApiComponents["ProjectInviteRoleSchema"];
    maxUses?: number | null;
    expiresInHours?: number;
    requireApproval?: boolean;
  };
  CreateProjectSchema: {
    name: string;
    status?: "planning" | "in_progress" | "completed";
    surname?: string;
    ancestor?: string;
    junwang?: string;
    hallName?: string;
    generationWords?: OpenApiComponents["GenerationWordsSchema"];
    originText?: string;
    description?: string;
    projectLevel?: number;
    iconKey?: string;
    initialLayoutConfig?: OpenApiComponents["PartialFamilyLayoutConfigSchema"];
  };
  CreateRelationSchema: {
    fromPersonId: OpenApiComponents["Uuid"];
    toPersonId: OpenApiComponents["Uuid"];
    kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string;
    toRoleLabel?: string;
    sortOrder?: number;
    isPrimary?: boolean;
    note?: string;
  };
  CreateRelativeEventSchema: {
    type: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: OpenApiComponents["Uuid"] | null;
    structuredDate?: OpenApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description?: string;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  CreateRelativePayloadSchema: {
    person: OpenApiComponents["PersonSchema"];
    companionPerson: OpenApiComponents["PersonSchema"] | null;
    relations: Array<OpenApiComponents["RelationSchema"]>;
    anchorEvents: Array<OpenApiComponents["PersonEventSchema"]>;
  };
  CreateRelativeRelationSchema: {
    otherPersonId?: OpenApiComponents["Uuid"];
    direction: "new_to_other" | "other_to_new";
    kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string;
    toRoleLabel?: string;
    sortOrder?: number;
    note?: string;
  };
  CreateRelativeSchema: {
    anchorPersonId: OpenApiComponents["Uuid"];
    person: OpenApiComponents["CreatePersonSchema"];
    names?: Array<OpenApiComponents["CreatePersonNameSchema"]>;
    events?: Array<OpenApiComponents["CreateRelativeEventSchema"]>;
    relations: Array<OpenApiComponents["CreateRelativeRelationSchema"]>;
    anchorEvents?: Array<OpenApiComponents["CreateRelativeEventSchema"]>;
    companion?: {
      person: OpenApiComponents["CreatePersonSchema"];
      spouseRelation?: {
        fromRoleLabel?: string;
        toRoleLabel?: string;
        sortOrder?: number;
      };
      childRelation: {
        kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
        toRoleLabel?: string;
      };
    };
  };
  CreateWechatQrSchema: {
    inviteToken?: string;
    purpose?: "login" | "bind";
  };
  CropRectSchema: {
    x: number;
    y: number;
    w: number;
    h: number;
  };
  DatePrecisionSchema: "year" | "month" | "day";
  DateQualifierSchema: "exact" | "about" | "before" | "after";
  DateTimeValueSchema: {
    type: "traditional_hour";
    branch: OpenApiComponents["TimeBranchSchema"];
    subPeriod?: "early" | "late";
  } | {
    type: "clock";
    hour: number;
    minute: number;
  };
  DelegatedApprovalsOverviewSchema: {
    policy: "disabled" | "invite_only" | "delegated_approval";
    canApprove: boolean;
    unboundRelatives: Array<OpenApiComponents["DelegatedUnboundRelativeSchema"]>;
    pendingRequests: Array<OpenApiComponents["DelegatedPendingJoinRequestSchema"]>;
  };
  DelegatedApproveJoinRequestSchema: {
    personId: OpenApiComponents["Uuid"];
  };
  DelegatedPendingJoinRequestSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    inviteId: OpenApiComponents["Uuid"];
    userId: OpenApiComponents["Uuid"];
    userName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "approved" | "rejected";
    note: string | null;
    applicantProfile: OpenApiComponents["JoinRequestApplicantProfileSchema"] | null;
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  DelegatedUnboundRelativeSchema: {
    personId: OpenApiComponents["Uuid"];
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generation: number | null;
    lineageId: OpenApiComponents["Uuid"];
    lineageName: string | null;
    relationLabel: string;
  };
  DerivedPersonAvatarSchema: {
    avatarKey: string | null;
    avatarAssetId: OpenApiComponents["Uuid"] | null;
  };
  ErrorResponseSchema: {
    ok: false;
    code: string;
    message: string;
    details?: unknown;
  };
  FamilyActivitySchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    type: "book_published" | "article_published" | "newborn_added" | "person_added" | "member_joined" | "gedcom_imported";
    lineageId: OpenApiComponents["Uuid"] | null;
    targetPersonId: OpenApiComponents["Uuid"] | null;
    targetBookId: OpenApiComponents["Uuid"] | null;
    targetEditionId: OpenApiComponents["Uuid"] | null;
    title: string;
    summary: string;
    createdAt: string;
  };
  FamilyAnnouncementSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    title: string;
    content: string;
    isPinned: boolean;
    createdBy: OpenApiComponents["Uuid"];
    createdAt: string;
    updatedAt: string;
  };
  FamilyCalendarEventSchema: {
    id: string;
    kind: "birthday" | "milestone_birthday" | "death_anniversary" | "traditional_festival";
    title: string;
    subtitle: string;
    solarDate: string;
    lunarLabel: string;
    daysUntil: number;
    personId: OpenApiComponents["Uuid"] | null;
    personName: string | null;
    lineageId: OpenApiComponents["Uuid"] | null;
    isMilestone: boolean;
    age: number | null;
    xuSui: number | null;
    calendarOrigin: "gregorian" | "lunar" | "festival";
  };
  FamilyFrontMatterDefaultsSchema: {
    showCoverPage?: boolean;
    showTitlePage?: boolean;
    bookName?: string;
    coverSubtitle?: string;
    editionRound?: string;
    coverYear?: string;
    compilationDate?: string;
    editor?: string;
    responsibleEditor?: string;
    editorialBoard?: string;
    publisher?: string;
    summary?: string;
    receiptNoMode?: "hidden" | "blank" | "manual";
    archiveCode?: string;
    issueDate?: string;
    coverInsideText?: string;
    backCoverInsideText?: string;
    bookFormat?: string;
    printSheets?: string;
    printRun?: string;
    volumeTitle?: string;
    customPageBgModes?: OpenApiComponents["FrontMatterBgModesSchema"];
    customPageImages?: OpenApiComponents["FrontMatterBgImagesSchema"];
    customPageBackgroundColors?: OpenApiComponents["FrontMatterBgColorsSchema"];
    customPageDirections?: OpenApiComponents["FrontMatterPageDirectionsSchema"];
    customPageWidgets?: OpenApiComponents["FrontMatterPageWidgetsSchema"];
    showCopyrightQr?: boolean;
    copyrightQrImageUrl?: string;
    hiddenFields?: Array<string>;
  };
  FamilyLayoutConfigRecordSchema: {
    projectId: OpenApiComponents["Uuid"];
    layoutConfig: OpenApiComponents["FamilyLayoutConfigSchema"];
    version: number;
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  FamilyLayoutConfigSchema: {
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    borderStyle: "double" | "single" | "ornate" | "none";
    fontFamily: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    density: "loose" | "standard" | "compact";
    fishtailStyle: "black" | "white" | "double" | "none";
    showHallName: boolean;
    showHeaderName: boolean;
    pageNumberStyle: "chinese" | "arabic";
    showCoverJunwang?: boolean;
    showCoverHallName?: boolean;
    showCoverVolume?: boolean;
    showCoverEditor?: boolean;
    showCoverBookName?: boolean;
    showCoverVolumeNo?: boolean;
    showCoverVolumeTitle?: boolean;
    showCoverEditionRound?: boolean;
    showCoverCompilationDate?: boolean;
    showTitlePageBookName?: boolean;
    showTitlePageVolumeTitle?: boolean;
    showTitlePageVolumeNo?: boolean;
    showTitlePageJunwang?: boolean;
    showTitlePageHallName?: boolean;
    showBackCoverJunwang?: boolean;
    showBackCoverHallName?: boolean;
    showBackCoverSeal?: boolean;
    showBackCoverCustodyNote?: boolean;
    coverPattern?: OpenApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: OpenApiComponents["BookCoverTitleSlipStyleSchema"];
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: OpenApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: OpenApiComponents["BookTocTypographySchema"];
    articleDirection?: "vertical" | "horizontal";
    headerStyle?: "style_1" | "style_2" | "classical_3" | "style_3" | "tongzi" | "tongzi_center" | "none";
    showDiaoxian?: boolean;
    showShixi?: boolean;
    showIndexTable?: boolean;
    indexTableStyle?: "vertical" | "horizontal";
    indexTableColumns?: 3 | 4 | 5 | 6;
    scriptConversion?: "none" | "simplified" | "traditional";
    generationTitleBorderStyle?: "style_1" | "style_2" | "style_3" | "style_4" | "style_5" | "style_6" | "style_7" | "style_8" | "none";
    lineageTreeStyle?: "vertical" | "horizontal";
    lineageTreeVariant?: "euler" | "style_1" | "style_2" | "style_3";
    lineageLineColor?: "black" | "red";
    lineagePersonPageRef?: "below_arabic" | "beside_chinese" | "none";
    lineageTreeGenerations?: number;
    showTreeSpouse?: boolean;
    chartMemberScope?: "all_members" | "male_only_in_chart";
    registerStyle?: "euler_grid" | "flow" | "modern_table";
    registerDirection?: "vertical" | "horizontal";
    eulerChartMode?: "split" | "inline_brief";
    showBiography?: boolean;
    biographyFields?: Array<"aliases" | "rank" | "birth_date" | "birth_place" | "spouses" | "children" | "life_facts" | "death_date" | "age" | "burial_place">;
    biographyPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    childrenPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    photoDisplayMode?: "none" | "inline_euler" | "standalone";
    emptyBiographyPolicy?: "all" | "male_only" | "female_only" | "none" | "self_none";
    lineageEntryOrder?: "by_branch" | "by_generation";
    childrenOrderPolicy?: "sons_first" | "birth_mixed";
    birthDateFormat?: "born_in" | "date_born" | "born_date";
    deathDateFormat?: "died_in" | "date_died" | "zu_date";
    biographyTemplate?: OpenApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: OpenApiComponents["BookPageMarginsSchema"];
    customPageMargins?: OpenApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: OpenApiComponents["BookProseTypographySchema"];
    pageTemplates?: OpenApiComponents["BookPageTemplatesSchema"];
    frontMatterFieldStyles?: Record<string, OpenApiComponents["FrontMatterFieldTypographySchema"]>;
    frontMatterDefaults?: OpenApiComponents["FamilyFrontMatterDefaultsSchema"];
    presetProfiles?: OpenApiComponents["BookPresetProfilesMapSchema"];
    defaultVolumeNo?: string;
    defaultStartPageNo?: number;
  };
  FamilyReminderHighlightSchema: {
    kind: "calendar" | "activity";
    label: string;
    count: number;
  };
  FamilyRemindersOverviewSchema: {
    windowDays: number;
    referenceDate: string;
    scope: "wufu" | "subscribed" | "festival_only";
    calendarEvents: Array<OpenApiComponents["FamilyCalendarEventSchema"]>;
    activities: Array<OpenApiComponents["FamilyActivitySchema"]>;
    announcements: Array<OpenApiComponents["FamilyAnnouncementSchema"]>;
    latestUpdates: Array<OpenApiComponents["LatestUpdateItemSchema"]>;
    subscribedPersonIds: Array<OpenApiComponents["Uuid"]>;
    highlight: OpenApiComponents["FamilyReminderHighlightSchema"] | null;
    unreadCount?: number;
    lastReadAt?: string | null;
  };
  FixedBookPageKeySchema: "cover" | "title_page" | "toc" | "index" | "back_cover";
  FixedBookSubPageKeySchema: "cover" | "cover_inside" | "title_page" | "copyright" | "back_cover_inside" | "back_cover";
  FolderIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    folderId: OpenApiComponents["Uuid"];
  };
  FolderSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    kind: "lineage" | "article" | "book" | "media";
    name: string;
    seq: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  FrontMatterBgColorsSchema: {
    cover?: string;
    cover_inside?: string;
    back_cover_inside?: string;
    back_cover?: string;
    title_page?: string;
    copyright?: string;
  };
  FrontMatterBgImagesSchema: {
    cover?: string;
    cover_inside?: string;
    back_cover_inside?: string;
    back_cover?: string;
    title_page?: string;
    copyright?: string;
  };
  FrontMatterBgModesSchema: {
    cover?: "default" | "custom";
    cover_inside?: "default" | "custom";
    back_cover_inside?: "default" | "custom";
    back_cover?: "default" | "custom";
    title_page?: "default" | "custom";
    copyright?: "default" | "custom";
  };
  FrontMatterBgPageKeySchema: "cover" | "cover_inside" | "back_cover_inside" | "back_cover" | "title_page" | "copyright";
  FrontMatterFieldTypographySchema: {
    fontFamily?: OpenApiComponents["FrontMatterFontFamilySchema"];
    fontSize?: number;
    letterSpacing?: number;
    color?: string;
    textAlign?: OpenApiComponents["BookTextAlignSchema"];
    fontWeight?: OpenApiComponents["BookFontWeightSchema"];
    fontStyle?: OpenApiComponents["BookFontStyleSchema"];
    x?: number;
    y?: number;
    width?: number;
    height?: number;
    backgroundColor?: string;
    backgroundImage?: string;
    writingMode?: "horizontal" | "vertical";
    opacity?: number;
  };
  FrontMatterFontFamilySchema: "zhaohua" | "kinghwa" | "song" | "hei" | "qijic" | "kai" | "mashanzheng" | "fangsong";
  FrontMatterPageDirectionsSchema: {
    cover?: "vertical" | "horizontal";
    cover_inside?: "vertical" | "horizontal";
    back_cover_inside?: "vertical" | "horizontal";
    back_cover?: "vertical" | "horizontal";
    title_page?: "vertical" | "horizontal";
    copyright?: "vertical" | "horizontal";
  };
  FrontMatterPageWidgetsSchema: {
    cover?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
    cover_inside?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
    back_cover_inside?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
    back_cover?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
    title_page?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
    copyright?: Array<OpenApiComponents["BookWidgetInstanceSchema"]>;
  };
  GedcomDiagnosticCodeSchema: "EMPTY_FILE" | "NO_VALID_PERSONS" | "INVALID_SYNTAX" | "INVALID_LEVEL" | "MISSING_HEADER" | "MISSING_TRAILER" | "MISSING_INDI_XREF" | "DUPLICATE_XREF" | "DANGLING_XREF" | "SELF_RELATION" | "CYCLE_DETECTED" | "DUPLICATE_RELATION" | "DUPLICATE_SINGLETON_EVENT" | "DATE_FALLBACK" | "UNKNOWN_SEX" | "MISSING_NAME" | "UNKNOWN_TAG_SUMMARY" | "UNSUPPORTED_RECORD_SKIPPED" | "META_DETECTED" | "ENCODING_DETECTED" | "POSSIBLE_DUPLICATE" | "WRITE_FAILED";
  GedcomDiagnosticSchema: {
    severity: OpenApiComponents["GedcomDiagnosticSeveritySchema"];
    code: OpenApiComponents["GedcomDiagnosticCodeSchema"];
    message: string;
    lineNumber?: number;
    rawLine?: string;
    xref?: string;
    personName?: string;
    suggestion?: string;
  };
  GedcomDiagnosticSeveritySchema: "error" | "warning" | "info";
  GedcomMergeDecisionSchema: {
    xref: string;
    action: "merge" | "create" | "skip";
    targetPersonId?: OpenApiComponents["Uuid"];
  };
  GedcomPreviewPersonSchema: {
    xref: string;
    displayName: string;
    surname?: string;
    sex: "male" | "female" | "other" | "unknown";
    isLiving: boolean;
    birthYear?: number | null;
    deathYear?: number | null;
    eventCount: number;
  };
  GedcomProvenanceSchema: {
    uid?: string;
    exids?: Array<{
      value: string;
      type?: string;
    }>;
    sourceSystem?: string;
    lastXref?: string;
    lastChan?: string;
    namePrefix?: string;
    nameSuffix?: string;
    citations?: Array<{
      source: string;
      page?: string;
      text?: string;
    }>;
    extensions?: Array<{
      tag: string;
      value: string;
      uri?: string;
    }>;
  };
  GedcomUnknownTagSummarySchema: {
    tag: string;
    count: number;
    sampleLineNumber?: number;
  };
  GenealogyDateSchema: {
    schemaVersion: 2;
    kind: "date";
    qualifier: OpenApiComponents["DateQualifierSchema"];
    precision: OpenApiComponents["DatePrecisionSchema"];
    phrase?: string | null;
    time?: OpenApiComponents["DateTimeValueSchema"] | null;
    calendar: "gregorian";
    date: OpenApiComponents["GregorianIsoDateSchema"];
  } | {
    schemaVersion: 2;
    kind: "date";
    qualifier: OpenApiComponents["DateQualifierSchema"];
    precision: OpenApiComponents["DatePrecisionSchema"];
    phrase?: string | null;
    time?: OpenApiComponents["DateTimeValueSchema"] | null;
    calendar: "lunar";
    date?: OpenApiComponents["GregorianIsoDateSchema"] | null;
    lunar: OpenApiComponents["LunarPartsSchema"];
  } | {
    schemaVersion: 2;
    kind: "range";
    start: OpenApiComponents["CalendarDatePointSchema"];
    end?: OpenApiComponents["CalendarDatePointSchema"] | null;
    phrase?: string | null;
    time?: OpenApiComponents["DateTimeValueSchema"] | null;
  } | {
    schemaVersion: 2;
    kind: "phrase";
    phrase: string;
    calendarHint?: OpenApiComponents["CalendarTypeSchema"] | null;
    time?: OpenApiComponents["DateTimeValueSchema"] | null;
  };
  GenealogyPlaceSchema: {
    schemaVersion: 1;
    kind: "structured" | "phrase";
    countryCode?: string;
    country?: string;
    provinceCode?: string;
    province?: string;
    cityCode?: string;
    city?: string;
    districtCode?: string;
    district?: string;
    detail?: string;
    originalText?: string | null;
  };
  GenerationWordsSchema: Array<string>;
  GrantReminderSubscriptionSchema: {
    jsCode?: string;
    grants: Array<{
      channel: "calendar" | "activity";
      templateId: string;
      accepted: boolean;
    }>;
  };
  GregorianIsoDateSchema: string;
  H5CensusRecoverSendCodeInputSchema: {
    phone: string;
  };
  H5CensusRecoverVerifyInputSchema: {
    phone: string;
    code: string;
  };
  H5CensusRecoverVerifyResultSchema: {
    mpToken: string;
    expiresAt: string;
    submitterToken?: string | null;
  };
  H5CensusSessionInputSchema: {
    submitterToken?: string;
  };
  H5CensusSessionSchema: {
    mpToken: string;
    expiresAt: string;
    submitterToken: string;
  };
  ImportGedcomPayloadSchema: {
    lineage: OpenApiComponents["LineageSchema"];
    stats: OpenApiComponents["ImportGedcomStatsSchema"];
    warnings: Array<string>;
    diagnostics?: Array<OpenApiComponents["GedcomDiagnosticSchema"]>;
    diagnosticsTruncated?: boolean;
    totalDiagnosticCount?: number;
    unknownTagSummary?: Array<OpenApiComponents["GedcomUnknownTagSummarySchema"]>;
  };
  ImportGedcomSchema: {
    name?: string;
    folderId?: OpenApiComponents["Uuid"] | null;
    gedcomText: string;
    encoding?: string;
    mode?: "replace" | "merge";
  };
  ImportGedcomStatsSchema: {
    personCount: number;
    relationCount: number;
    eventCount: number;
    newPersonCount?: number;
    matchedPersonCount?: number;
    skippedPersonCount?: number;
    skippedDuplicateRelationCount?: number;
    skippedCycleRelationCount?: number;
    skippedByUserRelationCount?: number;
  };
  InviteDeliverySchema: {
    channel: "sms" | "email" | "link";
    sent: boolean;
  };
  InvitePreviewPayloadSchema: {
    projectId: OpenApiComponents["Uuid"];
    projectName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    kind: "targeted" | "link";
    requireApproval: boolean;
    status: "pending" | "accepted" | "revoked";
    expiresAt: OpenApiComponents["IsoDateTime"];
    isExpired: boolean;
    isExhausted: boolean;
    alreadyMember: boolean;
    joinRequestId: OpenApiComponents["Uuid"] | null;
    joinRequestStatus: "pending" | "approved" | "rejected" | null;
    applicantProfile: OpenApiComponents["JoinRequestApplicantProfileSchema"] | null;
    inviterDisplayName?: string | null;
  };
  InvitePreviewQuerySchema: {
    token: string;
  };
  InviteSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    kind: "targeted" | "link";
    email: string | null;
    phone: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "accepted" | "revoked";
    maxUses: number | null;
    usedCount: number;
    requireApproval: boolean;
    lastSentAt: OpenApiComponents["IsoDateTime"] | null;
    expiresAt: OpenApiComponents["IsoDateTime"];
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  InviteSelfVerifyConfirmPayloadSchema: {
    status: "verified";
    projectId: OpenApiComponents["Uuid"];
    projectName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    personId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    displayName: string;
    joinRequestId: OpenApiComponents["Uuid"] | null;
  };
  InviteSelfVerifyConfirmSchema: {
    token: string;
    phone: string;
    code: string;
  };
  InviteSelfVerifySendSmsSchema: {
    token: string;
    phone: string;
  };
  InviteSelfVerifySmsSendPayloadSchema: {
    matched: boolean;
    reason: "matched" | "not_found" | "already_bound" | "multiple";
    message: string;
    expiresInSeconds?: number;
    resendAfterSeconds?: number;
    devCode?: string;
  };
  InviteStatusSchema: "pending" | "accepted" | "revoked";
  JoinRequestApplicantProfileSchema: {
    displayName: string;
    surname?: string | null;
    generationWord?: string | null;
    sex?: "male" | "female" | "unknown";
    birthYear?: number | null;
    birthDate?: string | null;
    birthPlace?: string | null;
    alias?: string | null;
    courtesyName?: string | null;
    artName?: string | null;
    education?: string | null;
    occupation?: string | null;
    currentResidence?: string | null;
    phone?: string | null;
    email?: string | null;
    wechat?: string | null;
    biography?: string | null;
  };
  JoinRequestInviterSchema: {
    userId: OpenApiComponents["Uuid"];
    userName: string;
    role: "owner" | "admin" | "editor" | "viewer" | null;
    personId: OpenApiComponents["Uuid"] | null;
    personName: string | null;
    generation: number | null;
    lineageName: string | null;
  };
  JoinRequestSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    projectName?: string | null;
    inviteId: OpenApiComponents["Uuid"];
    userId: OpenApiComponents["Uuid"];
    userName: string;
    userEmail: string;
    userPhone: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "approved" | "rejected";
    note: string | null;
    applicantProfile?: OpenApiComponents["JoinRequestApplicantProfileSchema"] | null;
    inviter?: OpenApiComponents["JoinRequestInviterSchema"] | null;
    reviewedAt: OpenApiComponents["IsoDateTime"] | null;
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  LatestUpdateItemSchema: {
    id: string;
    tag: "announcement" | "added" | "updated" | "birthday" | "memorial" | "festival";
    tagLabel: string;
    title: string;
    summary: string;
    isPinned: boolean;
    occurredAt: string;
    daysUntil: number | null;
    isMilestone: boolean;
    targetKind: "announcement" | "person" | "book" | "article" | "calendar";
    targetId: string | null;
    lineageId: OpenApiComponents["Uuid"] | null;
    announcementContent: string | null;
    isUnread?: boolean;
  };
  LineageDirectoryPayloadSchema: {
    folders: Array<OpenApiComponents["FolderSchema"]>;
    lineages: Array<OpenApiComponents["LineageSchema"]>;
  };
  LineageGraphPayloadSchema: {
    lineage: OpenApiComponents["LineageSchema"];
    persons: Array<OpenApiComponents["PersonSchema"]>;
    relations: Array<OpenApiComponents["RelationSchema"]>;
    projections: Array<OpenApiComponents["ProjectionSchema"]>;
    parentCounts?: Record<string, number>;
  };
  LineageGraphQuerySchema: {
    includeDetails?: "true" | "false";
  };
  LineageIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
  };
  LineageSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    folderId: OpenApiComponents["Uuid"] | null;
    name: string;
    surname: string | null;
    hallName: string | null;
    progenitor: string | null;
    startGeneration: number;
    region: OpenApiComponents["GenealogyPlaceSchema"] | null;
    seq: number;
    version: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  LineageSubTableConfigSchema: {
    enabled: boolean;
    inToc: boolean;
    tocTitle: string;
  };
  ListArticlesQuerySchema: {
    personId?: OpenApiComponents["Uuid"];
    lineageId?: OpenApiComponents["Uuid"];
  };
  ListCensusSubmissionsQuerySchema: {
    taskId?: OpenApiComponents["Uuid"];
    status?: OpenApiComponents["CensusSubmissionStatusSchema"];
  };
  ListFoldersQuerySchema: {
    kind?: "lineage" | "article" | "book" | "media";
  };
  ListPersonsQuerySchema: {
    cursor?: string;
    limit?: number;
    lineageId?: OpenApiComponents["Uuid"];
    q?: string;
  };
  ListProjectsQuerySchema: {
    cursor?: string;
    limit?: number;
    sort?: "recent";
  };
  LunarPartsSchema: {
    year: number;
    month?: number | null;
    isLeapMonth?: boolean;
    day?: number | null;
  };
  MarkRemindersReadResponseSchema: {
    lastReadAt: string;
  };
  MediaAssetSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    namespace: "projects" | "article-assets";
    folderId?: OpenApiComponents["Uuid"] | null;
    objectKey: string;
    mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
    sizeBytes: number;
    width: number | null;
    height: number | null;
    sha256: string | null;
    title: string | null;
    caption: string | null;
    takenAt: OpenApiComponents["GenealogyDateSchema"] | null;
    takenPlace: OpenApiComponents["GenealogyPlaceSchema"] | null;
    visibility: "public" | "clan" | "editors_only";
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  MediaLinkIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    linkId: OpenApiComponents["Uuid"];
  };
  MediaLinkItemSchema: {
    link: OpenApiComponents["MediaLinkSchema"];
    asset: OpenApiComponents["MediaAssetSchema"];
    linkedEventIds?: Array<string>;
  };
  MediaLinkSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    assetId: OpenApiComponents["Uuid"];
    targetType: "person" | "person_event" | "person_relation";
    targetId: OpenApiComponents["Uuid"];
    role: "avatar" | "gallery" | "document" | "tombstone";
    cropRect: OpenApiComponents["CropRectSchema"] | null;
    sortOrder: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  MediaPathParamsSchema: {
    path: string;
  };
  MediaUploadPayloadSchema: {
    key: string;
    url: string;
    asset?: OpenApiComponents["MediaAssetSchema"];
  };
  MergeGedcomSchema: {
    gedcomText: string;
    encoding?: string;
    decisions?: Array<OpenApiComponents["GedcomMergeDecisionSchema"]>;
  };
  MpCensusAnchorSummarySchema: {
    displayName: string;
    generationWord: string | null;
  };
  MpCensusAvatarPreviewInputSchema: {
    mpToken: string;
    code: string;
    passcode?: string;
    assetId: OpenApiComponents["Uuid"];
  };
  MpCensusAvatarPreviewResultSchema: {
    assetId: OpenApiComponents["Uuid"];
    mimeType: string;
    dataUrl: string;
  };
  MpCensusAvatarUploadInputSchema: {
    mpToken: string;
    code: string;
    passcode?: string;
    contentType: string;
    dataBase64: string;
  };
  MpCensusAvatarUploadResultSchema: {
    assetId: OpenApiComponents["Uuid"];
    mimeType: string;
    sizeBytes: number;
    deduplicated: boolean;
  };
  MpCensusInspectInputSchema: {
    code: string;
    passcode?: string;
  };
  MpCensusMyListInputSchema: {
    mpToken: string;
    code?: string;
  };
  MpCensusMySubmissionSchema: {
    id: OpenApiComponents["Uuid"];
    taskId: OpenApiComponents["Uuid"];
    taskCode: string;
    taskTitle: string;
    taskAccepting: boolean;
    familyName: string;
    hallName: string | null;
    lineageName: string;
    anchorPersonName: string | null;
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    rejectReason: string | null;
    submitterPhone: string | null;
    submitterPhoneMasked: string | null;
    memberCount: number;
    household: OpenApiComponents["CensusHouseholdPayloadSchema"];
    collectIdCard: boolean;
    canEdit: boolean;
    canWithdraw: boolean;
    isLockedReadOnly: boolean;
    reviewedAt: string | null;
    createdAt: string;
    updatedAt: string;
  };
  MpCensusMyUpdateInputSchema: {
    mpToken: string;
    submissionId: OpenApiComponents["Uuid"];
    passcode?: string;
    submitterPhone?: string | null;
    household: OpenApiComponents["CensusHouseholdPayloadSchema"];
  };
  MpCensusMyWithdrawInputSchema: {
    mpToken: string;
    submissionId: OpenApiComponents["Uuid"];
  };
  MpCensusMyWithdrawResultSchema: {
    id: OpenApiComponents["Uuid"];
    taskId: OpenApiComponents["Uuid"];
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    updatedAt: string;
  };
  MpCensusSessionInputSchema: {
    jsCode: string;
  };
  MpCensusSessionSchema: {
    mpToken: string;
    expiresAt: string;
  };
  MpCensusSubmissionReceiptSchema: {
    id: OpenApiComponents["Uuid"];
    taskId: OpenApiComponents["Uuid"];
    status: OpenApiComponents["CensusSubmissionStatusSchema"];
    memberCount: number;
    submitterPhoneMasked: string | null;
    createdAt: string;
  };
  MpCensusSubmitInputSchema: {
    mpToken: string;
    code: string;
    passcode?: string;
    submitterPhone?: string | null;
    household: OpenApiComponents["CensusHouseholdPayloadSchema"];
  };
  MpCensusTaskPublicSummarySchema: {
    taskId: OpenApiComponents["Uuid"];
    code: string;
    title: string;
    status: OpenApiComponents["CensusTaskStatusSchema"];
    accepting: boolean;
    unavailableReason: "paused" | "closed" | "expired" | null;
    requiresPasscode: boolean;
    passcodeVerified: boolean;
    familyName: string;
    hallName: string | null;
    lineageName: string;
    anchorPersonSummary: OpenApiComponents["MpCensusAnchorSummarySchema"] | null;
    fieldConfig: OpenApiComponents["CensusTaskFieldConfigSchema"];
    expiresAt: string | null;
  };
  MyInviteParamsSchema: {
    inviteId: OpenApiComponents["Uuid"];
  };
  MyPendingInviteSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    projectName: string;
    email: string | null;
    phone: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    expiresAt: OpenApiComponents["IsoDateTime"];
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  MyPendingPersonBindingRequestSchema: {
    id: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    personName: string;
    lineageId: OpenApiComponents["Uuid"];
    lineageName?: string | null;
    contactPhone?: string | null;
    verificationNote?: string | null;
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  MyPersonBindingPayloadSchema: {
    boundPerson: OpenApiComponents["BoundPersonSummarySchema"] | null;
    suggestedBindPerson: OpenApiComponents["BoundPersonSummarySchema"] | null;
    pendingRequest?: OpenApiComponents["MyPendingPersonBindingRequestSchema"] | null;
    lastRejectedRequest?: OpenApiComponents["MyRejectedPersonBindingRequestSchema"] | null;
    canReviewBindingRequests?: boolean;
    boundPersonIds?: Array<OpenApiComponents["Uuid"]>;
  };
  MyRejectedPersonBindingRequestSchema: {
    id: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    personName: string;
    lineageId: OpenApiComponents["Uuid"];
    lineageName?: string | null;
    rejectionReason?: string | null;
    reviewedAt?: OpenApiComponents["IsoDateTime"] | null;
  };
  PageQuerySchema: {
    cursor?: string;
    limit?: number;
  };
  PartialFamilyLayoutConfigSchema: {
    bindingStyle?: "thread" | "hardcover";
    lineageStyle?: "euler" | "su" | "modern_double";
    paperSize?: "thread_185x290" | "d16_210x285" | "k16_185x260";
    borderStyle?: "double" | "single" | "ornate" | "none";
    fontFamily?: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    density?: "loose" | "standard" | "compact";
    fishtailStyle?: "black" | "white" | "double" | "none";
    showHallName?: boolean;
    showHeaderName?: boolean;
    pageNumberStyle?: "chinese" | "arabic";
    showCoverJunwang?: boolean;
    showCoverHallName?: boolean;
    showCoverVolume?: boolean;
    showCoverEditor?: boolean;
    showCoverBookName?: boolean;
    showCoverVolumeNo?: boolean;
    showCoverVolumeTitle?: boolean;
    showCoverEditionRound?: boolean;
    showCoverCompilationDate?: boolean;
    showTitlePageBookName?: boolean;
    showTitlePageVolumeTitle?: boolean;
    showTitlePageVolumeNo?: boolean;
    showTitlePageJunwang?: boolean;
    showTitlePageHallName?: boolean;
    showBackCoverJunwang?: boolean;
    showBackCoverHallName?: boolean;
    showBackCoverSeal?: boolean;
    showBackCoverCustodyNote?: boolean;
    coverPattern?: OpenApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: OpenApiComponents["BookCoverTitleSlipStyleSchema"];
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: OpenApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: OpenApiComponents["BookTocTypographySchema"];
    articleDirection?: "vertical" | "horizontal";
    headerStyle?: "style_1" | "style_2" | "classical_3" | "style_3" | "tongzi" | "tongzi_center" | "none";
    showDiaoxian?: boolean;
    showShixi?: boolean;
    showIndexTable?: boolean;
    indexTableStyle?: "vertical" | "horizontal";
    indexTableColumns?: 3 | 4 | 5 | 6;
    scriptConversion?: "none" | "simplified" | "traditional";
    generationTitleBorderStyle?: "style_1" | "style_2" | "style_3" | "style_4" | "style_5" | "style_6" | "style_7" | "style_8" | "none";
    lineageTreeStyle?: "vertical" | "horizontal";
    lineageTreeVariant?: "euler" | "style_1" | "style_2" | "style_3";
    lineageLineColor?: "black" | "red";
    lineagePersonPageRef?: "below_arabic" | "beside_chinese" | "none";
    lineageTreeGenerations?: number;
    showTreeSpouse?: boolean;
    chartMemberScope?: "all_members" | "male_only_in_chart";
    registerStyle?: "euler_grid" | "flow" | "modern_table";
    registerDirection?: "vertical" | "horizontal";
    eulerChartMode?: "split" | "inline_brief";
    showBiography?: boolean;
    biographyFields?: Array<"aliases" | "rank" | "birth_date" | "birth_place" | "spouses" | "children" | "life_facts" | "death_date" | "age" | "burial_place">;
    biographyPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    childrenPunctuation?: "space" | "punctuation" | "punctuation_no_period" | "punctuation_ellipsis" | "none";
    photoDisplayMode?: "none" | "inline_euler" | "standalone";
    emptyBiographyPolicy?: "all" | "male_only" | "female_only" | "none" | "self_none";
    lineageEntryOrder?: "by_branch" | "by_generation";
    childrenOrderPolicy?: "sons_first" | "birth_mixed";
    birthDateFormat?: "born_in" | "date_born" | "born_date";
    deathDateFormat?: "died_in" | "date_died" | "zu_date";
    biographyTemplate?: OpenApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: OpenApiComponents["BookPageMarginsSchema"];
    customPageMargins?: OpenApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: OpenApiComponents["BookProseTypographySchema"];
    pageTemplates?: OpenApiComponents["BookPageTemplatesSchema"];
    frontMatterFieldStyles?: Record<string, OpenApiComponents["FrontMatterFieldTypographySchema"]>;
    frontMatterDefaults?: OpenApiComponents["FamilyFrontMatterDefaultsSchema"];
    presetProfiles?: OpenApiComponents["BookPresetProfilesMapSchema"];
    defaultVolumeNo?: string;
    defaultStartPageNo?: number;
  };
  PersonAggregateAttributeUpdateSchema: {
    id: OpenApiComponents["Uuid"];
    label?: string | null;
    value?: string;
    visibility?: "public" | "clan" | "editors_only";
    validPeriod?: OpenApiComponents["GenealogyDateSchema"] | null;
    metadata?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  PersonAggregateEventUpdateSchema: {
    id: OpenApiComponents["Uuid"];
    type?: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: OpenApiComponents["Uuid"] | null;
    structuredDate?: OpenApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description?: string | null;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  PersonAggregateNameUpdateSchema: {
    id: OpenApiComponents["Uuid"];
    kind?: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value?: string;
    surname?: string | null;
    label?: string | null;
    isPrimary?: boolean;
  };
  PersonAggregatePayloadSchema: {
    person: OpenApiComponents["PersonSchema"];
    relations: Array<OpenApiComponents["RelationSchema"]>;
    projection: OpenApiComponents["ProjectionSchema"] | null;
  };
  PersonAggregateRelationUpdateSchema: {
    id: OpenApiComponents["Uuid"];
    kind?: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string | null;
    toRoleLabel?: string | null;
    sortOrder?: number | null;
    isPrimary?: boolean;
    note?: string | null;
  };
  PersonAttributeIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    attributeId: OpenApiComponents["Uuid"];
  };
  PersonAttributeSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    kind: "phone" | "wechat" | "email" | "address" | "custom";
    label: string | null;
    valuePlain: string | null;
    visibility: "public" | "clan" | "editors_only";
    origin: "asserted" | "imported" | "inferred";
    validPeriod: OpenApiComponents["GenealogyDateSchema"] | null;
    metadata: Record<string, unknown> | null;
    sortOrder: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  PersonBindingRequestIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    requestId: OpenApiComponents["Uuid"];
  };
  PersonBindingRequestSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    userId: OpenApiComponents["Uuid"];
    userName: string;
    userEmail: string;
    userPhone?: string | null;
    contactPhone?: string | null;
    verificationNote?: string | null;
    personId: OpenApiComponents["Uuid"];
    personName: string;
    lineageId: OpenApiComponents["Uuid"];
    lineageName?: string | null;
    generation?: number | null;
    birthYear?: number | null;
    generationWord?: string | null;
    fatherName?: string | null;
    motherName?: string | null;
    spouseNames?: Array<string>;
    personPhone?: string | null;
    phoneMatched?: boolean;
    status: "pending" | "approved" | "rejected";
    rejectionReason?: string | null;
    createdAt: OpenApiComponents["IsoDateTime"];
  };
  PersonBindingSmsSendPayloadSchema: {
    matched: boolean;
    message: string;
    expiresInSeconds?: number;
    resendAfterSeconds?: number;
    devCode?: string;
  };
  PersonEventIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    eventId: OpenApiComponents["Uuid"];
  };
  PersonEventSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"] | null;
    relationId: OpenApiComponents["Uuid"] | null;
    type: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    structuredDate: OpenApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace: OpenApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description: string | null;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  PersonIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
  };
  PersonNameIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    nameId: OpenApiComponents["Uuid"];
  };
  PersonNameSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    personId: OpenApiComponents["Uuid"];
    kind: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value: string;
    surname: string | null;
    label: string | null;
    isPrimary: boolean;
    sortOrder?: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  PersonPagePayloadSchema: {
    persons: Array<OpenApiComponents["PersonSchema"]>;
    nextCursor: string | null;
  };
  PersonScalarPatchSchema: {
    sex?: "male" | "female" | "unknown" | "other";
    surname?: string | null;
    birthYear?: number | null;
    deathYear?: number | null;
    isLiving?: boolean;
    generationWord?: string | null;
    relationTitle?: string | null;
    biography?: string | null;
    biographyManual?: boolean;
    notes?: string | null;
    extras?: Record<string, unknown> | null;
  };
  PersonSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"];
    lineageName?: string | null;
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    surname: string | null;
    birthYear: number | null;
    deathYear: number | null;
    isLiving: boolean;
    generationWord: string | null;
    relationTitle: string | null;
    biography: string | null;
    biographyManual?: boolean;
    notes: string | null;
    avatarKey: string | null;
    avatarAssetId?: OpenApiComponents["Uuid"] | null;
    privacyLevel?: "public" | "clan" | "editors_only";
    privacyRestricted?: "partial" | "private";
    mergedIntoId?: OpenApiComponents["Uuid"] | null;
    extras?: Record<string, unknown> | null;
    version: number;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
    names?: Array<OpenApiComponents["PersonNameSchema"]>;
    events?: Array<OpenApiComponents["PersonEventSchema"]>;
    attributes?: Array<OpenApiComponents["PersonAttributeSchema"]>;
  };
  PersonSubscriptionsOverviewSchema: {
    items: Array<OpenApiComponents["SubscribedPersonItemSchema"]>;
    wechatConfigured: boolean;
    wechatNeedsAuth: boolean;
    templates: {
      calendar: string | null;
      activity: string | null;
    };
  };
  PreviewExcelLineagePayloadSchema: {
    rowCount: number;
    personCount: number;
    relationCount: number;
    diagnostics: Array<OpenApiComponents["TabularRowDiagnosticSchema"]>;
    hasBlockingErrors: boolean;
    gedcomPreview: OpenApiComponents["PreviewGedcomPayloadSchema"] | null;
  };
  PreviewExcelLineageSchema: {
    fileName: string;
    contentBase64: string;
    lineageName?: string;
    mode?: "create" | "merge";
    targetLineageId?: OpenApiComponents["Uuid"];
  };
  PreviewGedcomPayloadSchema: {
    canImport: boolean;
    meta: {
      sourceVersion?: string;
      declaredCharset?: string;
      lineCount: number;
      surname?: string;
    };
    stats: {
      personCount: number;
      relationCount: number;
      eventCount: number;
      rootCount: number;
      estimatedGenerations: number;
      errorCount: number;
      warningCount: number;
      infoCount: number;
    };
    samplePersons: Array<OpenApiComponents["GedcomPreviewPersonSchema"]>;
    diagnostics: Array<OpenApiComponents["GedcomDiagnosticSchema"]>;
    diagnosticsTruncated: boolean;
    totalDiagnosticCount: number;
    unknownTagSummary: Array<OpenApiComponents["GedcomUnknownTagSummarySchema"]>;
    targetLineagePersonCount?: number;
    mergePreview?: {
      existingPersonCount: number;
      newPersonCount: number;
      matchedPersonCount: number;
      newRelationCount: number;
      duplicateRelationCount: number;
      cycleSkippedCount: number;
      possibleDuplicateCount: number;
      matchedPersons: Array<{
        xref: string;
        displayName: string;
        existingPersonId: string;
        existingDisplayName: string;
        birthYear?: number | null;
        deathYear?: number | null;
        matchedAnchors: Array<"birthYear" | "deathYear" | "parentName" | "uid" | "exid" | "sourceXref">;
        fillFields: Array<string>;
        addedNameCount: number;
        addedEventCount: number;
        relationCount: number;
      }>;
      matchedPersonsTruncated: boolean;
      possibleDuplicates: Array<{
        xref: string;
        displayName: string;
        sex: "male" | "female" | "other" | "unknown";
        birthYear?: number | null;
        deathYear?: number | null;
        parentNames: Array<string>;
        relationCount: number;
        reason: string;
        candidates: Array<{
          existingPersonId: string;
          displayName: string;
          sex: "male" | "female" | "other" | "unknown";
          birthYear?: number | null;
          deathYear?: number | null;
          parentNames: Array<string>;
          matchedAnchors: Array<"birthYear" | "deathYear" | "parentName" | "uid" | "exid" | "sourceXref">;
        }>;
      }>;
      possibleDuplicatesTruncated: boolean;
      newPersons: Array<{
        xref: string;
        displayName: string;
        sex: "male" | "female" | "other" | "unknown";
        birthYear?: number | null;
        deathYear?: number | null;
        relationCount: number;
        eventCount: number;
      }>;
      newPersonsTruncated: boolean;
    };
  };
  PreviewGedcomSchema: {
    gedcomText: string;
    encoding?: string;
    mode?: "create" | "replace" | "merge";
    targetLineageId?: OpenApiComponents["Uuid"];
  };
  ProjectCollaboratorRoleSchema: "owner" | "admin" | "editor" | "viewer";
  ProjectIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
  };
  ProjectInviteParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    inviteId: OpenApiComponents["Uuid"];
  };
  ProjectInviteRoleSchema: "editor" | "viewer";
  ProjectJoinRequestParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    requestId: OpenApiComponents["Uuid"];
  };
  ProjectLatestBookCoverSchema: {
    bookName: string;
    hallName: string;
    compilationDate?: string;
    layoutConfig: Record<string, unknown>;
  };
  ProjectMediaParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    fileName: string;
  };
  ProjectMemberParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    userId: OpenApiComponents["Uuid"];
  };
  ProjectMemberSchema: {
    userId: OpenApiComponents["Uuid"];
    name: string;
    email: string;
    phoneNumber?: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    boundPerson?: OpenApiComponents["BoundPersonSummarySchema"] | null;
    joinedAt: OpenApiComponents["IsoDateTime"];
  };
  ProjectSchema: {
    id: OpenApiComponents["Uuid"];
    name: string;
    status: "planning" | "in_progress" | "completed";
    surname: string | null;
    ancestor: string | null;
    junwang: string | null;
    hallName: string | null;
    generationWords: Array<string>;
    originText: string | null;
    description: string | null;
    projectLevel: number;
    iconKey: string | null;
    memberInvitePolicy?: "disabled" | "invite_only" | "delegated_approval";
    version: number;
    myRole: "owner" | "admin" | "editor" | "viewer";
    myBoundPerson?: OpenApiComponents["BoundPersonSummarySchema"] | null;
    suggestedBindPerson?: OpenApiComponents["BoundPersonSummarySchema"] | null;
    personCount?: number;
    lineageCount?: number;
    articleCount?: number;
    bookCount?: number;
    latestBookCover?: OpenApiComponents["ProjectLatestBookCoverSchema"] | null;
    ownerName?: string | null;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  ProjectStatsSchema: {
    totalPersons: number;
    livingCount: number;
    deceasedCount: number;
    lineageCount: number;
    memberCount: number;
    boundMemberCount: number;
    pendingJoinRequestCount: number;
    articleCount: number;
    bookCount: number;
    sexDistribution: {
      male: number;
      female: number;
      unknown: number;
    };
    completeness: {
      withBirthYear: number;
      withBiography: number;
      withAvatar: number;
    };
    lineageDistribution: Array<{
      lineageId: string;
      name: string;
      count: number;
    }>;
    generationDistribution: Array<{
      generation: number;
      count: number;
    }>;
  };
  ProjectionSchema: {
    personId: OpenApiComponents["Uuid"];
    primaryPath: string;
    generation: number;
  };
  PublishedOnlyQuerySchema: {
    publishedOnly?: "0" | "1" | "true" | "false";
  };
  RejectCensusSubmissionInputSchema: {
    reason: string;
  };
  RejectPersonBindingRequestSchema: {
    reason?: string;
  };
  RelationIdParamsSchema: {
    projectId: OpenApiComponents["Uuid"];
    relationId: OpenApiComponents["Uuid"];
  };
  RelationSchema: {
    id: OpenApiComponents["Uuid"];
    projectId: OpenApiComponents["Uuid"];
    fromPersonId: OpenApiComponents["Uuid"];
    toPersonId: OpenApiComponents["Uuid"];
    kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel: string | null;
    toRoleLabel: string | null;
    sortOrder: number | null;
    isPrimary: boolean;
    note: string | null;
    createdAt: OpenApiComponents["IsoDateTime"];
    updatedAt: OpenApiComponents["IsoDateTime"];
  };
  ReminderSubscriptionStatusSchema: {
    configured: boolean;
    templates: {
      calendar: string | null;
      activity: string | null;
    };
    quotas: {
      calendar: number;
      activity: number;
    };
  };
  ReorderBooksSchema: {
    bookIds: Array<OpenApiComponents["Uuid"]>;
  };
  ReorderPersonChildrenSchema: {
    childIds: Array<OpenApiComponents["Uuid"]>;
  };
  ResendInviteResultSchema: {
    invite: OpenApiComponents["InviteSchema"];
    inviteUrl: string;
    delivery: OpenApiComponents["InviteDeliverySchema"];
  };
  ResetPasswordBySmsSchema: {
    phone: OpenApiComponents["normalizedCnPhone"];
    code: string;
    newPassword: string;
  };
  RestoreArticleRevisionSchema: {
    version: number;
    authorName?: string;
  };
  RoleSchema: "owner" | "admin" | "editor" | "viewer";
  SendPersonBindingSmsSchema: {
    personId: OpenApiComponents["Uuid"];
    phone: string;
  };
  SendSmsCodeSchema: {
    phone: OpenApiComponents["normalizedCnPhone"];
    purpose?: OpenApiComponents["SmsPurposeSchema"];
  };
  SessionDataSchema: {
    user: OpenApiComponents["AccountSchema"] | null;
  };
  SignInSchema: {
    email: string;
    password: string;
  };
  SignUpSchema: {
    email: string;
    password: string;
    inviteToken?: string;
  };
  SmsPurposeSchema: "login" | "reset_password" | "bind_phone" | "bind_person" | "census_recover";
  SmsSendResultSchema: {
    sent: true;
    cooldownSeconds: number;
    expiresInSeconds: number;
    devCode?: string;
  };
  SmsSignInSchema: {
    phone: OpenApiComponents["normalizedCnPhone"];
    code: string;
    inviteToken?: string;
  };
  SubgraphPayloadSchema: {
    rootPersonId: OpenApiComponents["Uuid"] | null;
    persons: Array<OpenApiComponents["PersonSchema"]>;
    relations: Array<OpenApiComponents["RelationSchema"]>;
    hasMoreAncestors: boolean;
    hasMoreDescendants: boolean;
    parentCounts?: Record<string, number>;
    childCounts?: Record<string, number>;
    generations?: Record<string, number>;
  };
  SubgraphQuerySchema: {
    rootPersonId?: OpenApiComponents["Uuid"];
    lineageId?: OpenApiComponents["Uuid"];
    mode?: "window" | "wufu";
    upDepth?: number;
    downDepth?: number;
    limit?: number;
  };
  SubmitInviteProfileSchema: {
    token: string;
    profile: {
      displayName: string;
      surname?: string | null;
      generationWord?: string | null;
      sex?: "male" | "female" | "unknown";
      birthYear?: number | null;
      birthDate: string;
      birthPlace?: string | null;
      alias?: string | null;
      courtesyName?: string | null;
      artName?: string | null;
      education?: string | null;
      occupation?: string | null;
      currentResidence?: string | null;
      phone?: string | null;
      email?: string | null;
      wechat?: string | null;
      biography?: string | null;
    };
    note?: string | null;
  };
  SubscribedPersonItemSchema: {
    personId: OpenApiComponents["Uuid"];
    lineageId: OpenApiComponents["Uuid"] | null;
    displayName: string;
    generation: number | null;
    isLiving: boolean;
    birthYear: number | null;
    deathYear: number | null;
    createdAt: string;
  };
  TabularRowDiagnosticSchema: {
    rowNumber: number;
    column: string;
    severity: "error" | "warning";
    code: "MISSING_HEADER" | "MISSING_NAME" | "DUPLICATE_CODE" | "AMBIGUOUS_REF" | "UNRESOLVED_REF" | "SELF_REFERENCE" | "PARENT_CYCLE" | "INVALID_DATE" | "INVALID_PHONE";
    message: string;
  };
  TimeBranchSchema: "zi" | "chou" | "yin" | "mao" | "chen" | "si" | "wu" | "wei" | "shen" | "you" | "xu" | "hai";
  TransferOwnerSchema: {
    newOwnerUserId: OpenApiComponents["Uuid"];
  };
  UpdateAccountEmailSchema: {
    email: string;
  };
  UpdateAccountPrivacySchema: {
    profilePrivacy: "public" | "partial" | "private";
  };
  UpdateAccountSchema: {
    name: string;
    profile?: OpenApiComponents["AccountProfileUpdateSchema"];
  };
  UpdateArticleSchema: {
    version: number;
    folderId?: OpenApiComponents["Uuid"] | null;
    seq?: number;
    title?: string;
    subtitle?: string;
    author?: string;
    docType?: "preface" | "rules" | "origin" | "motto" | "biography" | "inscription" | "custom";
    status?: "draft" | "review" | "approved";
    privacy?: "public" | "clan" | "editors";
    contentJson?: OpenApiComponents["ArticleContentJsonSchema"];
    citations?: Array<OpenApiComponents["ArticleCitationSchema"]>;
    wordCount?: number;
  };
  UpdateBookEditionSchema: {
    printStatus?: "none" | "finalized";
    publishToMobile?: boolean;
  };
  UpdateBookSchema: {
    version: number;
    folderId?: OpenApiComponents["Uuid"] | null;
    seq?: number;
    bookName?: string;
    headerName?: string;
    hallName?: string;
    volumeNo?: string;
    editor?: string;
    compilationDate?: string;
    sections?: OpenApiComponents["BookSectionsSchema"];
    publishingMeta?: OpenApiComponents["BookPublishingMetaSchema"];
    startPageNo?: number;
    layoutConfig?: OpenApiComponents["BookLayoutConfigSchema"];
  };
  UpdateCensusTaskSchema: {
    title?: string;
    status?: OpenApiComponents["CensusTaskStatusSchema"];
    expiresAt?: string | null;
    passcode?: string | null;
    fieldConfig?: {
      collectIdCard?: boolean;
    };
  };
  UpdateFamilyAnnouncementSchema: {
    title?: string;
    content?: string;
    isPinned?: boolean;
  };
  UpdateFamilyLayoutConfigSchema: {
    version: number;
    layoutConfig: OpenApiComponents["FamilyLayoutConfigSchema"];
  };
  UpdateFolderSchema: {
    name?: string;
    seq?: number;
  };
  UpdateLineageSchema: {
    name?: string;
    folderId?: OpenApiComponents["Uuid"] | null;
    surname?: string | null;
    hallName?: string | null;
    progenitor?: string | null;
    startGeneration?: number;
    region?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    seq?: number;
    version: number;
  };
  UpdateMemberRoleSchema: {
    role: OpenApiComponents["RoleSchema"];
  };
  UpdatePersonAggregateSchema: {
    version: number;
    person?: OpenApiComponents["PersonScalarPatchSchema"];
    names?: {
      create?: Array<OpenApiComponents["CreatePersonNameSchema"]>;
      update?: Array<OpenApiComponents["PersonAggregateNameUpdateSchema"]>;
      deleteIds?: Array<OpenApiComponents["Uuid"]>;
    };
    relations?: {
      create?: Array<OpenApiComponents["CreateRelationSchema"]>;
      update?: Array<OpenApiComponents["PersonAggregateRelationUpdateSchema"]>;
      deleteIds?: Array<OpenApiComponents["Uuid"]>;
    };
    events?: {
      create?: Array<OpenApiComponents["CreatePersonEventSchema"]>;
      update?: Array<OpenApiComponents["PersonAggregateEventUpdateSchema"]>;
      deleteIds?: Array<OpenApiComponents["Uuid"]>;
    };
    attributes?: {
      create?: Array<OpenApiComponents["CreatePersonAttributeSchema"]>;
      update?: Array<OpenApiComponents["PersonAggregateAttributeUpdateSchema"]>;
      deleteIds?: Array<OpenApiComponents["Uuid"]>;
    };
  };
  UpdatePersonAttributeSchema: {
    label?: string | null;
    value?: string;
    visibility?: "public" | "clan" | "editors_only";
    validPeriod?: OpenApiComponents["GenealogyDateSchema"] | null;
    metadata?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  UpdatePersonEventSchema: {
    type?: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: OpenApiComponents["Uuid"] | null;
    structuredDate?: OpenApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: OpenApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description?: string | null;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  UpdatePersonNameSchema: {
    kind?: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value?: string;
    surname?: string | null;
    label?: string | null;
    isPrimary?: boolean;
  };
  UpdateProjectMemberRoleSchema: {
    role: OpenApiComponents["ProjectCollaboratorRoleSchema"];
  };
  UpdateProjectSchema: {
    name?: string;
    status?: "planning" | "in_progress" | "completed";
    surname?: string | null;
    ancestor?: string | null;
    junwang?: string | null;
    hallName?: string | null;
    generationWords?: OpenApiComponents["GenerationWordsSchema"];
    originText?: string | null;
    description?: string | null;
    projectLevel?: number;
    iconKey?: string | null;
    memberInvitePolicy?: "disabled" | "invite_only" | "delegated_approval";
    version: number;
  };
  UpdateRelationSchema: {
    kind?: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string | null;
    toRoleLabel?: string | null;
    sortOrder?: number | null;
    isPrimary?: boolean;
    note?: string | null;
  };
  VisibleProjectsPayloadSchema: {
    items: Array<OpenApiComponents["ProjectSchema"]>;
  };
  WechatCallbackQuerySchema: {
    code: string;
    state: string;
  };
  WechatDevActionSchema: {
    ticket: string;
    action: "scan" | "confirm";
    nickname?: string;
  };
  WechatMpConfirmSchema: {
    ticket?: string;
    shortCode?: string;
    jsCode: string;
    nickname?: string;
  };
  WechatMpLoginInputSchema: {
    mode: "sms";
    phone: string;
    code: string;
    jsCode?: string;
  } | {
    mode: "password";
    email: string;
    password: string;
    jsCode?: string;
  };
  WechatMpLoginResultSchema: {
    token: string;
    expiresAt: string;
    user: OpenApiComponents["AccountSchema"];
    boundWechat: boolean;
  };
  WechatMpScanSchema: {
    ticket?: string;
    shortCode?: string;
  };
  WechatMpSessionInputSchema: {
    jsCode: string;
  };
  WechatMpSessionResultSchema: {
    bound: boolean;
    token: string | null;
    expiresAt: string | null;
    user: OpenApiComponents["AccountSchema"] | null;
  };
  WechatQrInitSchema: {
    ticket: string;
    mode: OpenApiComponents["WechatQrModeSchema"];
    qrUrl: string;
    qrImageDataUrl?: string;
    shortCode?: string;
    qrFallback?: boolean;
    expiresInSeconds: number;
  };
  WechatQrModeSchema: "live" | "miniprogram" | "dev";
  WechatQrStatusSchema: {
    status: "pending" | "scanned" | "confirmed" | "expired";
    mode: OpenApiComponents["WechatQrModeSchema"];
    auth?: OpenApiComponents["AuthDataSchema"];
  };
  WechatQrTicketParamsSchema: {
    ticket: string;
  };
  normalizedCnPhone: string;
  okOnlySchema: {
    ok: true;
  };
  Account: OpenApiComponents["AccountSchema"];
  Invite: OpenApiComponents["InviteSchema"];
  Project: OpenApiComponents["ProjectSchema"];
  Folder: OpenApiComponents["FolderSchema"];
  Lineage: OpenApiComponents["LineageSchema"];
  Article: OpenApiComponents["ArticleSchema"];
  ArticleRevision: OpenApiComponents["ArticleRevisionSchema"];
  Book: OpenApiComponents["BookSchema"];
  BookEdition: OpenApiComponents["BookEditionSchema"];
  CensusTask: OpenApiComponents["CensusTaskSchema"];
  CensusTaskQr: OpenApiComponents["CensusTaskQrSchema"];
  PersonName: OpenApiComponents["PersonNameSchema"];
  PersonEvent: OpenApiComponents["PersonEventSchema"];
  Person: OpenApiComponents["PersonSchema"];
  Relation: OpenApiComponents["RelationSchema"];
  Projection: OpenApiComponents["ProjectionSchema"];
  ErrorResponse: OpenApiComponents["ErrorResponseSchema"];
  ProjectParams: OpenApiComponents["ProjectIdParamsSchema"];
  FolderParams: OpenApiComponents["FolderIdParamsSchema"];
  LineageParams: OpenApiComponents["LineageIdParamsSchema"];
  ProjectMediaParams: OpenApiComponents["ProjectMediaParamsSchema"];
  ArticleParams: OpenApiComponents["ArticleIdParamsSchema"];
  ArticleRevisionParams: OpenApiComponents["ArticleRevisionIdParamsSchema"];
  BookParams: OpenApiComponents["BookIdParamsSchema"];
  BookEditionParams: OpenApiComponents["BookEditionIdParamsSchema"];
  PersonParams: OpenApiComponents["PersonIdParamsSchema"];
  MemberParams: OpenApiComponents["ProjectMemberParamsSchema"];
  InviteParams: OpenApiComponents["ProjectInviteParamsSchema"];
  PersonNameParams: OpenApiComponents["PersonNameIdParamsSchema"];
  PersonEventParams: OpenApiComponents["PersonEventIdParamsSchema"];
  RelationParams: OpenApiComponents["RelationIdParamsSchema"];
  CensusTaskParams: OpenApiComponents["CensusTaskIdParamsSchema"];
}

export interface OpenApiOperations {
  "/api/health": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        ok: boolean;
        checks: {
          process: "up";
          database: "up" | "down";
        };
      };
    };
  };
  "/api/ready": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        ok: boolean;
        checks: Record<string, "up" | "down">;
        version?: string;
        reason?: string;
      };
    };
  };
  "/api/v1/auth/sign-up": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["SignUpSchema"];
      response: Shared.SchemaOutput<typeof Shared.AuthDataSchema>;
    };
  };
  "/api/v1/auth/sign-in": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["SignInSchema"];
      response: Shared.SchemaOutput<typeof Shared.AuthDataSchema>;
    };
  };
  "/api/v1/auth/sign-out": {
    POST: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        signedOut: true;
      };
    };
  };
  "/api/v1/auth/session": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.SessionDataSchema>;
    };
  };
  "/api/v1/auth/sms/send": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["SendSmsCodeSchema"];
      response: Shared.SchemaOutput<typeof Shared.SmsSendResultSchema>;
    };
  };
  "/api/v1/auth/sms/sign-in": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["SmsSignInSchema"];
      response: Shared.SchemaOutput<typeof Shared.AuthDataSchema>;
    };
  };
  "/api/v1/auth/sms/reset-password": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["ResetPasswordBySmsSchema"];
      response: {
        reset: true;
      };
    };
  };
  "/api/v1/auth/wechat/qr": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["CreateWechatQrSchema"];
      response: Shared.SchemaOutput<typeof Shared.WechatQrInitSchema>;
    };
  };
  "/api/v1/auth/wechat/qr/{ticket}": {
    GET: {
      params: {
        ticket: string;
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.WechatQrStatusSchema>;
    };
  };
  "/api/v1/auth/wechat/dev-action": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["WechatDevActionSchema"];
      response: Shared.SchemaOutput<typeof Shared.WechatQrStatusSchema>;
    };
  };
  "/api/v1/auth/wechat/miniprogram/scan": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["WechatMpScanSchema"];
      response: {
        status: "scanned" | "expired";
        purpose?: "login" | "bind";
        ticket?: string;
      };
    };
  };
  "/api/v1/auth/wechat/miniprogram/confirm": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["WechatMpConfirmSchema"];
      response: {
        status: "confirmed" | "expired";
        purpose?: "login" | "bind";
      };
    };
  };
  "/api/v1/auth/wechat/miniprogram/session": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["WechatMpSessionInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.WechatMpSessionResultSchema>;
    };
  };
  "/api/v1/auth/wechat/miniprogram/login": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["WechatMpLoginInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.WechatMpLoginResultSchema>;
    };
  };
  "/api/v1/account": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
    PATCH: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["UpdateAccountSchema"];
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/account/privacy": {
    PATCH: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["UpdateAccountPrivacySchema"];
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/account/password": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["ChangePasswordSchema"];
      response: {
        changed: true;
      };
    };
  };
  "/api/v1/account/phone": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["BindAccountPhoneSchema"];
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/account/email": {
    PATCH: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["UpdateAccountEmailSchema"];
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/account/wechat/bind": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["BindAccountWechatSchema"];
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/account/wechat": {
    DELETE: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.AccountSchema>;
    };
  };
  "/api/v1/invites/preview": {
    GET: {
      params: undefined;
      query: {
        token: string;
      };
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.InvitePreviewPayloadSchema>;
    };
  };
  "/api/v1/invites/submit-profile": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["SubmitInviteProfileSchema"];
      response: Shared.SchemaOutput<typeof Shared.AcceptInvitePayloadSchema>;
    };
  };
  "/api/v1/invites/self-verify/sms/send": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["InviteSelfVerifySendSmsSchema"];
      response: Shared.SchemaOutput<typeof Shared.InviteSelfVerifySmsSendPayloadSchema>;
    };
  };
  "/api/v1/invites/self-verify/sms/verify": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["InviteSelfVerifyConfirmSchema"];
      response: Shared.SchemaOutput<typeof Shared.InviteSelfVerifyConfirmPayloadSchema>;
    };
  };
  "/api/v1/invites/accept": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["AcceptInviteSchema"];
      response: Shared.SchemaOutput<typeof Shared.AcceptInvitePayloadSchema>;
    };
  };
  "/api/v1/invites/mine": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.MyPendingInviteSchema>>;
      };
    };
  };
  "/api/v1/invites/{inviteId}/accept": {
    POST: {
      params: {
        inviteId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.AcceptInvitePayloadSchema>;
    };
  };
  "/api/v1/projects": {
    GET: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.VisibleProjectsPayloadSchema>;
    };
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["CreateProjectSchema"];
      response: {
        project: Shared.SchemaOutput<typeof Shared.ProjectSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        project: Shared.SchemaOutput<typeof Shared.ProjectSchema>;
      };
    };
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateProjectSchema"];
      response: {
        project: Shared.SchemaOutput<typeof Shared.ProjectSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/stats": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.ProjectStatsSchema>;
    };
  };
  "/api/v1/projects/{projectId}/layout-config": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.FamilyLayoutConfigRecordSchema>;
    };
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateFamilyLayoutConfigSchema"];
      response: Shared.SchemaOutput<typeof Shared.FamilyLayoutConfigRecordSchema>;
    };
  };
  "/api/v1/projects/{projectId}/members": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.ProjectMemberSchema>>;
        myRole: Shared.SchemaOutput<typeof Shared.RoleSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/members/{userId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        userId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateProjectMemberRoleSchema"];
      response: {
        member: Shared.SchemaOutput<typeof Shared.ProjectMemberSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        userId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        removed: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.MyPersonBindingPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/person-binding/self": {
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["AdminBindMemberPersonSchema"];
      response: {
        boundPerson: Shared.SchemaOutput<typeof Shared.BoundPersonSummarySchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.PersonBindingRequestSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreatePersonBindingRequestSchema"];
      response: {
        autoApproved?: boolean;
        boundPerson?: Shared.SchemaOutput<typeof Shared.BoundPersonSummarySchema> | null;
        request?: Shared.SchemaOutput<typeof Shared.MyPendingPersonBindingRequestSchema> | null;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests/sms/send": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["SendPersonBindingSmsSchema"];
      response: Shared.SchemaOutput<typeof Shared.PersonBindingSmsSendPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests/sms/confirm": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ConfirmPersonBindingSmsSchema"];
      response: {
        boundPerson: Shared.SchemaOutput<typeof Shared.BoundPersonSummarySchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests/{requestId}": {
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        withdrawn: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests/{requestId}/approve": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        boundPerson: Shared.SchemaOutput<typeof Shared.BoundPersonSummarySchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-binding-requests/{requestId}/reject": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["RejectPersonBindingRequestSchema"] | null;
      response: {
        rejected: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/members/{userId}/person-binding": {
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        userId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["AdminBindMemberPersonSchema"];
      response: {
        boundPerson: Shared.SchemaOutput<typeof Shared.BoundPersonSummarySchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        userId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        unbound: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/invites": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        cursor?: string;
        limit?: number;
      };
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.InviteSchema>>;
        nextCursor: string | null;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateProjectInviteSchema"];
      response: Shared.SchemaOutput<typeof Shared.CreateInviteResultSchema>;
    };
  };
  "/api/v1/projects/{projectId}/invites/{inviteId}/resend": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        inviteId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.ResendInviteResultSchema>;
    };
  };
  "/api/v1/projects/{projectId}/invites/{inviteId}": {
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        inviteId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        revoked: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/join-requests": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.JoinRequestSchema>>;
      };
    };
  };
  "/api/v1/projects/{projectId}/join-requests/{requestId}/approve": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ApproveJoinRequestSchema"] | null;
      response: {
        approved: true;
        boundPersonId?: string | null;
        createdPersonId?: string | null;
      };
    };
  };
  "/api/v1/projects/{projectId}/join-requests/{requestId}/reject": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        reviewed: true;
        approved: boolean;
      };
    };
  };
  "/api/v1/projects/{projectId}/reminders": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        windowDays?: number;
      };
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.FamilyRemindersOverviewSchema>;
    };
  };
  "/api/v1/projects/{projectId}/reminders/read": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.MarkRemindersReadResponseSchema>;
    };
  };
  "/api/v1/projects/{projectId}/reminder-subscriptions": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.ReminderSubscriptionStatusSchema>;
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["GrantReminderSubscriptionSchema"];
      response: Shared.SchemaOutput<typeof Shared.ReminderSubscriptionStatusSchema>;
    };
  };
  "/api/v1/projects/{projectId}/announcements": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.FamilyAnnouncementSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateFamilyAnnouncementSchema"];
      response: Shared.SchemaOutput<typeof Shared.FamilyAnnouncementSchema>;
    };
  };
  "/api/v1/projects/{projectId}/announcements/{announcementId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        announcementId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateFamilyAnnouncementSchema"];
      response: Shared.SchemaOutput<typeof Shared.FamilyAnnouncementSchema>;
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        announcementId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/person-subscriptions": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.PersonSubscriptionsOverviewSchema>;
    };
  };
  "/api/v1/projects/{projectId}/person-subscriptions/{personId}": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        subscribed: true;
        personId: OpenApiComponents["Uuid"];
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        subscribed: false;
        personId: OpenApiComponents["Uuid"];
      };
    };
  };
  "/api/v1/internal/reminders/dispatch": {
    POST: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        targetDate: string;
        sent: number;
        skipped: number;
        failed: number;
      };
    };
  };
  "/api/v1/projects/{projectId}/delegated-approvals": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.DelegatedApprovalsOverviewSchema>;
    };
  };
  "/api/v1/projects/{projectId}/delegated-approvals/{requestId}/approve": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["DelegatedApproveJoinRequestSchema"];
      response: {
        approved: true;
        boundPersonId: OpenApiComponents["Uuid"];
        displayName: string;
      };
    };
  };
  "/api/v1/projects/{projectId}/delegated-approvals/{requestId}/reject": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        requestId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        rejected: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/media": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        key: string;
        url: string;
        asset?: Shared.SchemaOutput<typeof Shared.MediaAssetSchema>;
      };
    };
  };
  "/api/v1/projects/import-archive": {
    POST: {
      params: undefined;
      query: {
        name?: string;
      };
      body: undefined;
      response: {
        project: Shared.SchemaOutput<typeof Shared.ProjectSchema>;
        stats: {
          lineageCount: number;
          personCount: number;
          relationCount: number;
          eventCount: number;
          articleCount: number;
          portraitsRestored: number;
          galleryRestored: number;
        };
        warnings: Array<string>;
      };
    };
  };
  "/api/v1/projects/{projectId}/media-links": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        targetType: "person" | "person_event" | "person_relation";
        targetId: OpenApiComponents["Uuid"];
      };
      body: undefined;
      response: {
        items: Array<{
          link: Shared.SchemaOutput<typeof Shared.MediaLinkSchema>;
          asset: Shared.SchemaOutput<typeof Shared.MediaAssetSchema>;
        }>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateMediaLinkSchema"];
      response: {
        link: Shared.SchemaOutput<typeof Shared.MediaLinkSchema>;
        avatar?: Shared.SchemaOutput<typeof Shared.DerivedPersonAvatarSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/media-links/{linkId}": {
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        linkId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        avatar?: Shared.SchemaOutput<typeof Shared.DerivedPersonAvatarSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/folders": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        kind?: "lineage" | "article" | "book" | "media";
      };
      body: undefined;
      response: {
        folders: Array<Shared.SchemaOutput<typeof Shared.FolderSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateFolderSchema"];
      response: {
        folder: Shared.SchemaOutput<typeof Shared.FolderSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/folders/{folderId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        folderId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateFolderSchema"];
      response: {
        folder: Shared.SchemaOutput<typeof Shared.FolderSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        folderId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/lineages": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.LineageDirectoryPayloadSchema>;
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateLineageSchema"];
      response: {
        lineage: Shared.SchemaOutput<typeof Shared.LineageSchema>;
        progenitorPerson: Shared.SchemaOutput<typeof Shared.PersonSchema> | null;
      };
    };
  };
  "/api/v1/projects/{projectId}/lineages/{lineageId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        lineageId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateLineageSchema"];
      response: {
        lineage: Shared.SchemaOutput<typeof Shared.LineageSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        lineageId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/lineages/{lineageId}/graph": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        lineageId: OpenApiComponents["Uuid"];
      };
      query: {
        includeDetails?: "true" | "false";
      };
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.LineageGraphPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/preview-gedcom": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["PreviewGedcomSchema"];
      response: Shared.SchemaOutput<typeof Shared.PreviewGedcomPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/import-gedcom": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ImportGedcomSchema"];
      response: Shared.SchemaOutput<typeof Shared.ImportGedcomPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/{lineageId}/import-gedcom": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        lineageId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ImportGedcomSchema"];
      response: Shared.SchemaOutput<typeof Shared.ImportGedcomPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/{lineageId}/merge-gedcom": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        lineageId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["MergeGedcomSchema"];
      response: Shared.SchemaOutput<typeof Shared.ImportGedcomPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/import-excel/preview": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["PreviewExcelLineageSchema"];
      response: Shared.SchemaOutput<typeof Shared.PreviewExcelLineagePayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/lineages/import-excel/commit": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CommitExcelLineageSchema"];
      response: Shared.SchemaOutput<typeof Shared.ImportGedcomPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/persons": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreatePersonSchema"];
      response: {
        person: Shared.SchemaOutput<typeof Shared.PersonSchema>;
      };
    };
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        cursor?: string;
        limit?: number;
        lineageId?: OpenApiComponents["Uuid"];
        q?: string;
      };
      body: undefined;
      response: {
        persons: Array<Shared.SchemaOutput<typeof Shared.PersonSchema>>;
        nextCursor: string | null;
      };
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        person: Shared.SchemaOutput<typeof Shared.PersonSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: void;
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/children/reorder": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ReorderPersonChildrenSchema"];
      response: {
        updatedCount: number;
      };
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/aggregate": {
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdatePersonAggregateSchema"];
      response: Shared.SchemaOutput<typeof Shared.PersonAggregatePayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/relatives": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateRelativeSchema"];
      response: Shared.SchemaOutput<typeof Shared.CreateRelativePayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/names": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreatePersonNameSchema"];
      response: {
        name: Shared.SchemaOutput<typeof Shared.PersonNameSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/names/{nameId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        nameId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdatePersonNameSchema"];
      response: {
        name: Shared.SchemaOutput<typeof Shared.PersonNameSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        nameId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: void;
    };
  };
  "/api/v1/projects/{projectId}/relations": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateRelationSchema"];
      response: {
        relation: Shared.SchemaOutput<typeof Shared.RelationSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/relations/{relationId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        relationId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateRelationSchema"];
      response: {
        relation: Shared.SchemaOutput<typeof Shared.RelationSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        relationId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: void;
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/events": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreatePersonEventSchema"];
      response: {
        event: Shared.SchemaOutput<typeof Shared.PersonEventSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/events/{eventId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        eventId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdatePersonEventSchema"];
      response: {
        event: Shared.SchemaOutput<typeof Shared.PersonEventSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        eventId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: void;
    };
  };
  "/api/v1/projects/{projectId}/subgraph": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        rootPersonId?: OpenApiComponents["Uuid"];
        lineageId?: OpenApiComponents["Uuid"];
        mode?: "window" | "wufu";
        upDepth?: number;
        downDepth?: number;
        limit?: number;
      };
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.SubgraphPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/attributes": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreatePersonAttributeSchema"];
      response: {
        attribute: Shared.SchemaOutput<typeof Shared.PersonAttributeSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/attributes/{attributeId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        attributeId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdatePersonAttributeSchema"];
      response: {
        attribute: Shared.SchemaOutput<typeof Shared.PersonAttributeSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
        attributeId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: void;
    };
  };
  "/api/v1/projects/{projectId}/persons/{personId}/media": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        personId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        items: Array<Shared.SchemaOutput<typeof Shared.MediaLinkItemSchema>>;
      };
    };
  };
  "/api/v1/projects/{projectId}/articles": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        personId?: OpenApiComponents["Uuid"];
        lineageId?: OpenApiComponents["Uuid"];
      };
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.ArticlesDirectoryPayloadSchema>;
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateArticleSchema"];
      response: {
        article: Shared.SchemaOutput<typeof Shared.ArticleSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/articles/{articleId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        article: Shared.SchemaOutput<typeof Shared.ArticleSchema>;
      };
    };
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateArticleSchema"];
      response: {
        article: Shared.SchemaOutput<typeof Shared.ArticleSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/articles/{articleId}/duplicate": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        article: Shared.SchemaOutput<typeof Shared.ArticleSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/articles/{articleId}/revisions": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        revisions: Array<Shared.SchemaOutput<typeof Shared.ArticleRevisionSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateArticleRevisionSchema"];
      response: {
        revision: Shared.SchemaOutput<typeof Shared.ArticleRevisionSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/articles/{articleId}/revisions/{revisionId}/restore": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        articleId: OpenApiComponents["Uuid"];
        revisionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["RestoreArticleRevisionSchema"];
      response: {
        article: Shared.SchemaOutput<typeof Shared.ArticleSchema>;
        revision: Shared.SchemaOutput<typeof Shared.ArticleRevisionSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/article-assets": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.ArticleMediaLibraryPayloadSchema>;
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.MediaUploadPayloadSchema>;
    };
  };
  "/api/v1/projects/{projectId}/article-assets/{assetId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        assetId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: {
        folderId?: OpenApiComponents["Uuid"] | null;
        title?: string | null;
      };
      response: {
        asset: Shared.SchemaOutput<typeof Shared.MediaAssetSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        assetId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        id: OpenApiComponents["Uuid"];
      };
    };
  };
  "/api/v1/projects/{projectId}/books": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        publishedOnly?: "0" | "1" | "true" | "false";
      };
      body: undefined;
      response: {
        books: Array<Shared.SchemaOutput<typeof Shared.BookSchema>>;
        folders: Array<Shared.SchemaOutput<typeof Shared.FolderSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateBookSchema"];
      response: {
        book: Shared.SchemaOutput<typeof Shared.BookSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/reorder": {
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ReorderBooksSchema"];
      response: {
        books: Array<Shared.SchemaOutput<typeof Shared.BookSchema>>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        book: Shared.SchemaOutput<typeof Shared.BookSchema>;
      };
    };
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateBookSchema"];
      response: {
        book: Shared.SchemaOutput<typeof Shared.BookSchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/qrcode": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.BookQrCodeResponseSchema>;
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/duplicate": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        book: Shared.SchemaOutput<typeof Shared.BookSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/editions": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: {
        publishedOnly?: "0" | "1" | "true" | "false";
      };
      body: undefined;
      response: {
        editions: Array<Shared.SchemaOutput<typeof Shared.BookEditionSummarySchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateBookEditionSchema"];
      response: {
        edition: Shared.SchemaOutput<typeof Shared.BookEditionSummarySchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        edition: Shared.SchemaOutput<typeof Shared.BookEditionSchema>;
      };
    };
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateBookEditionSchema"];
      response: {
        edition: Shared.SchemaOutput<typeof Shared.BookEditionSummarySchema>;
      };
    };
    DELETE: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        deleted: true;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/pdf": {
    PUT: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        edition: Shared.SchemaOutput<typeof Shared.BookEditionSummarySchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/print-jobs": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateBookPrintJobSchema"];
      response: {
        job: Shared.SchemaOutput<typeof Shared.BookPrintJobSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/books/{bookId}/editions/{editionId}/print-jobs/{jobId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        bookId: OpenApiComponents["Uuid"];
        editionId: OpenApiComponents["Uuid"];
        jobId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        job: Shared.SchemaOutput<typeof Shared.BookPrintJobSchema>;
      };
    };
  };
  "/api/media": {
    POST: {
      params: undefined;
      query: undefined;
      body: undefined;
      response: {
        ok: true;
        key: string;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/tasks": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        tasks: Array<Shared.SchemaOutput<typeof Shared.CensusTaskSchema>>;
      };
    };
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["CreateCensusTaskSchema"];
      response: {
        task: Shared.SchemaOutput<typeof Shared.CensusTaskSchema>;
        qr: Shared.SchemaOutput<typeof Shared.CensusTaskQrSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/tasks/{taskId}": {
    PATCH: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        taskId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["UpdateCensusTaskSchema"];
      response: {
        task: Shared.SchemaOutput<typeof Shared.CensusTaskSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/tasks/{taskId}/qr": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        taskId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        qr: Shared.SchemaOutput<typeof Shared.CensusTaskQrSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/pending-count": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: Shared.SchemaOutput<typeof Shared.CensusPendingCountSchema>;
    };
  };
  "/api/v1/projects/{projectId}/census/submissions": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
      };
      query: {
        taskId?: OpenApiComponents["Uuid"];
        status?: "pending" | "approved" | "rejected" | "withdrawn";
      };
      body: undefined;
      response: {
        submissions: Array<Shared.SchemaOutput<typeof Shared.CensusSubmissionSummarySchema>>;
        pendingTotal: number;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/submissions/{submissionId}": {
    GET: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        submissionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: undefined;
      response: {
        submission: Shared.SchemaOutput<typeof Shared.CensusSubmissionDetailSchema>;
      };
    };
  };
  "/api/v1/projects/{projectId}/census/submissions/{submissionId}/approve": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        submissionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["ApproveCensusSubmissionInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.ApproveCensusSubmissionResultSchema>;
    };
  };
  "/api/v1/projects/{projectId}/census/submissions/{submissionId}/reject": {
    POST: {
      params: {
        projectId: OpenApiComponents["Uuid"];
        submissionId: OpenApiComponents["Uuid"];
      };
      query: undefined;
      body: OpenApiComponents["RejectCensusSubmissionInputSchema"];
      response: {
        submissionId: OpenApiComponents["Uuid"];
        status: "rejected";
        rejectReason: string;
        reviewedAt: string;
      };
    };
  };
  "/api/v1/census/mp/session": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusSessionInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.MpCensusSessionSchema>;
    };
  };
  "/api/v1/census/mp/inspect": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusInspectInputSchema"];
      response: {
        task: Shared.SchemaOutput<typeof Shared.MpCensusTaskPublicSummarySchema>;
      };
    };
  };
  "/api/v1/census/mp/submissions": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusSubmitInputSchema"];
      response: {
        submission: Shared.SchemaOutput<typeof Shared.MpCensusSubmissionReceiptSchema>;
      };
    };
  };
  "/api/v1/census/mp/my-submissions": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusMyListInputSchema"];
      response: {
        submissions: Array<Shared.SchemaOutput<typeof Shared.MpCensusMySubmissionSchema>>;
      };
    };
  };
  "/api/v1/census/mp/my-submissions/update": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusMyUpdateInputSchema"];
      response: {
        submission: Shared.SchemaOutput<typeof Shared.MpCensusSubmissionReceiptSchema>;
      };
    };
  };
  "/api/v1/census/mp/my-submissions/withdraw": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusMyWithdrawInputSchema"];
      response: {
        submission: Shared.SchemaOutput<typeof Shared.MpCensusMyWithdrawResultSchema>;
      };
    };
  };
  "/api/v1/census/mp/avatar-upload": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusAvatarUploadInputSchema"];
      response: {
        avatar: Shared.SchemaOutput<typeof Shared.MpCensusAvatarUploadResultSchema>;
      };
    };
  };
  "/api/v1/census/mp/avatar-preview": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["MpCensusAvatarPreviewInputSchema"];
      response: {
        avatar: Shared.SchemaOutput<typeof Shared.MpCensusAvatarPreviewResultSchema>;
      };
    };
  };
  "/api/v1/census/h5/session": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["H5CensusSessionInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.H5CensusSessionSchema>;
    };
  };
  "/api/v1/census/h5/recover/send-code": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["H5CensusRecoverSendCodeInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.SmsSendResultSchema>;
    };
  };
  "/api/v1/census/h5/recover/verify": {
    POST: {
      params: undefined;
      query: undefined;
      body: OpenApiComponents["H5CensusRecoverVerifyInputSchema"];
      response: Shared.SchemaOutput<typeof Shared.H5CensusRecoverVerifyResultSchema>;
    };
  };
}

export type OpenApiPath = keyof OpenApiOperations;

export type OpenApiMethodForPath<P extends OpenApiPath> =
  keyof OpenApiOperations[P] & string;

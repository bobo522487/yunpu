/**
 * 云谱小程序契约派生具名操作模块类型声明（ADR-0120 / ADR-0169）。
 * 独立自包含、零外部依赖，由 `pnpm clients:gen` 生成，禁止手改。
 */

export interface MiniProgramGetOptions {
  fresh?: boolean;
}

export interface MiniProgramOptionalGetOptions extends MiniProgramGetOptions {
  token?: string;
}

export interface MiniProgramApiTransport {
  get(path: string, query?: Record<string, unknown>, opts?: MiniProgramGetOptions): Promise<any>;
  optionalGet(path: string, query?: Record<string, unknown>, opts?: MiniProgramOptionalGetOptions): Promise<any>;
  mutate(method: string, path: string, body?: unknown): Promise<any>;
  isFresh?(path: string, query?: Record<string, unknown>): boolean;
}

export interface ApiComponents {
  AcceptInvitePayloadSchema: {
    status: "accepted" | "already_member" | "pending_approval";
    projectId: ApiComponents["Uuid"];
    projectName?: string | null;
    role?: "owner" | "admin" | "editor" | "viewer";
    joinRequestId?: ApiComponents["Uuid"] | null;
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
    id: ApiComponents["Uuid"];
    email: string;
    name: string;
    phoneNumber?: string | null;
    wechatBound?: boolean;
    hasPassword?: boolean;
    profile?: ApiComponents["AccountProfileSchema"] | null;
    profilePrivacy?: "public" | "partial" | "private";
  };
  AdminBindMemberPersonSchema: {
    personId: ApiComponents["Uuid"];
  };
  ApproveJoinRequestSchema: {
    mode?: "approve_only" | "bind_existing" | "create_person";
    personId?: ApiComponents["Uuid"];
    lineageId?: ApiComponents["Uuid"];
    relativePersonId?: ApiComponents["Uuid"];
    relativeRole?: "father" | "mother" | "spouse";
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
  BookBiographyItemConfigSchema: {
    key: "rank" | "zi" | "hao" | "generation_word" | "title" | "common_name" | "other_names" | "birth_date" | "birth_place" | "education" | "career" | "residence" | "death_date" | "age" | "posthumous" | "burial_place" | "cremation" | "reburial" | "spouses" | "children" | "other_facts";
    enabled: boolean;
    prefix?: string;
    suffix?: string;
    separator?: "auto" | "space" | "newline" | "none";
    newline?: boolean;
    space?: boolean;
    bold?: boolean;
    format?: ApiComponents["BookBiographyItemFormatSchema"];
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
    member?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
    spouse?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
    maleMember?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
    femaleMember?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
    maleSpouse?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
    femaleSpouse?: Array<ApiComponents["BookBiographyItemConfigSchema"]>;
  };
  BookCoverPatternSchema: "none" | "pattern_1" | "pattern_2" | "pattern_3" | "pattern_4";
  BookCoverTitleSlipStyleSchema: "white" | "gold";
  BookCustomPageMarginsSchema: {
    topMm: number;
    bottomMm: number;
    leftMm: number;
    rightMm: number;
  };
  BookEditionSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
    editionSeq?: number;
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    pageCount: number;
    memberCount: number;
    wordCount: number;
    printStatus: "none" | "finalized";
    publishedAt: ApiComponents["IsoDateTime"] | null;
    contentHash?: string | null;
    hasPdf?: boolean;
    hasPrintPdf?: boolean;
    layoutSnapshot: ApiComponents["BookLayoutConfigSchema"];
    createdAt: ApiComponents["IsoDateTime"];
    pages: Array<ApiComponents["CompiledPageSchema"]>;
  };
  BookEditionSummarySchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
    editionSeq?: number;
    bindingStyle: "thread" | "hardcover";
    lineageStyle: "euler" | "su" | "modern_double";
    paperSize: "thread_185x290" | "d16_210x285" | "k16_185x260";
    pageCount: number;
    memberCount: number;
    wordCount: number;
    printStatus: "none" | "finalized";
    publishedAt: ApiComponents["IsoDateTime"] | null;
    contentHash?: string | null;
    hasPdf?: boolean;
    hasPrintPdf?: boolean;
    layoutSnapshot: ApiComponents["BookLayoutConfigSchema"];
    createdAt: ApiComponents["IsoDateTime"];
  };
  BookFontStyleSchema: "normal" | "italic";
  BookFontWeightSchema: "normal" | "bold";
  BookFrontMatterStyleSchema: "none" | "pine_gold" | "indigo_gold" | "ochre_ivory" | "cinnabar_gold" | "traditional" | "song_landscape" | "palace_dragon" | "modern";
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
    coverPattern?: ApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: ApiComponents["BookCoverTitleSlipStyleSchema"];
    publishingMeta?: ApiComponents["BookPublishingMetaSchema"];
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: ApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: ApiComponents["BookTocTypographySchema"];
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
    biographyTemplate?: ApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: ApiComponents["BookPageMarginsSchema"];
    customPageMargins?: ApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: ApiComponents["BookProseTypographySchema"];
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
    tocLevels?: ApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: ApiComponents["BookTocTypographySchema"];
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
    biographyTemplate?: ApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: ApiComponents["BookPageMarginsSchema"];
    customPageMargins?: ApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: ApiComponents["BookProseTypographySchema"];
  };
  BookPageMarginsSchema: {
    topMm: number;
    bottomMm: number;
    spineMm: number;
    foreEdgeMm: number;
  };
  BookPageTemplatesSchema: {
    cover?: ApiComponents["BookFrontMatterStyleSchema"];
    title?: ApiComponents["BookFrontMatterStyleSchema"];
    cover_inside?: "none" | "cover_inside";
    back_cover_inside?: "none" | "back_cover_inside";
  };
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
    modern_horizontal?: ApiComponents["BookPresetProfileSchema"];
    euler_vertical?: ApiComponents["BookPresetProfileSchema"];
    euler_horizontal?: ApiComponents["BookPresetProfileSchema"];
    su_vertical?: ApiComponents["BookPresetProfileSchema"];
    su_horizontal?: ApiComponents["BookPresetProfileSchema"];
  };
  BookProseTextStyleSchema: {
    fontFamily: "song" | "hei" | "zhaohua" | "kinghwa" | "kai" | "fangsong";
    fontSizePt: number;
  };
  BookProseTypographySchema: {
    body?: ApiComponents["BookProseTextStyleSchema"];
    h1?: ApiComponents["BookProseTextStyleSchema"];
    h2?: ApiComponents["BookProseTextStyleSchema"];
    h3?: ApiComponents["BookProseTextStyleSchema"];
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
    coverPattern?: ApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: ApiComponents["BookCoverTitleSlipStyleSchema"];
    volumeTitle?: string;
    customPageBgModes?: ApiComponents["FrontMatterBgModesSchema"];
    customPageImages?: ApiComponents["FrontMatterBgImagesSchema"];
    customPageBackgroundColors?: ApiComponents["FrontMatterBgColorsSchema"];
    customPageDirections?: ApiComponents["FrontMatterPageDirectionsSchema"];
    customPageWidgets?: ApiComponents["FrontMatterPageWidgetsSchema"];
    coverInsideText?: string;
    backCoverInsideText?: string;
    bookFormat?: string;
    printSheets?: string;
    printRun?: string;
    issueDate?: string;
    hiddenFields?: Array<string>;
    pageTemplates?: ApiComponents["BookPageTemplatesSchema"];
    fieldStyles?: Record<string, ApiComponents["FrontMatterFieldTypographySchema"]>;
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
    layoutOverride?: ApiComponents["BookLayoutOverrideSchema"];
  };
  BookSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    folderId: ApiComponents["Uuid"] | null;
    bookName: string;
    headerName: string;
    hallName: string;
    volumeNo: string;
    editor: string;
    compilationDate: string;
    sections: ApiComponents["BookSectionsSchema"];
    publishingMeta?: ApiComponents["BookPublishingMetaSchema"];
    startPageNo?: number;
    layoutConfig: ApiComponents["BookLayoutConfigSchema"];
    seq: number;
    version: number;
    latestPublishedEditionId?: ApiComponents["Uuid"] | null;
    latestPublishedHasPdf?: boolean;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  BookSectionsSchema: {
    preface: ApiComponents["CatalogSectionStateSchema"];
    body: ApiComponents["CatalogSectionStateSchema"];
    lineage: ApiComponents["CatalogSectionStateSchema"];
    appendix: ApiComponents["CatalogSectionStateSchema"];
    volumes?: Array<ApiComponents["CatalogVolumeSchema"]>;
    enabledFixedPages?: Array<ApiComponents["FixedBookPageKeySchema"]>;
    fixedLabels?: Record<string, string>;
    fixedInToc?: Record<string, boolean>;
    disabledFixedSubPages?: Array<ApiComponents["FixedBookSubPageKeySchema"]>;
    topLevelOrder?: Array<string>;
    freeformCatalog?: boolean;
  };
  BookTextAlignSchema: "left" | "center" | "right";
  BookTocLevelConfigSchema: {
    visible?: boolean;
    indentMm?: number;
  };
  BookTocLevelsConfigSchema: {
    level1?: ApiComponents["BookTocLevelConfigSchema"];
    level2?: ApiComponents["BookTocLevelConfigSchema"];
    level3?: ApiComponents["BookTocLevelConfigSchema"];
  };
  BookTocTypographySchema: {
    title?: ApiComponents["BookProseTextStyleSchema"];
    chapter?: ApiComponents["BookProseTextStyleSchema"];
    entry?: ApiComponents["BookProseTextStyleSchema"];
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
    items?: Array<ApiComponents["BookWidgetTimelineItemSchema"]>;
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
    textAlign?: ApiComponents["BookTextAlignSchema"];
    fontWeight?: ApiComponents["BookFontWeightSchema"];
    fontStyle?: ApiComponents["BookFontStyleSchema"];
    letterSpacing?: number;
    imageUrl?: string;
    imageFit?: ApiComponents["BookImageFitModeSchema"];
  };
  BookWidgetTimelineItemSchema: {
    id: string;
    year: string;
    title: string;
    description?: string;
  };
  BoundPersonSummarySchema: {
    personId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"];
    lineageName?: string | null;
    displayName: string;
    verificationMethod?: "direct" | "sms_phone";
  };
  CalendarDatePointSchema: {
    calendar: "gregorian";
    precision: ApiComponents["DatePrecisionSchema"];
    date: ApiComponents["GregorianIsoDateSchema"];
  } | {
    calendar: "lunar";
    precision: ApiComponents["DatePrecisionSchema"];
    date?: ApiComponents["GregorianIsoDateSchema"] | null;
    lunar: ApiComponents["LunarPartsSchema"];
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
    layoutOverride?: ApiComponents["ArticleLayoutOverrideSchema"];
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
    widgets: Array<ApiComponents["BookWidgetInstanceSchema"]>;
  };
  CatalogChapterNodeSchema: {
    id: string;
    nodeType: "chapter";
    title: string;
    collapsed?: boolean;
    inToc?: boolean;
    pageBreakBefore?: boolean;
    children: Array<ApiComponents["CatalogLeafNodeSchema"]>;
  };
  CatalogLeafNodeSchema: ApiComponents["CatalogArticleNodeSchema"] | ApiComponents["CatalogLineageNodeSchema"] | ApiComponents["CatalogSystemNodeSchema"] | ApiComponents["CatalogCanvasPageNodeSchema"];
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
    indexConfig: ApiComponents["LineageSubTableConfigSchema"];
    diaoxianConfig: ApiComponents["LineageSubTableConfigSchema"];
    shixiConfig: ApiComponents["LineageSubTableConfigSchema"];
  };
  CatalogNodeSchema: ApiComponents["CatalogChapterNodeSchema"] | ApiComponents["CatalogArticleNodeSchema"] | ApiComponents["CatalogLineageNodeSchema"] | ApiComponents["CatalogSystemNodeSchema"] | ApiComponents["CatalogCanvasPageNodeSchema"];
  CatalogSectionStateSchema: {
    code: "preface" | "body" | "lineage" | "appendix";
    label: string;
    hint: string;
    collapsed: boolean;
    items: Array<ApiComponents["CatalogNodeSchema"]>;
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
    items: Array<ApiComponents["CatalogNodeSchema"]>;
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
  CreateFamilyAnnouncementSchema: {
    title: string;
    content: string;
    isPinned?: boolean;
    notifyWechat?: boolean;
  };
  CreateInviteResultSchema: {
    outcome: "added_member" | "already_member" | "invited";
    projectMember?: ApiComponents["ProjectMemberSchema"];
    invite?: ApiComponents["InviteSchema"];
    inviteUrl?: string;
    delivery?: ApiComponents["InviteDeliverySchema"];
  };
  CreatePersonAttributeSchema: {
    kind: "phone" | "wechat" | "email" | "address" | "custom";
    label?: string;
    value: string;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    validPeriod?: ApiComponents["GenealogyDateSchema"] | null;
    metadata?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  CreatePersonBindingRequestSchema: {
    personId: ApiComponents["Uuid"];
    contactPhone?: string;
    verificationNote?: string;
  };
  CreatePersonEventSchema: {
    type: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: ApiComponents["Uuid"] | null;
    structuredDate?: ApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: ApiComponents["GenealogyPlaceSchema"] | null;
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
    lineageId?: ApiComponents["Uuid"];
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
    phone?: ApiComponents["normalizedCnPhone"];
    role?: ApiComponents["ProjectInviteRoleSchema"];
    maxUses?: number | null;
    expiresInHours?: number;
    requireApproval?: boolean;
  };
  CreateRelationSchema: {
    fromPersonId: ApiComponents["Uuid"];
    toPersonId: ApiComponents["Uuid"];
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
    relationId?: ApiComponents["Uuid"] | null;
    structuredDate?: ApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: ApiComponents["GenealogyPlaceSchema"] | null;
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
    person: ApiComponents["PersonSchema"];
    companionPerson: ApiComponents["PersonSchema"] | null;
    relations: Array<ApiComponents["RelationSchema"]>;
    anchorEvents: Array<ApiComponents["PersonEventSchema"]>;
  };
  CreateRelativeRelationSchema: {
    otherPersonId?: ApiComponents["Uuid"];
    direction: "new_to_other" | "other_to_new";
    kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string;
    toRoleLabel?: string;
    sortOrder?: number;
    note?: string;
  };
  CreateRelativeSchema: {
    anchorPersonId: ApiComponents["Uuid"];
    person: ApiComponents["CreatePersonSchema"];
    names?: Array<ApiComponents["CreatePersonNameSchema"]>;
    events?: Array<ApiComponents["CreateRelativeEventSchema"]>;
    relations: Array<ApiComponents["CreateRelativeRelationSchema"]>;
    anchorEvents?: Array<ApiComponents["CreateRelativeEventSchema"]>;
    companion?: {
      person: ApiComponents["CreatePersonSchema"];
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
    branch: ApiComponents["TimeBranchSchema"];
    subPeriod?: "early" | "late";
  } | {
    type: "clock";
    hour: number;
    minute: number;
  };
  DelegatedApprovalsOverviewSchema: {
    policy: "disabled" | "invite_only" | "delegated_approval";
    canApprove: boolean;
    unboundRelatives: Array<ApiComponents["DelegatedUnboundRelativeSchema"]>;
    pendingRequests: Array<ApiComponents["DelegatedPendingJoinRequestSchema"]>;
  };
  DelegatedApproveJoinRequestSchema: {
    personId: ApiComponents["Uuid"];
  };
  DelegatedPendingJoinRequestSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    inviteId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
    userName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "approved" | "rejected";
    note: string | null;
    applicantProfile: ApiComponents["JoinRequestApplicantProfileSchema"] | null;
    createdAt: ApiComponents["IsoDateTime"];
  };
  DelegatedUnboundRelativeSchema: {
    personId: ApiComponents["Uuid"];
    displayName: string;
    sex: "male" | "female" | "unknown" | "other";
    generation: number | null;
    lineageId: ApiComponents["Uuid"];
    lineageName: string | null;
    relationLabel: string;
  };
  FamilyActivitySchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    type: "book_published" | "article_published" | "newborn_added" | "person_added" | "member_joined" | "gedcom_imported";
    lineageId: ApiComponents["Uuid"] | null;
    targetPersonId: ApiComponents["Uuid"] | null;
    targetBookId: ApiComponents["Uuid"] | null;
    targetEditionId: ApiComponents["Uuid"] | null;
    title: string;
    summary: string;
    createdAt: string;
  };
  FamilyAnnouncementSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    title: string;
    content: string;
    isPinned: boolean;
    createdBy: ApiComponents["Uuid"];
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
    personId: ApiComponents["Uuid"] | null;
    personName: string | null;
    lineageId: ApiComponents["Uuid"] | null;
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
    customPageBgModes?: ApiComponents["FrontMatterBgModesSchema"];
    customPageImages?: ApiComponents["FrontMatterBgImagesSchema"];
    customPageBackgroundColors?: ApiComponents["FrontMatterBgColorsSchema"];
    customPageDirections?: ApiComponents["FrontMatterPageDirectionsSchema"];
    customPageWidgets?: ApiComponents["FrontMatterPageWidgetsSchema"];
    showCopyrightQr?: boolean;
    copyrightQrImageUrl?: string;
    hiddenFields?: Array<string>;
  };
  FamilyLayoutConfigRecordSchema: {
    projectId: ApiComponents["Uuid"];
    layoutConfig: ApiComponents["FamilyLayoutConfigSchema"];
    version: number;
    updatedAt: ApiComponents["IsoDateTime"];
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
    coverPattern?: ApiComponents["BookCoverPatternSchema"];
    coverTitleSlipStyle?: ApiComponents["BookCoverTitleSlipStyleSchema"];
    openDirection?: "right" | "left";
    showToc?: boolean;
    tocStyle?: "vertical" | "horizontal";
    tocPageNumberStyle?: "arabic" | "chinese_circle" | "chinese_zero";
    tocShowPageNumbers?: boolean;
    tocLeaderStyle?: "none" | "dotted" | "dashed" | "solid";
    tocLevels?: ApiComponents["BookTocLevelsConfigSchema"];
    tocTypography?: ApiComponents["BookTocTypographySchema"];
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
    biographyTemplate?: ApiComponents["BookBiographyTemplateSchema"];
    pageMarginsMm?: ApiComponents["BookPageMarginsSchema"];
    customPageMargins?: ApiComponents["BookCustomPageMarginsSchema"];
    proseTypography?: ApiComponents["BookProseTypographySchema"];
    pageTemplates?: ApiComponents["BookPageTemplatesSchema"];
    frontMatterFieldStyles?: Record<string, ApiComponents["FrontMatterFieldTypographySchema"]>;
    frontMatterDefaults?: ApiComponents["FamilyFrontMatterDefaultsSchema"];
    presetProfiles?: ApiComponents["BookPresetProfilesMapSchema"];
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
    calendarEvents: Array<ApiComponents["FamilyCalendarEventSchema"]>;
    activities: Array<ApiComponents["FamilyActivitySchema"]>;
    announcements: Array<ApiComponents["FamilyAnnouncementSchema"]>;
    latestUpdates: Array<ApiComponents["LatestUpdateItemSchema"]>;
    subscribedPersonIds: Array<ApiComponents["Uuid"]>;
    highlight: ApiComponents["FamilyReminderHighlightSchema"] | null;
    unreadCount?: number;
    lastReadAt?: string | null;
  };
  FixedBookPageKeySchema: "cover" | "title_page" | "toc" | "index" | "back_cover";
  FixedBookSubPageKeySchema: "cover" | "cover_inside" | "title_page" | "copyright" | "back_cover_inside" | "back_cover";
  FolderSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    kind: "lineage" | "article" | "book" | "media";
    name: string;
    seq: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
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
  FrontMatterFieldTypographySchema: {
    fontFamily?: ApiComponents["FrontMatterFontFamilySchema"];
    fontSize?: number;
    letterSpacing?: number;
    color?: string;
    textAlign?: ApiComponents["BookTextAlignSchema"];
    fontWeight?: ApiComponents["BookFontWeightSchema"];
    fontStyle?: ApiComponents["BookFontStyleSchema"];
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
    cover?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
    cover_inside?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
    back_cover_inside?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
    back_cover?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
    title_page?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
    copyright?: Array<ApiComponents["BookWidgetInstanceSchema"]>;
  };
  GenealogyDateSchema: {
    schemaVersion: 2;
    kind: "date";
    qualifier: ApiComponents["DateQualifierSchema"];
    precision: ApiComponents["DatePrecisionSchema"];
    phrase?: string | null;
    time?: ApiComponents["DateTimeValueSchema"] | null;
    calendar: "gregorian";
    date: ApiComponents["GregorianIsoDateSchema"];
  } | {
    schemaVersion: 2;
    kind: "date";
    qualifier: ApiComponents["DateQualifierSchema"];
    precision: ApiComponents["DatePrecisionSchema"];
    phrase?: string | null;
    time?: ApiComponents["DateTimeValueSchema"] | null;
    calendar: "lunar";
    date?: ApiComponents["GregorianIsoDateSchema"] | null;
    lunar: ApiComponents["LunarPartsSchema"];
  } | {
    schemaVersion: 2;
    kind: "range";
    start: ApiComponents["CalendarDatePointSchema"];
    end?: ApiComponents["CalendarDatePointSchema"] | null;
    phrase?: string | null;
    time?: ApiComponents["DateTimeValueSchema"] | null;
  } | {
    schemaVersion: 2;
    kind: "phrase";
    phrase: string;
    calendarHint?: ApiComponents["CalendarTypeSchema"] | null;
    time?: ApiComponents["DateTimeValueSchema"] | null;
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
  InviteDeliverySchema: {
    channel: "sms" | "email" | "link";
    sent: boolean;
  };
  InvitePreviewPayloadSchema: {
    projectId: ApiComponents["Uuid"];
    projectName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    kind: "targeted" | "link";
    requireApproval: boolean;
    status: "pending" | "accepted" | "revoked";
    expiresAt: ApiComponents["IsoDateTime"];
    isExpired: boolean;
    isExhausted: boolean;
    alreadyMember: boolean;
    joinRequestId: ApiComponents["Uuid"] | null;
    joinRequestStatus: "pending" | "approved" | "rejected" | null;
    applicantProfile: ApiComponents["JoinRequestApplicantProfileSchema"] | null;
    inviterDisplayName?: string | null;
  };
  InviteSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    kind: "targeted" | "link";
    email: string | null;
    phone: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "accepted" | "revoked";
    maxUses: number | null;
    usedCount: number;
    requireApproval: boolean;
    lastSentAt: ApiComponents["IsoDateTime"] | null;
    expiresAt: ApiComponents["IsoDateTime"];
    createdAt: ApiComponents["IsoDateTime"];
  };
  InviteSelfVerifyConfirmPayloadSchema: {
    status: "verified";
    projectId: ApiComponents["Uuid"];
    projectName: string;
    role: "owner" | "admin" | "editor" | "viewer";
    personId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"];
    displayName: string;
    joinRequestId: ApiComponents["Uuid"] | null;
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
  IsoDateTime: string;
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
    userId: ApiComponents["Uuid"];
    userName: string;
    role: "owner" | "admin" | "editor" | "viewer" | null;
    personId: ApiComponents["Uuid"] | null;
    personName: string | null;
    generation: number | null;
    lineageName: string | null;
  };
  JoinRequestSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    projectName?: string | null;
    inviteId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
    userName: string;
    userEmail: string;
    userPhone: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    status: "pending" | "approved" | "rejected";
    note: string | null;
    applicantProfile?: ApiComponents["JoinRequestApplicantProfileSchema"] | null;
    inviter?: ApiComponents["JoinRequestInviterSchema"] | null;
    reviewedAt: ApiComponents["IsoDateTime"] | null;
    createdAt: ApiComponents["IsoDateTime"];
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
    lineageId: ApiComponents["Uuid"] | null;
    announcementContent: string | null;
    isUnread?: boolean;
  };
  LineageDirectoryPayloadSchema: {
    folders: Array<ApiComponents["FolderSchema"]>;
    lineages: Array<ApiComponents["LineageSchema"]>;
  };
  LineageGraphPayloadSchema: {
    lineage: ApiComponents["LineageSchema"];
    persons: Array<ApiComponents["PersonSchema"]>;
    relations: Array<ApiComponents["RelationSchema"]>;
    projections: Array<ApiComponents["ProjectionSchema"]>;
    parentCounts?: Record<string, number>;
  };
  LineageSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    folderId: ApiComponents["Uuid"] | null;
    name: string;
    surname: string | null;
    hallName: string | null;
    progenitor: string | null;
    startGeneration: number;
    region: ApiComponents["GenealogyPlaceSchema"] | null;
    seq: number;
    version: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  LineageSubTableConfigSchema: {
    enabled: boolean;
    inToc: boolean;
    tocTitle: string;
  };
  LunarPartsSchema: {
    year: number;
    month?: number | null;
    isLeapMonth?: boolean;
    day?: number | null;
  };
  MediaAssetSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    namespace: "projects" | "article-assets";
    folderId?: ApiComponents["Uuid"] | null;
    objectKey: string;
    mimeType: "image/png" | "image/jpeg" | "image/webp" | "image/gif";
    sizeBytes: number;
    width: number | null;
    height: number | null;
    sha256: string | null;
    title: string | null;
    caption: string | null;
    takenAt: ApiComponents["GenealogyDateSchema"] | null;
    takenPlace: ApiComponents["GenealogyPlaceSchema"] | null;
    visibility: "public" | "clan" | "editors_only";
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  MediaLinkItemSchema: {
    link: ApiComponents["MediaLinkSchema"];
    asset: ApiComponents["MediaAssetSchema"];
    linkedEventIds?: Array<string>;
  };
  MediaLinkSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    assetId: ApiComponents["Uuid"];
    targetType: "person" | "person_event" | "person_relation";
    targetId: ApiComponents["Uuid"];
    role: "avatar" | "gallery" | "document" | "tombstone";
    cropRect: ApiComponents["CropRectSchema"] | null;
    sortOrder: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  MyPendingPersonBindingRequestSchema: {
    id: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
    personName: string;
    lineageId: ApiComponents["Uuid"];
    lineageName?: string | null;
    contactPhone?: string | null;
    verificationNote?: string | null;
    createdAt: ApiComponents["IsoDateTime"];
  };
  MyPersonBindingPayloadSchema: {
    boundPerson: ApiComponents["BoundPersonSummarySchema"] | null;
    suggestedBindPerson: ApiComponents["BoundPersonSummarySchema"] | null;
    pendingRequest?: ApiComponents["MyPendingPersonBindingRequestSchema"] | null;
    lastRejectedRequest?: ApiComponents["MyRejectedPersonBindingRequestSchema"] | null;
    canReviewBindingRequests?: boolean;
    boundPersonIds?: Array<ApiComponents["Uuid"]>;
  };
  MyRejectedPersonBindingRequestSchema: {
    id: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
    personName: string;
    lineageId: ApiComponents["Uuid"];
    lineageName?: string | null;
    rejectionReason?: string | null;
    reviewedAt?: ApiComponents["IsoDateTime"] | null;
  };
  PersonAggregateAttributeUpdateSchema: {
    id: ApiComponents["Uuid"];
    label?: string | null;
    value?: string;
    visibility?: "public" | "clan" | "editors_only";
    validPeriod?: ApiComponents["GenealogyDateSchema"] | null;
    metadata?: Record<string, unknown> | null;
    sortOrder?: number;
  };
  PersonAggregateEventUpdateSchema: {
    id: ApiComponents["Uuid"];
    type?: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    relationId?: ApiComponents["Uuid"] | null;
    structuredDate?: ApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace?: ApiComponents["GenealogyPlaceSchema"] | null;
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
    id: ApiComponents["Uuid"];
    kind?: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value?: string;
    surname?: string | null;
    label?: string | null;
    isPrimary?: boolean;
  };
  PersonAggregatePayloadSchema: {
    person: ApiComponents["PersonSchema"];
    relations: Array<ApiComponents["RelationSchema"]>;
    projection: ApiComponents["ProjectionSchema"] | null;
  };
  PersonAggregateRelationUpdateSchema: {
    id: ApiComponents["Uuid"];
    kind?: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel?: string | null;
    toRoleLabel?: string | null;
    sortOrder?: number | null;
    isPrimary?: boolean;
    note?: string | null;
  };
  PersonAttributeSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
    kind: "phone" | "wechat" | "email" | "address" | "custom";
    label: string | null;
    valuePlain: string | null;
    visibility: "public" | "clan" | "editors_only";
    origin: "asserted" | "imported" | "inferred";
    validPeriod: ApiComponents["GenealogyDateSchema"] | null;
    metadata: Record<string, unknown> | null;
    sortOrder: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  PersonBindingRequestSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
    userName: string;
    userEmail: string;
    userPhone?: string | null;
    contactPhone?: string | null;
    verificationNote?: string | null;
    personId: ApiComponents["Uuid"];
    personName: string;
    lineageId: ApiComponents["Uuid"];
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
    createdAt: ApiComponents["IsoDateTime"];
  };
  PersonEventSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"] | null;
    relationId: ApiComponents["Uuid"] | null;
    type: "birth" | "death" | "burial" | "reburial" | "cremation" | "adoption" | "engagement" | "marriage" | "divorce" | "education" | "degree" | "graduation" | "career" | "military_service" | "retirement" | "residence" | "emigration" | "immigration" | "other";
    subType?: string | null;
    structuredDate: ApiComponents["GenealogyDateSchema"] | null;
    sortDate?: string | null;
    place?: string | null;
    structuredPlace: ApiComponents["GenealogyPlaceSchema"] | null;
    cause?: string | null;
    agency?: string | null;
    source?: string | null;
    description: string | null;
    visibility?: "public" | "clan" | "editors_only";
    origin?: "asserted" | "imported" | "inferred";
    extras?: Record<string, unknown> | null;
    sortOrder: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
  };
  PersonNameSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
    kind: "formal" | "common" | "aka" | "courtesy" | "art" | "milk" | "genealogy" | "title" | "posthumous" | "former" | "other";
    value: string;
    surname: string | null;
    label: string | null;
    isPrimary: boolean;
    sortOrder?: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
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
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"];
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
    avatarAssetId?: ApiComponents["Uuid"] | null;
    privacyLevel?: "public" | "clan" | "editors_only";
    privacyRestricted?: "partial" | "private";
    mergedIntoId?: ApiComponents["Uuid"] | null;
    extras?: Record<string, unknown> | null;
    version: number;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
    names?: Array<ApiComponents["PersonNameSchema"]>;
    events?: Array<ApiComponents["PersonEventSchema"]>;
    attributes?: Array<ApiComponents["PersonAttributeSchema"]>;
  };
  PersonSubscriptionsOverviewSchema: {
    items: Array<ApiComponents["SubscribedPersonItemSchema"]>;
    wechatConfigured: boolean;
    wechatNeedsAuth: boolean;
    templates: {
      calendar: string | null;
      activity: string | null;
    };
  };
  ProjectCollaboratorRoleSchema: "owner" | "admin" | "editor" | "viewer";
  ProjectInviteRoleSchema: "editor" | "viewer";
  ProjectLatestBookCoverSchema: {
    bookName: string;
    hallName: string;
    compilationDate?: string;
    layoutConfig: Record<string, unknown>;
  };
  ProjectMemberSchema: {
    userId: ApiComponents["Uuid"];
    name: string;
    email: string;
    phoneNumber?: string | null;
    role: "owner" | "admin" | "editor" | "viewer";
    boundPerson?: ApiComponents["BoundPersonSummarySchema"] | null;
    joinedAt: ApiComponents["IsoDateTime"];
  };
  ProjectSchema: {
    id: ApiComponents["Uuid"];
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
    myBoundPerson?: ApiComponents["BoundPersonSummarySchema"] | null;
    suggestedBindPerson?: ApiComponents["BoundPersonSummarySchema"] | null;
    personCount?: number;
    lineageCount?: number;
    articleCount?: number;
    bookCount?: number;
    latestBookCover?: ApiComponents["ProjectLatestBookCoverSchema"] | null;
    ownerName?: string | null;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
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
    personId: ApiComponents["Uuid"];
    primaryPath: string;
    generation: number;
  };
  RejectPersonBindingRequestSchema: {
    reason?: string;
  };
  RelationSchema: {
    id: ApiComponents["Uuid"];
    projectId: ApiComponents["Uuid"];
    fromPersonId: ApiComponents["Uuid"];
    toPersonId: ApiComponents["Uuid"];
    kind: "biological_parent" | "adoptive_parent" | "ritual_heir" | "step_parent" | "foster_parent" | "spouse" | "partner";
    fromRoleLabel: string | null;
    toRoleLabel: string | null;
    sortOrder: number | null;
    isPrimary: boolean;
    note: string | null;
    createdAt: ApiComponents["IsoDateTime"];
    updatedAt: ApiComponents["IsoDateTime"];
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
  RoleSchema: "owner" | "admin" | "editor" | "viewer";
  SessionDataSchema: {
    user: ApiComponents["AccountSchema"] | null;
  };
  SubgraphPayloadSchema: {
    rootPersonId: ApiComponents["Uuid"] | null;
    persons: Array<ApiComponents["PersonSchema"]>;
    relations: Array<ApiComponents["RelationSchema"]>;
    hasMoreAncestors: boolean;
    hasMoreDescendants: boolean;
    parentCounts?: Record<string, number>;
    childCounts?: Record<string, number>;
    generations?: Record<string, number>;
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
    personId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"] | null;
    displayName: string;
    generation: number | null;
    isLiving: boolean;
    birthYear: number | null;
    deathYear: number | null;
    createdAt: string;
  };
  TimeBranchSchema: "zi" | "chou" | "yin" | "mao" | "chen" | "si" | "wu" | "wei" | "shen" | "you" | "xu" | "hai";
  UpdateAccountPrivacySchema: {
    profilePrivacy: "public" | "partial" | "private";
  };
  UpdateAccountSchema: {
    name: string;
    profile?: ApiComponents["AccountProfileUpdateSchema"];
  };
  UpdateFamilyAnnouncementSchema: {
    title?: string;
    content?: string;
    isPinned?: boolean;
  };
  UpdateFamilyLayoutConfigSchema: {
    version: number;
    layoutConfig: ApiComponents["FamilyLayoutConfigSchema"];
  };
  UpdatePersonAggregateSchema: {
    version: number;
    person?: ApiComponents["PersonScalarPatchSchema"];
    names?: {
      create?: Array<ApiComponents["CreatePersonNameSchema"]>;
      update?: Array<ApiComponents["PersonAggregateNameUpdateSchema"]>;
      deleteIds?: Array<ApiComponents["Uuid"]>;
    };
    relations?: {
      create?: Array<ApiComponents["CreateRelationSchema"]>;
      update?: Array<ApiComponents["PersonAggregateRelationUpdateSchema"]>;
      deleteIds?: Array<ApiComponents["Uuid"]>;
    };
    events?: {
      create?: Array<ApiComponents["CreatePersonEventSchema"]>;
      update?: Array<ApiComponents["PersonAggregateEventUpdateSchema"]>;
      deleteIds?: Array<ApiComponents["Uuid"]>;
    };
    attributes?: {
      create?: Array<ApiComponents["CreatePersonAttributeSchema"]>;
      update?: Array<ApiComponents["PersonAggregateAttributeUpdateSchema"]>;
      deleteIds?: Array<ApiComponents["Uuid"]>;
    };
  };
  UpdateProjectMemberRoleSchema: {
    role: ApiComponents["ProjectCollaboratorRoleSchema"];
  };
  UpdateProjectSchema: {
    name?: string;
    status?: "planning" | "in_progress" | "completed";
    surname?: string | null;
    ancestor?: string | null;
    junwang?: string | null;
    hallName?: string | null;
    generationWords?: ApiComponents["GenerationWordsSchema"];
    originText?: string | null;
    description?: string | null;
    projectLevel?: number;
    iconKey?: string | null;
    memberInvitePolicy?: "disabled" | "invite_only" | "delegated_approval";
    version: number;
  };
  Uuid: string;
  VisibleProjectsPayloadSchema: {
    items: Array<ApiComponents["ProjectSchema"]>;
  };
  normalizedCnPhone: string;
}

export interface MiniProgramApiUrls {
  bookEditionPdf: (apiBaseUrl: string, params: { projectId: string; bookId: string; editionId: string }) => string;
  projectMediaBase: (apiBaseUrl: string, params: { projectId: string }) => string;
}

export interface MiniProgramApiIsFresh {
  getAuthSession(): boolean;
  listProjects(): boolean;
  getProject(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  getProjectStats(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  getProjectLayoutConfig(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listProjectMembers(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listPersonBindingRequests(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listLineages(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  getLineageGraph(params: {
    projectId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"];
  }, query?: {
    includeDetails?: "true" | "false";
  }): boolean;
  getSubgraph(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    rootPersonId?: ApiComponents["Uuid"];
    lineageId?: ApiComponents["Uuid"];
    mode?: "window" | "wufu";
    upDepth?: number;
    downDepth?: number;
    limit?: number;
  }): boolean;
  listPersons(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    cursor?: string;
    limit?: number;
    lineageId?: ApiComponents["Uuid"];
    q?: string;
  }): boolean;
  getPerson(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }): boolean;
  listPersonMedia(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }): boolean;
  getPersonBinding(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listBooks(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    publishedOnly?: "0" | "1" | "true" | "false";
  }): boolean;
  getBook(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
  }): boolean;
  listBookEditions(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
  }, query?: {
    publishedOnly?: "0" | "1" | "true" | "false";
  }): boolean;
  getBookEdition(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
    editionId: ApiComponents["Uuid"];
  }): boolean;
  listInvites(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    cursor?: string;
    limit?: number;
  }): boolean;
  listJoinRequests(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  getDelegatedApprovals(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listReminders(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    windowDays?: number;
  }): boolean;
  listPersonSubscriptions(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  listAnnouncements(params: {
    projectId: ApiComponents["Uuid"];
  }): boolean;
  previewInvite(query: {
    token: string;
  }): boolean;
  getAccount(): boolean;
}

export interface MiniProgramApi {
  getAuthSession(opts?: MiniProgramGetOptions): Promise<ApiComponents["SessionDataSchema"]>;
  signOut(): Promise<{
        signedOut: true;
      }>;
  listProjects(opts?: MiniProgramGetOptions): Promise<ApiComponents["VisibleProjectsPayloadSchema"]>;
  getProject(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        project: ApiComponents["ProjectSchema"];
      }>;
  updateProject(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["UpdateProjectSchema"]): Promise<{
        project: ApiComponents["ProjectSchema"];
      }>;
  deleteProject(params: {
    projectId: ApiComponents["Uuid"];
  }): Promise<{
        deleted: true;
      }>;
  getProjectStats(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["ProjectStatsSchema"]>;
  getProjectLayoutConfig(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["FamilyLayoutConfigRecordSchema"]>;
  updateProjectLayoutConfig(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["UpdateFamilyLayoutConfigSchema"]): Promise<ApiComponents["FamilyLayoutConfigRecordSchema"]>;
  listProjectMembers(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["ProjectMemberSchema"]>;
        myRole: ApiComponents["RoleSchema"];
      }>;
  updateProjectMember(params: {
    projectId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
  }, body: ApiComponents["UpdateProjectMemberRoleSchema"]): Promise<{
        member: ApiComponents["ProjectMemberSchema"];
      }>;
  removeProjectMember(params: {
    projectId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
  }): Promise<{
        removed: true;
      }>;
  bindMemberPerson(params: {
    projectId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
  }, body: ApiComponents["AdminBindMemberPersonSchema"]): Promise<{
        boundPerson: ApiComponents["BoundPersonSummarySchema"];
      }>;
  unbindMemberPerson(params: {
    projectId: ApiComponents["Uuid"];
    userId: ApiComponents["Uuid"];
  }): Promise<{
        unbound: true;
      }>;
  selfBindPerson(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["AdminBindMemberPersonSchema"]): Promise<{
        boundPerson: ApiComponents["BoundPersonSummarySchema"];
      }>;
  listPersonBindingRequests(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["PersonBindingRequestSchema"]>;
      }>;
  createPersonBindingRequest(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["CreatePersonBindingRequestSchema"]): Promise<{
        autoApproved?: boolean;
        boundPerson?: ApiComponents["BoundPersonSummarySchema"] | null;
        request?: ApiComponents["MyPendingPersonBindingRequestSchema"] | null;
      }>;
  withdrawPersonBindingRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }): Promise<{
        withdrawn: true;
      }>;
  approvePersonBindingRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }): Promise<{
        boundPerson: ApiComponents["BoundPersonSummarySchema"];
      }>;
  rejectPersonBindingRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }, body: ApiComponents["RejectPersonBindingRequestSchema"] | null): Promise<{
        rejected: true;
      }>;
  listLineages(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["LineageDirectoryPayloadSchema"]>;
  getLineageGraph(params: {
    projectId: ApiComponents["Uuid"];
    lineageId: ApiComponents["Uuid"];
  }, query?: {
    includeDetails?: "true" | "false";
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["LineageGraphPayloadSchema"]>;
  getSubgraph(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    rootPersonId?: ApiComponents["Uuid"];
    lineageId?: ApiComponents["Uuid"];
    mode?: "window" | "wufu";
    upDepth?: number;
    downDepth?: number;
    limit?: number;
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["SubgraphPayloadSchema"]>;
  listPersons(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    cursor?: string;
    limit?: number;
    lineageId?: ApiComponents["Uuid"];
    q?: string;
  }, opts?: MiniProgramGetOptions): Promise<{
        persons: Array<ApiComponents["PersonSchema"]>;
        nextCursor: string | null;
      }>;
  createPerson(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["CreatePersonSchema"]): Promise<{
        person: ApiComponents["PersonSchema"];
      }>;
  getPerson(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        person: ApiComponents["PersonSchema"];
      }>;
  updatePersonAggregate(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }, body: ApiComponents["UpdatePersonAggregateSchema"]): Promise<ApiComponents["PersonAggregatePayloadSchema"]>;
  listPersonMedia(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["MediaLinkItemSchema"]>;
      }>;
  getPersonBinding(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["MyPersonBindingPayloadSchema"]>;
  createRelative(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["CreateRelativeSchema"]): Promise<ApiComponents["CreateRelativePayloadSchema"]>;
  listBooks(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    publishedOnly?: "0" | "1" | "true" | "false";
  }, opts?: MiniProgramGetOptions): Promise<{
        books: Array<ApiComponents["BookSchema"]>;
        folders: Array<ApiComponents["FolderSchema"]>;
      }>;
  getBook(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        book: ApiComponents["BookSchema"];
      }>;
  listBookEditions(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
  }, query?: {
    publishedOnly?: "0" | "1" | "true" | "false";
  }, opts?: MiniProgramGetOptions): Promise<{
        editions: Array<ApiComponents["BookEditionSummarySchema"]>;
      }>;
  getBookEdition(params: {
    projectId: ApiComponents["Uuid"];
    bookId: ApiComponents["Uuid"];
    editionId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        edition: ApiComponents["BookEditionSchema"];
      }>;
  listInvites(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    cursor?: string;
    limit?: number;
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["InviteSchema"]>;
        nextCursor: string | null;
      }>;
  createInvite(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["CreateProjectInviteSchema"]): Promise<ApiComponents["CreateInviteResultSchema"]>;
  revokeInvite(params: {
    projectId: ApiComponents["Uuid"];
    inviteId: ApiComponents["Uuid"];
  }): Promise<{
        revoked: true;
      }>;
  listJoinRequests(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["JoinRequestSchema"]>;
      }>;
  approveJoinRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }, body: ApiComponents["ApproveJoinRequestSchema"] | null): Promise<{
        approved: true;
        boundPersonId?: string | null;
        createdPersonId?: string | null;
      }>;
  rejectJoinRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }): Promise<{
        reviewed: true;
        approved: boolean;
      }>;
  getDelegatedApprovals(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["DelegatedApprovalsOverviewSchema"]>;
  approveDelegatedRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }, body: ApiComponents["DelegatedApproveJoinRequestSchema"]): Promise<{
        approved: true;
        boundPersonId: ApiComponents["Uuid"];
        displayName: string;
      }>;
  rejectDelegatedRequest(params: {
    projectId: ApiComponents["Uuid"];
    requestId: ApiComponents["Uuid"];
  }): Promise<{
        rejected: true;
      }>;
  listReminders(params: {
    projectId: ApiComponents["Uuid"];
  }, query?: {
    windowDays?: number;
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["FamilyRemindersOverviewSchema"]>;
  updateReminderSubscriptions(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["GrantReminderSubscriptionSchema"]): Promise<ApiComponents["ReminderSubscriptionStatusSchema"]>;
  listPersonSubscriptions(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<ApiComponents["PersonSubscriptionsOverviewSchema"]>;
  subscribePerson(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }): Promise<{
        subscribed: true;
        personId: ApiComponents["Uuid"];
      }>;
  unsubscribePerson(params: {
    projectId: ApiComponents["Uuid"];
    personId: ApiComponents["Uuid"];
  }): Promise<{
        subscribed: false;
        personId: ApiComponents["Uuid"];
      }>;
  listAnnouncements(params: {
    projectId: ApiComponents["Uuid"];
  }, opts?: MiniProgramGetOptions): Promise<{
        items: Array<ApiComponents["FamilyAnnouncementSchema"]>;
      }>;
  createAnnouncement(params: {
    projectId: ApiComponents["Uuid"];
  }, body: ApiComponents["CreateFamilyAnnouncementSchema"]): Promise<ApiComponents["FamilyAnnouncementSchema"]>;
  updateAnnouncement(params: {
    projectId: ApiComponents["Uuid"];
    announcementId: ApiComponents["Uuid"];
  }, body: ApiComponents["UpdateFamilyAnnouncementSchema"]): Promise<ApiComponents["FamilyAnnouncementSchema"]>;
  deleteAnnouncement(params: {
    projectId: ApiComponents["Uuid"];
    announcementId: ApiComponents["Uuid"];
  }): Promise<{
        deleted: true;
      }>;
  previewInvite(query: {
    token: string;
  }, opts?: MiniProgramOptionalGetOptions): Promise<ApiComponents["InvitePreviewPayloadSchema"]>;
  submitInviteProfile(body: ApiComponents["SubmitInviteProfileSchema"]): Promise<ApiComponents["AcceptInvitePayloadSchema"]>;
  sendInviteSelfVerifySms(body: ApiComponents["InviteSelfVerifySendSmsSchema"]): Promise<ApiComponents["InviteSelfVerifySmsSendPayloadSchema"]>;
  verifyInviteSelfVerifySms(body: ApiComponents["InviteSelfVerifyConfirmSchema"]): Promise<ApiComponents["InviteSelfVerifyConfirmPayloadSchema"]>;
  getAccount(opts?: MiniProgramGetOptions): Promise<ApiComponents["AccountSchema"]>;
  updateAccount(body: ApiComponents["UpdateAccountSchema"]): Promise<ApiComponents["AccountSchema"]>;
  updateAccountPrivacy(body: ApiComponents["UpdateAccountPrivacySchema"]): Promise<ApiComponents["AccountSchema"]>;
  isFresh: MiniProgramApiIsFresh;
  urls: Readonly<MiniProgramApiUrls>;
}

export declare const urls: Readonly<MiniProgramApiUrls>;
export declare function buildPath(template: string, params?: Record<string, unknown>): string;
export declare function cleanQuery(query?: Record<string, unknown>): Record<string, unknown> | undefined;
export declare function createMiniProgramApi(transport: MiniProgramApiTransport): MiniProgramApi;

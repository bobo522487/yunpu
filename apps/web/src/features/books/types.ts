import type {
  CoreFrontMatterFieldTypography,
  CoreFrontMatterFontFamily,
  CoreFrontMatterPayload,
  CoreFrontMatterStyle,
} from '@yunpu/genealogy-core';
import type {
  ArticleLayoutOverride,
  BookBindingStyle,
  BookCanvasGridLayout,
  BookWidgetInstance,
  BookWidgetTimelineItem,
  BookFontStyle,
  BookFontWeight,
  BookImageFitMode,
  BookTextAlign,
  BookWidgetType,
  BookFrontMatterStyle,
  BookPageTemplates,
  BookBorderStyle,
  BookChartMemberScope,
  BookDensity,
  BookDto,
  BookEditionDto,
  BookEulerChartMode,
  BookFishtailStyle,
  BookFontFamily,
  BookLayoutConfigInput,
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookLineageStyle,
  BookLineageLineColor,
  BookLineagePersonPageRef,
  BookLineageTreeVariant,
  BookPageNumberStyle,
  BookPaperSize,
  BookPublishingMeta,
  BookQrCodeResponse,
  BookRegisterDirection,
  BookWritingDirection,
  FrontMatterBgColors,
  FrontMatterFieldTypography,
  FrontMatterPageDirections,
  FrontMatterFontFamily,
  CatalogArticleNode,
  CatalogCanvasPageNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CatalogSectionState,
  CatalogVolume,
  CompiledPage as SharedCompiledPage,
  DescendantScope,
  FixedBookPageKey,
  FixedBookSubPageKey,
  LineageSubTableConfig,
  SystemBookNodeKind,
} from '@yunpu/shared';

export type BookStep = 'catalog' | 'layout' | 'editions';

export type FrontMatterBgPageKey =
  | 'cover'
  | 'cover_inside'
  | 'title_page'
  | 'copyright'
  | 'back_cover_inside'
  | 'back_cover';

export type {
  ArticleLayoutOverride,
  BookBindingStyle,
  BookCanvasGridLayout,
  BookWidgetInstance,
  BookWidgetTimelineItem,
  BookFontStyle,
  BookFontWeight,
  BookImageFitMode,
  BookTextAlign,
  BookWidgetType,
  BookFrontMatterStyle,
  BookPageTemplates,
  CoreFrontMatterFieldTypography,
  CoreFrontMatterFontFamily,
  CoreFrontMatterPayload,
  CoreFrontMatterStyle,
  BookBorderStyle,
  BookChartMemberScope,
  BookDensity,
  BookEulerChartMode,
  BookFishtailStyle,
  BookFontFamily,
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookLineageStyle,
  BookLineageLineColor,
  BookLineagePersonPageRef,
  BookLineageTreeVariant,
  BookPageNumberStyle,
  BookPaperSize,
  BookPublishingMeta,
  BookQrCodeResponse,
  BookRegisterDirection,
  BookWritingDirection,
  FrontMatterBgColors,
  FrontMatterFieldTypography,
  FrontMatterPageDirections,
  FrontMatterFontFamily,
  CatalogArticleNode,
  CatalogCanvasPageNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CatalogSectionState,
  CatalogVolume,
  DescendantScope,
  FixedBookPageKey,
  FixedBookSubPageKey,
  LineageSubTableConfig,
  SystemBookNodeKind,
};

export type BookLayoutConfig = BookLayoutConfigInput;

export interface CompiledTocEntry {
  title: string;
  sectionLabel: string;
  pageNo: number;
  level: 1 | 2 | 3;
}

export interface EulerGridColumnSpan {
  text: string;
  bold: boolean;
}

export interface EulerGridHorizontalLine {
  spans: EulerGridColumnSpan[];
  isNameLine?: boolean;
  isCrossRefLine?: boolean;
}

export interface EulerGridChildColumnMeta {
  groupHeader?: string;
  childName: string;
  childPersonId?: string;
  childPageRef?: number;
  pageSuffixTemplate?: string;
  pageBadgeText?: string;
  pageSuffixText?: string;
  /** 同父多子女共享的底部预留高度单位（字数），确保所有子女名与页码标底端对齐 */
  reserveBottomUnits: number;
}

export interface EulerGridTextColumn {
  colOffset: number;
  spans: EulerGridColumnSpan[];
  isNameColumn?: boolean;
  isContinuationStart?: boolean;
  isCrossRefColumn?: boolean;
  childColumn?: EulerGridChildColumnMeta;
  /** 横排五世分格（ADR-0192）单元格内的多行横排文本 */
  horizontalLines?: EulerGridHorizontalLine[];
}

export interface EulerGridAvatarSlot {
  colOffset: number;
  colSpan: number;
  avatarUrl: string;
  alt: string;
}

export interface EulerGridEntryFragment {
  personId: string;
  name: string;
  generation: number;
  startCol: number;
  colSpan: number;
  isContinuation: boolean;
  isOverlapAnchor?: boolean;
  continuationFromPageRef?: number;
  continuationToPageRef?: number;
  avatar?: EulerGridAvatarSlot;
  columns: EulerGridTextColumn[];
}

export interface EulerGridTierSlice {
  generation: number;
  chineseLabel: string;
  fragments: EulerGridEntryFragment[];
}

export interface EulerRegisterPageData {
  windowIndex: number;
  windowPageIndex: number;
  startGen: number;
  endGen: number;
  tierCount: number;
  showTierPlaques: boolean;
  columnsPerPage: number;
  charsPerColumn: number;
  windowRangeTitle: string;
  continuationBadgeLabel?: string;
  /** 排布方向（ADR-0192）；缺省按历史行为视为 vertical */
  direction?: BookRegisterDirection;
  tiers: EulerGridTierSlice[];
}

export interface CompiledLineageEntry {
  id: string;
  name: string;
  surname?: string;
  aliasesText?: string;
  generation: number;
  rank?: string;
  fatherName?: string;
  fatherPageRef?: number;
  /** 回指世系图对应节点的页码（如现代横排三列表格第二列下方 `↖7`，ADR-0195） */
  chartPageRef?: number;
  /** 是否为现代横排三列表格中的独立配偶行（ADR-0195） */
  isSpouseRow?: boolean;
  /** 第一列显式身份标签（如 `始祖`、`配`、`继配`、`夫`，ADR-0195） */
  identityLabel?: string;
  spousesText?: string;
  spouseFallbackPrefix?: string;
  summaryText: string;
  summaryRuns?: Array<{ text: string; bold: boolean }>;
  highlightNames?: string[];
  childrenNames: string[];
  /** First-level branch divider title in by_branch mode (ADR-0141) */
  branchHeader?: string;
  childrenRefs?: Array<{
    id?: string;
    name: string;
    sex?: 'male' | 'female' | 'other' | 'unknown';
    pageRef?: number;
    /** Secondary kinship annotation e.g. '出嗣二房' / '兼祧，见第 3 页' (ADR-0141) */
    annotation?: string;
  }>;
  /** 欧式五世格多子女专列头标前缀与页码后缀模板（如 leadPrefix: '生', suffixTemplate: '[页$page]'） */
  eulerChildrenConfig?: {
    leadPrefix: string;
    suffixTemplate: string;
  };
  /** 非欧式流式行传子女 `$page` 重排模板（含私用区占位令牌），供页码移位后精确回填。 */
  childPageRunsTemplate?: {
    suffixTemplate: string;
    runs: Array<{ text: string; bold: boolean }>;
  };
  avatarUrl?: string;
}

export interface VerticalCrossPageBus {
  parentId: string;
  parentName: string;
  parentGeneration: number;
  childGeneration: number;
  flow: 'to_left' | 'from_right' | 'to_right' | 'from_left' | 'through';
  childIds: string[];
  parentOnThisPage: boolean;
  edgeLabel?: string;
}

export interface CanvasLineageExcerptEntry {
  id: string;
  name: string;
  generation: number;
  fatherName?: string;
  spouseName?: string;
  ziHao?: string;
  lifespan?: string;
}

export interface CanvasPersonRosterEntry {
  id: string;
  name: string;
  generation?: number;
  ziHao?: string;
  lifespan?: string;
  spouseName?: string;
  bio?: string;
}

export interface CanvasWidgetResolvedData {
  chartName?: string;
  startMemberName?: string;
  lineageEntries?: CanvasLineageExcerptEntry[];
  rosterEntries?: CanvasPersonRosterEntry[];
  generationWords?: string[];
  emptyReason?: string;
}

export type CompiledPage = SharedCompiledPage & {
  chapterTitle?: string;
  /** Persisted article/section title for banxin middle rail across continuation pages (ADR-0114) */
  banxinTitle?: string;
  title?: string;
  author?: string;
  contentHtml?: string;
  /** 单篇谱文轻量版式微调快照（ADR-0205） */
  articleLayoutOverride?: ArticleLayoutOverride;
  pageTemplate?: BookFrontMatterStyle;
  frontMatter?: CoreFrontMatterPayload;
  tocEntries?: CompiledTocEntry[];
  indexRows?: Array<{
    name: string;
    generation: number;
    fatherName: string;
    pageRef: number;
  }>;
  treePersons?: Array<{
    id: string;
    name: string;
    sex?: 'male' | 'female' | 'other' | 'unknown';
    generation: number;
    fatherId: string | null;
    rank?: string;
    /** 紧凑生卒年龄（横排样式三名下内嵌使用，与世系卡片 formatLifespan 同源，ADR-0124 Rev 2） */
    briefBio?: string;
    spousesText?: string;
    /** Structured spouse annotations driven by biography spouses.prefix (ADR-0123 v2) */
    spouses?: Array<{ prefix: string; name: string }>;
    /** True when rendered as an attached spouse row in horizontal diaoxian (ADR-0123) */
    isSpouse?: boolean;
    /** Main-line partner personId for an attached spouse row (ADR-0123) */
    spouseOfId?: string;
    shixiPageRef?: number;
    continuationPageRef?: number;
    continuationFromPageRef?: number;
    parentOnPrevPage?: boolean;
    /** 跨世父子（父世数 < 本窗起始世），横排续页仅绘独立短续接桩而不贯通页顶竖线 */
    isGenerationGapContinuation?: boolean;
    /** 缺世断层自动补齐的「失考」占位节点（ADR-0182） */
    isMissingPlaceholder?: boolean;
    /** 兼祧次房保留的终端虚线挂线节点（ADR-0182） */
    isDualHeirRef?: boolean;
    /** 出嗣/出继在原生父名下保留的终端注记节点（ADR-0182） */
    isAdoptedOutRef?: boolean;
    /** 宗法关系注记（如 养子 / 继子 / 出嗣某 / 兼祧） */
    kinshipNote?: string;
    /** 同窗超宽/超长拆页次页的承前父名标记（如 承前页·某某下） */
    parentContinuationName?: string;
    /** 正统欧式 inline_brief 模式格内简传 */
    inlineBriefBio?: string;
    /** 字辈预留槽位（ADR-0182） */
    generationWord?: string;
  }>;
  lineageEntries?: CompiledLineageEntry[];
  eulerGridPage?: EulerRegisterPageData;
  lineageStyle?: BookLineageStyle;
  /** 世系图几何骨架标识（ADR-0182） */
  chartGeometry?:
    | 'euler_grid'
    | 'su_beads'
    | 'modern_horizontal'
    | 'pagoda_pyramid'
    | 'none';
  /** 欧式图录模式（图录分篇 / 格内简传） */
  eulerChartMode?: BookEulerChartMode;
  /** 欧式竖排世系图固定世代行（跨页横梁齐平，ADR-0186） */
  treeGenerations?: number[];
  /** 欧式竖排世系图跨页延伸横梁（ADR-0186） */
  treeCrossPageBuses?: VerticalCrossPageBus[];
  /** 欧式竖排世系图右侧世数牌匾显隐（对页左页延续隐藏，ADR-0186 Q6） */
  showTierPlaques?: boolean;
  /** 组件页（Canvas Page）编译载荷（ADR-0202 / ADR-0203 / ADR-0208） */
  canvasPage?: {
    gridLayout: BookCanvasGridLayout;
    preset?: string;
    direction?: BookWritingDirection;
    backgroundColor?: string;
    backgroundImage?: string;
    widgets: BookWidgetInstance[];
    stats?: {
      members: number;
      generations: number;
      charts: number;
      articles: number;
    };
    qrImageDataUrl?: string;
    resolvedWidgets?: Record<string, CanvasWidgetResolvedData>;
  };
};

export type BookEdition = Omit<
  BookEditionDto,
  'projectId' | 'bookId' | 'pages'
> &
  Partial<Pick<BookEditionDto, 'projectId' | 'bookId'>> & {
    pages: CompiledPage[];
  };

export type BookEditionSummary = Omit<BookEdition, 'pages'>;

export type BookRecord = Omit<
  BookDto,
  'projectId' | 'folderId' | 'seq' | 'version' | 'createdAt'
> &
  Partial<
    Pick<BookDto, 'projectId' | 'folderId' | 'seq' | 'version' | 'createdAt'>
  > & {
    editions?: (BookEdition | BookEditionSummary)[];
  };

export interface BookMetaInput {
  bookName: string;
  headerName: string;
  hallName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  publishingMeta?: BookPublishingMeta;
  /** 为 true 时整体替换单册 publishingMeta（用于「恢复跟随家族默认」清除覆写键） */
  replacePublishingMeta?: boolean;
  /** 物理装订参数与起始页码（单一真相源收口至「谱书设置」弹窗） */
  bindingStyle?: BookLayoutConfig['bindingStyle'];
  openDirection?: BookLayoutConfig['openDirection'];
  paperSize?: BookLayoutConfig['paperSize'];
  startPageNo?: number;
  /** 新建谱书时预装配的目录分节（ADR-0173 零空白自动装配） */
  sections?: BookRecord['sections'];
  /** 新建谱书弹窗勾选「自动收入全族世系与谱文」标记（ADR-0173） */
  autoAssemble?: boolean;
}

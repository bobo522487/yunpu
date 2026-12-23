import type {
  CoreFrontMatterFieldTypography,
  CoreFrontMatterFontFamily,
  CoreFrontMatterPayload,
  CoreFrontMatterStyle,
} from '@yunpu/genealogy-core';
import type {
  BookBindingStyle,
  BookFrontMatterStyle,
  BookPageTemplates,
  BookBorderStyle,
  BookDensity,
  BookDto,
  BookEditionDto,
  BookFishtailStyle,
  BookFontFamily,
  BookLayoutConfigInput,
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookLineageStyle,
  BookLineageTreeVariant,
  BookPageNumberStyle,
  BookPaperSize,
  BookPublishingMeta,
  BookQrCodeResponse,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
  CatalogArticleNode,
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
  LineageSubTableConfig,
  SystemBookNodeKind,
} from '@yunpu/shared';

export type BookStep = 'catalog' | 'layout' | 'editions';

export type {
  BookBindingStyle,
  BookFrontMatterStyle,
  BookPageTemplates,
  CoreFrontMatterFieldTypography,
  CoreFrontMatterFontFamily,
  CoreFrontMatterPayload,
  CoreFrontMatterStyle,
  BookBorderStyle,
  BookDensity,
  BookFishtailStyle,
  BookFontFamily,
  BookChildrenOrderPolicy,
  BookLineageEntryOrder,
  BookLineageStyle,
  BookLineageTreeVariant,
  BookPageNumberStyle,
  BookPaperSize,
  BookPublishingMeta,
  BookQrCodeResponse,
  FrontMatterFieldTypography,
  FrontMatterFontFamily,
  CatalogArticleNode,
  CatalogChapterNode,
  CatalogLeafNode,
  CatalogLineageNode,
  CatalogNode,
  CatalogSectionCode,
  CatalogSystemNode,
  CatalogSectionState,
  CatalogVolume,
  DescendantScope,
  LineageSubTableConfig,
  SystemBookNodeKind,
};

export type BookLayoutConfig = BookLayoutConfigInput;

export interface CompiledTocEntry {
  title: string;
  sectionLabel: string;
  pageNo: number;
  level: 1 | 2;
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
  spousesText?: string;
  spouseFallbackPrefix?: string;
  summaryText: string;
  summaryRuns?: Array<{ text: string; bold: boolean }>;
  highlightNames?: string[];
  childrenNames: string[];
  /** First-level branch divider title in by_branch mode (ADR-0141) */
  branchHeader?: string;
  childrenRefs?: Array<{
    name: string;
    sex?: 'male' | 'female' | 'other' | 'unknown';
    pageRef?: number;
    /** Secondary kinship annotation e.g. '出嗣二房' / '兼祧，见第 3 页' (ADR-0141) */
    annotation?: string;
  }>;
  avatarUrl?: string;
}

export type CompiledPage = SharedCompiledPage & {
  chapterTitle?: string;
  /** Persisted article/section title for banxin middle rail across continuation pages (ADR-0114) */
  banxinTitle?: string;
  title?: string;
  author?: string;
  contentHtml?: string;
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
    /** 紧凑生卒年龄（横排样式三名下内嵌使用，与谱系卡片 formatLifespan 同源，ADR-0124 Rev 2） */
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
  }>;
  lineageEntries?: CompiledLineageEntry[];
  lineageStyle?: BookLineageStyle;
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
  /** 新建谱书弹窗勾选「自动收入全族谱系与谱文」标记（ADR-0173） */
  autoAssemble?: boolean;
}

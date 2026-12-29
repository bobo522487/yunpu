/**
 * 谱书目录领域模型门面导出模块（ADR-0108）：
 * 统一对外重导出结构归一化/查询层与命令/拖拽解析层，保留全部既有导出契约。
 */

export {
  ACTIVE_CATALOG_SECTION_CODES,
  ALL_FIXED_BOOK_PAGE_KEYS,
  CANONICAL_BOOK_SECTIONS,
  FIXED_BOOK_PAGE_META,
  getRemoveFixedPageDialogCopy,
  hasEnabledFixedPage,
  isBookContainerEmpty,
  resolveEnabledFixedPages,
  collectReferencedArticleIds,
  countCatalogItems,
  findArticleNodeById,
  findCatalogVolume,
  flattenCatalogLeaves,
  getCatalogVolumes,
  getSectionItems,
  getVolumeItems,
  isPlaceholderArticleNode,
  iterCatalogLeaves,
  normalizeBookCatalogSections,
  SECTION_META,
  SYSTEM_NODE_META,
  type BookCatalogSections,
  type FlattenedCatalogLeaf,
} from './bookCatalogNormalize';
export {
  applyBookCatalogCommand,
  resolveCatalogDropCommand,
  type BookCatalogCommand,
  type BookCatalogCommandResult,
  type CatalogDragSource,
  type CatalogDropTarget,
} from './bookCatalogCommands';

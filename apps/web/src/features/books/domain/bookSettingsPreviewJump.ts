import type { CompiledPage } from '../types';

export type BookSettingsPreviewFocus =
  | 'cover'
  | 'cover_inside_title'
  | 'toc'
  | 'lineage_index'
  | 'copyright_toc'
  | 'lineage_tree'
  | 'lineage_table'
  | 'prose'
  | 'back_cover_inside'
  | 'back_cover';

const FRONT_OR_BACK_TYPES = new Set<CompiledPage['type']>([
  'cover',
  'cover_inside',
  'title_page',
  'copyright',
  'back_cover_inside',
  'back_cover',
]);

function findFirstPhysicalPageByTypes(
  pages: readonly Pick<CompiledPage, 'type'>[],
  types: readonly CompiledPage['type'][],
): number | null {
  for (const type of types) {
    const idx = pages.findIndex((p) => p.type === type);
    if (idx >= 0) return idx + 1;
  }
  return null;
}

/**
 * 将「选择封面 / 设置版式」中的焦点语义映射为当前真实成书的 1-based 物理页码，
 * 驱动右侧 BookUnifiedReaderStage 智能翻到对应页。
 */
export function resolveTargetPreviewPageForSettingsFocus(
  pages: readonly Pick<CompiledPage, 'type'>[],
  focus: BookSettingsPreviewFocus,
): number | null {
  if (pages.length === 0) return null;

  switch (focus) {
    case 'cover':
      return findFirstPhysicalPageByTypes(pages, ['cover']) ?? 1;
    case 'cover_inside_title':
      return (
        findFirstPhysicalPageByTypes(pages, ['title_page', 'cover_inside']) ?? 1
      );
    case 'toc':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'toc',
          'copyright',
          'lineage_index',
        ]) ?? 1
      );
    case 'lineage_index':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'lineage_index',
          'lineage_tree',
          'lineage_table',
          'toc',
        ]) ?? 1
      );
    case 'copyright_toc':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'copyright',
          'toc',
          'lineage_index',
        ]) ?? 1
      );
    case 'lineage_tree':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'lineage_tree',
          'lineage_table',
          'article',
          'toc',
        ]) ?? 1
      );
    case 'lineage_table':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'lineage_table',
          'lineage_tree',
          'article',
          'toc',
        ]) ?? 1
      );
    case 'prose':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'article',
          'lineage_table',
          'lineage_tree',
          'toc',
        ]) ?? 1
      );
    case 'back_cover_inside':
      return (
        findFirstPhysicalPageByTypes(pages, [
          'back_cover_inside',
          'back_cover',
        ]) ?? pages.length
      );
    case 'back_cover':
      return (
        findFirstPhysicalPageByTypes(pages, ['back_cover']) ?? pages.length
      );
    default:
      return null;
  }
}

/**
 * 判断当前预览页是否全部落在封扉/封底（非内页正文/世系）区域；
 * 用于切入「设置版式」时决定是否自动跳到首个内页，避免停在封面上看不到版式变化。
 */
export function isPreviewOnCoverOrBackMatter(
  pages: readonly Pick<CompiledPage, 'type'>[],
  activePreviewPages: readonly number[],
): boolean {
  if (pages.length === 0 || activePreviewPages.length === 0) return true;
  return activePreviewPages.every((pageNum) => {
    const page = pages[pageNum - 1];
    return !page || FRONT_OR_BACK_TYPES.has(page.type);
  });
}

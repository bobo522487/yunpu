import {
  computeBookEditionFingerprint,
  isBookEditionOutdated,
  isEditionLayoutStale,
  MAX_EDITIONS_PER_BOOK,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import type { BookEditionSummary, BookLayoutConfig } from '../types';

export interface GenerateEditionOptions {
  publishToMobile: boolean;
}

export interface PublishedEditionSummary {
  edition: BookEditionSummary;
  seq: number;
  index: number;
}

export interface EditionFreshnessContext {
  liveContentHash?: string;
  livePages?: readonly unknown[];
  livePageCount?: number;
  currentBookLayout?: BookLayoutConfig;
  currentFamilyLayout?: FamilyLayoutConfigInput;
  fallbackBookLayout?: BookLayoutConfig;
}

export interface EditionFreshnessResult {
  isOutdated: boolean;
  reason: 'fresh' | 'content' | 'layout';
  badgeLabel: string | null;
}

/**
 * 解析谱书版本永久递增编号（#editionSeq，删除旧草稿后编号不漂移、不复用）。
 */
export function resolveEditionSeq(
  edition: Pick<BookEditionSummary, 'editionSeq'>,
  fallbackSeq: number,
): number {
  return typeof edition.editionSeq === 'number' && edition.editionSeq > 0
    ? edition.editionSeq
    : Math.max(1, fallbackSeq);
}

/**
 * 构造谱书版本独立翻书阅读器路由 URL（/book-reader/:projectId/:bookId/:editionId）。
 */
export function buildBookEditionReaderUrl(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `/book-reader/${encodeURIComponent(projectId)}/${encodeURIComponent(bookId)}/${encodeURIComponent(editionId)}`;
}

/**
 * 唯一真相源：从版本列表中解析全书唯一的「已发布」谱书版本及其永久编号。
 */
export function resolvePublishedEdition(
  editions: readonly BookEditionSummary[],
): PublishedEditionSummary | null {
  const index = editions.findIndex((e) => Boolean(e.publishedAt));
  if (index < 0) return null;
  const edition = editions[index];
  return {
    edition,
    index,
    seq: resolveEditionSeq(edition, editions.length - index),
  };
}

/**
 * 判断谱书版本总数是否已达到 9 份上限。
 */
export function isEditionLimitReached(
  editions: readonly BookEditionSummary[],
): boolean {
  return editions.length >= MAX_EDITIONS_PER_BOOK;
}

/**
 * 统一谱书版本新鲜度判定（弹窗顶栏与版本列表行共用单一真相源）：
 * - 当调用方提供实时编译上下文（liveContentHash / livePages / livePageCount）时，
 *   优先按完整指纹（isBookEditionOutdated）判定内容或版式是否落后，避免顶栏与列表行互相矛盾；
 * - 缺少实时编译上下文时，自动退化为版式比对（isEditionLayoutStale）。
 */
export function resolveEditionFreshness(
  edition: BookEditionSummary,
  ctx: EditionFreshnessContext,
): EditionFreshnessResult {
  const effectiveBookLayout = ctx.currentBookLayout ?? ctx.fallbackBookLayout;
  const effectiveLayout =
    ctx.currentBookLayout ?? ctx.currentFamilyLayout ?? ctx.fallbackBookLayout;
  const layoutStale = Boolean(
    effectiveLayout &&
      isEditionLayoutStale(edition.layoutSnapshot, effectiveLayout),
  );

  const hasLiveContext =
    ctx.liveContentHash !== undefined ||
    ctx.livePages !== undefined ||
    ctx.livePageCount !== undefined;

  if (hasLiveContext) {
    const effectiveHash =
      ctx.liveContentHash ??
      (ctx.livePages && effectiveBookLayout
        ? computeBookEditionFingerprint({
            layoutSnapshot: effectiveBookLayout,
            pages: ctx.livePages,
          })
        : '');
    const outdated = isBookEditionOutdated({
      publishedEdition: edition,
      liveContentHash: effectiveHash,
      livePageCount: ctx.livePageCount ?? edition.pageCount,
      currentBookLayout: effectiveBookLayout,
    });
    if (!outdated) {
      return { isOutdated: false, reason: 'fresh', badgeLabel: null };
    }
    return {
      isOutdated: true,
      reason: layoutStale ? 'layout' : 'content',
      badgeLabel: layoutStale ? '版式已更新' : '内容已更新',
    };
  }

  if (!layoutStale) {
    return { isOutdated: false, reason: 'fresh', badgeLabel: null };
  }
  return {
    isOutdated: true,
    reason: 'layout',
    badgeLabel: '版式已更新',
  };
}

export function buildDraftCreatedMessage(
  editionSeq?: number | null,
  includeVisibilityHint = false,
): string {
  const seqLabel = editionSeq ? ` #${editionSeq}` : '';
  return includeVisibilityHint
    ? `已制作草稿${seqLabel}（仅编纂者可见）`
    : `已生成草稿${seqLabel}`;
}

export function buildPublishSuccessMessage(
  seq: number,
  prevPublishedSeq: number | null,
): string {
  return prevPublishedSeq != null
    ? `已发布 #${seq}，原 #${prevPublishedSeq} 已转为草稿`
    : `已发布 #${seq}，族人现可查阅`;
}

export function buildBuildAndPublishSuccessMessage(
  editionSeq: number | null | undefined,
  prevPublishedSeq: number | null,
): string {
  const seqLabel = editionSeq ? ` #${editionSeq}` : '';
  return prevPublishedSeq != null
    ? `已制作并发布${seqLabel}，原 #${prevPublishedSeq} 已转为草稿`
    : `已制作并发布${seqLabel}，族人现可查阅`;
}

export function buildUnpublishSuccessMessage(seq: number | null): string {
  return seq != null ? `已取消发布 #${seq}，现已转为草稿` : '已取消发布';
}

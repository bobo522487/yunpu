import type { ArticleContentJson } from "@yunpu/shared";

export const AUTO_REVISION_INTERVAL_MS = 10 * 60 * 1000;
export const MAX_AUTO_REVISIONS_PER_ARTICLE = 30;

/**
 * 判断本次正文保存是否应生成自动快照（ADR-0247）：
 * - 若尚无任何修订记录：生成首条自动快照；
 * - 若距最近一条修订不足 intervalMs（默认 10 分钟）：跳过；
 * - 若超过时间窗口且正文 JSON 有实质变化：生成自动快照。
 */
export function shouldCreateAutoRevision(input: {
  latest: { createdAt: string; contentJson: ArticleContentJson } | null;
  nextContentJson: ArticleContentJson;
  nowMs?: number;
  intervalMs?: number;
}): boolean {
  if (!input.latest) return true;
  const nowMs = input.nowMs ?? Date.now();
  const intervalMs = input.intervalMs ?? AUTO_REVISION_INTERVAL_MS;
  const latestMs = Date.parse(input.latest.createdAt);
  if (Number.isFinite(latestMs) && nowMs - latestMs < intervalMs) {
    return false;
  }
  return (
    JSON.stringify(input.latest.contentJson) !==
    JSON.stringify(input.nextContentJson)
  );
}

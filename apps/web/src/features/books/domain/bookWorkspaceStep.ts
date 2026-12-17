export const BOOK_WORKSPACE_STEPS = [
  'cover',
  'catalog',
  'layout',
  'editions',
] as const;

export type BookWorkspaceStep = (typeof BOOK_WORKSPACE_STEPS)[number];

export interface BookWorkspaceSearch {
  step?: BookWorkspaceStep;
  book?: string;
}

export const BOOK_STEP_META: Record<
  BookWorkspaceStep,
  { order: number; label: string; shortLabel: string; description: string }
> = {
  cover: {
    order: 1,
    label: '封面与扉页',
    shortLabel: '第一步',
    description: '配置封面与封底、扉页与版权信息及成对样式，所见即所得并随谱书版本固化。',
  },
  catalog: {
    order: 2,
    label: '目录编排',
    shortLabel: '第二步',
    description: '整理卷首、正文与卷末的谱文和谱系条目，实时预览页码区间。',
  },
  layout: {
    order: 3,
    label: '设置版式',
    shortLabel: '第三步',
    description: '选择版式预设并微调高级参数，实时查看分页与印刷校样。',
  },
  editions: {
    order: 4,
    label: '生成谱书',
    shortLabel: '第四步',
    description: '将当前草稿固化为谱书版本快照，并管理移动端同步与印刷定稿。',
  },
};

export function isBookWorkspaceStep(
  value: unknown,
): value is BookWorkspaceStep {
  return (
    typeof value === 'string' &&
    (BOOK_WORKSPACE_STEPS as readonly string[]).includes(value)
  );
}

export function resolveBookWorkspaceStep(
  value: unknown,
): BookWorkspaceStep {
  return isBookWorkspaceStep(value) ? value : 'cover';
}

/**
 * 校验并规范化 `/projects/:projectId/books` 的 URL 搜索参数（ADR-0099）。
 * 仅保留白名单步骤与谱书标识，避免把任意查询串带入工作台状态。
 */
export function parseBookWorkspaceSearch(
  search: Record<string, unknown>,
): BookWorkspaceSearch {
  const result: BookWorkspaceSearch = {};
  if (isBookWorkspaceStep(search.step)) {
    result.step = search.step;
  }
  if (typeof search.book === 'string' && search.book.trim().length > 0) {
    result.book = search.book.trim();
  }
  return result;
}

export function getPreviousBookStep(
  step: BookWorkspaceStep,
): BookWorkspaceStep | null {
  const index = BOOK_WORKSPACE_STEPS.indexOf(step);
  return index > 0 ? BOOK_WORKSPACE_STEPS[index - 1] : null;
}

export function getNextBookStep(
  step: BookWorkspaceStep,
): BookWorkspaceStep | null {
  const index = BOOK_WORKSPACE_STEPS.indexOf(step);
  return index >= 0 && index < BOOK_WORKSPACE_STEPS.length - 1
    ? BOOK_WORKSPACE_STEPS[index + 1]
    : null;
}

export function countBookCatalogNodes(
  sections:
    | {
        volumes?: Array<{ items?: unknown[] }>;
        preface?: { items?: unknown[] };
        body?: { items?: unknown[] };
        appendix?: { items?: unknown[] };
        [key: string]: unknown;
      }
    | undefined,
): number {
  if (!sections) return 0;
  if (Array.isArray(sections.volumes) && sections.volumes.length > 0) {
    const volTotal = sections.volumes.reduce(
      (sum, vol) => sum + (vol.items?.length ?? 0),
      0,
    );
    if (volTotal > 0) return volTotal;
  }
  let total = 0;
  for (const sec of [sections.preface, sections.body, sections.appendix]) {
    total += sec?.items?.length ?? 0;
  }
  return total;
}

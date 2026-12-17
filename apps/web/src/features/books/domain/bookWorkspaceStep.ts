export const BOOK_WORKSPACE_STEPS = [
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
  catalog: {
    order: 1,
    label: '目录编排',
    shortLabel: '第一步',
    description: '整理分卷与条目，实时预览页码区间。',
  },
  layout: {
    order: 2,
    label: '设置版式',
    shortLabel: '第二步',
    description: '选择版式预设并微调排版参数，实时查看校样。',
  },
  editions: {
    order: 3,
    label: '生成谱书',
    shortLabel: '第三步',
    description: '固化谱书版本快照，管理手机端发布与印刷定稿。',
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
  return isBookWorkspaceStep(value) ? value : 'catalog';
}

/**
 * 校验并规范化 `/projects/:projectId/books` 的 URL 搜索参数（ADR-0099 / ADR-0107）。
 * 仅保留白名单步骤与谱书标识；历史 `?step=cover` 静默回落到默认第一步 `catalog`。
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

export const BOOK_WORKSPACE_STEPS = [
  'catalog',
  'editions',
] as const;

export type BookWorkspaceStep = (typeof BOOK_WORKSPACE_STEPS)[number];

export const BOOK_WORKSPACE_PANELS = [
  'cover',
  'content',
  'layout',
] as const;

export type BookWorkspacePanel = (typeof BOOK_WORKSPACE_PANELS)[number];

export const BOOK_WORKSPACE_VIEW_MODES = [
  'overview',
  'edit',
  'preview',
  'launch',
] as const;

export type BookWorkspaceViewMode = (typeof BOOK_WORKSPACE_VIEW_MODES)[number];

export const BOOK_WORKSPACE_URL_TARGETS = [
  'global',
  'cover',
  'cover_inside',
  'title_page',
  'copyright',
  'back_cover_inside',
  'back_cover',
  'blank_spacer',
  'toc',
  'index',
  'lineage_tree',
  'lineage_table',
] as const;

export type BookWorkspaceUrlTarget = (typeof BOOK_WORKSPACE_URL_TARGETS)[number];

export interface BookWorkspaceSearch {
  step?: BookWorkspaceStep;
  book?: string;
  panel?: BookWorkspacePanel;
  mode?: BookWorkspaceViewMode;
  target?: BookWorkspaceUrlTarget;
  node?: string;
}

export const BOOK_STEP_META: Record<
  BookWorkspaceStep,
  { order: number; label: string; shortLabel: string; description: string }
> = {
  catalog: {
    order: 1,
    label: '目录与封面',
    shortLabel: '第一步',
    description: '编排分卷目录与单本封面信息，实时预览页码区间。',
  },
  editions: {
    order: 2,
    label: '预览与版本',
    shortLabel: '第二步',
    description: '固化谱书版本快照，管理在线预览、手机端发布与印刷定稿。',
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

export function isBookWorkspacePanel(
  value: unknown,
): value is BookWorkspacePanel {
  return (
    typeof value === 'string' &&
    (BOOK_WORKSPACE_PANELS as readonly string[]).includes(value)
  );
}

export function resolveBookWorkspacePanel(
  value: unknown,
): BookWorkspacePanel {
  return isBookWorkspacePanel(value) ? value : 'content';
}

export function isBookWorkspaceViewMode(
  value: unknown,
): value is BookWorkspaceViewMode {
  return (
    typeof value === 'string' &&
    (BOOK_WORKSPACE_VIEW_MODES as readonly string[]).includes(value)
  );
}

/**
 * 解析工作台视图模式（ADR-0188 / ADR-0200 / ADR-0229）：
 * - 显式 `?mode=overview|edit|preview|launch` 优先；
 * - 兼容深链 `?panel=cover|layout`、`?target=...`、`?node=...` 自动落入 `'edit'`；
 * - 兼容 `?step=editions` 落入 `'preview'`；
 * - 其余默认 `'overview'`（谱书前置总览页）。
 */
export function resolveBookWorkspaceViewMode(
  search: Pick<
    BookWorkspaceSearch,
    'mode' | 'panel' | 'target' | 'node' | 'step'
  >,
): BookWorkspaceViewMode {
  if (isBookWorkspaceViewMode(search.mode)) {
    return search.mode;
  }
  if (
    search.panel === 'cover' ||
    search.panel === 'layout' ||
    Boolean(search.target) ||
    Boolean(search.node)
  ) {
    return 'edit';
  }
  if (search.step === 'editions') {
    return 'preview';
  }
  return 'overview';
}

export function isBookWorkspaceUrlTarget(
  value: unknown,
): value is BookWorkspaceUrlTarget {
  return (
    typeof value === 'string' &&
    (BOOK_WORKSPACE_URL_TARGETS as readonly string[]).includes(value)
  );
}

/**
 * 校验并规范化 `/projects/:projectId/books` 的 URL 搜索参数（ADR-0099 / ADR-0107 / ADR-0188 / ADR-0200 / ADR-0229）。
 * 仅保留白名单步骤、面板模式、总览/编辑/预览/启动模式、选区 target 与谱书标识。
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
  if (isBookWorkspacePanel(search.panel)) {
    result.panel = search.panel;
  }
  if (isBookWorkspaceViewMode(search.mode)) {
    result.mode = search.mode;
  }
  if (isBookWorkspaceUrlTarget(search.target)) {
    result.target = search.target;
  }
  if (typeof search.node === 'string' && search.node.trim().length > 0) {
    result.node = search.node.trim();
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

import type { BookIndexColumnCount } from '@yunpu/shared';
import type { StrokeIndexGroup } from './chineseIndexGrouper';

const CN_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

function toChineseNumber(n: number): string {
  const num = Math.max(0, Math.floor(n));
  if (num < 10) return CN_DIGITS[num] ?? String(num);
  if (num === 10) return '十';
  if (num < 20) return `十${CN_DIGITS[num % 10] ?? ''}`;
  if (num < 100) {
    const tens = Math.floor(num / 10);
    const ones = num % 10;
    return `${CN_DIGITS[tens] ?? ''}十${ones > 0 ? (CN_DIGITS[ones] ?? '') : ''}`;
  }
  return String(num)
    .split('')
    .map((d) => CN_DIGITS[Number(d)] ?? d)
    .join('');
}

function formatCompactPageNo(
  pageNo: number,
  style: 'chinese' | 'arabic',
): string {
  if (!Number.isFinite(pageNo) || pageNo <= 0) return '';
  const rounded = Math.round(pageNo);
  return style === 'chinese' ? toChineseNumber(rounded) : String(rounded);
}

export interface IndexLayoutRowInput {
  name: string;
  generation: number;
  fatherName: string;
  pageRef: number;
}

export type HorizontalIndexItem =
  | {
      kind: 'stroke';
      key: string;
      strokeCount: number;
      label: string;
    }
  | {
      kind: 'initial';
      key: string;
      initial: string;
      label: string;
    }
  | {
      kind: 'entry';
      key: string;
      name: string;
      generation: number;
      generationLabel: string;
      pageRef: number;
      compactPageLabel: string;
    };

export type VerticalIndexSlot =
  | {
      kind: 'generation';
      key: string;
      generation: number;
      label: string;
    }
  | {
      kind: 'stroke';
      key: string;
      strokeCount: number;
      label: string;
    }
  | {
      kind: 'initial';
      key: string;
      initial: string;
    }
  | {
      kind: 'entry';
      key: string;
      name: string;
      generation: number;
      generationLabel: string;
      pageRef: number;
      compactPageLabel: string;
    };

export interface VerticalIndexTier {
  tierIndex: number;
  slots: VerticalIndexSlot[];
}

export interface VerticalIndexLayout {
  flow: 'ltr';
  tierCount: number;
  slotsPerTier: number;
  tiers: VerticalIndexTier[];
}

const HORIZONTAL_WEIGHT = {
  stroke: 1.55,
  initial: 1.15,
  entry: 1.0,
} as const;

export function normalizeIndexColumnCount(
  columns: number | undefined,
): BookIndexColumnCount {
  if (typeof columns !== 'number' || !Number.isFinite(columns)) return 4;
  const clamped = Math.max(3, Math.min(6, Math.round(columns)));
  return clamped as BookIndexColumnCount;
}

/**
 * Computes deterministic page capacity (number of person entries per page)
 * aligned with both Web preview and Canvas/PDF index renderers (ADR-0188).
 */
export function computeIndexRowsPerPage(
  tableDirection: 'horizontal' | 'vertical',
  columns: number | undefined,
): number {
  const cols = normalizeIndexColumnCount(columns);
  if (tableDirection === 'vertical') {
    const tierCount = cols >= 4 ? 3 : 2;
    const entriesPerTier = cols * 3 + 2; // reserves room for stroke/initial vertical markers
    return tierCount * entriesPerTier;
  }
  return cols * 18;
}

/**
 * Formats a compact generation tag for index disambiguation (e.g. "五世").
 */
export function formatCompactIndexGenLabel(
  generation: number | undefined,
): string {
  if (typeof generation !== 'number' || !Number.isFinite(generation) || generation <= 0) {
    return '';
  }
  return `${toChineseNumber(Math.round(generation))}世`;
}

function flattenStrokeGroupsToHorizontalItems(
  groups: readonly StrokeIndexGroup<IndexLayoutRowInput>[],
  pageNumberStyle: 'chinese' | 'arabic',
): HorizontalIndexItem[] {
  const flat: HorizontalIndexItem[] = [];
  for (const g of groups) {
    flat.push({
      kind: 'stroke',
      key: `stroke-${g.strokeCount}`,
      strokeCount: g.strokeCount,
      label: g.strokeLabel,
    });
    for (const ig of g.initialGroups) {
      flat.push({
        kind: 'initial',
        key: `init-${g.strokeCount}-${ig.initial}`,
        initial: ig.initial,
        label: ig.initial,
      });
      ig.rows.forEach((r, idx) => {
        flat.push({
          kind: 'entry',
          key: `row-${g.strokeCount}-${ig.initial}-${r.name}-${r.generation}-${r.pageRef}-${idx}`,
          name: r.name,
          generation: r.generation,
          generationLabel: formatCompactIndexGenLabel(r.generation),
          pageRef: r.pageRef,
          compactPageLabel: formatCompactPageNo(r.pageRef, pageNumberStyle),
        });
      });
    }
  }
  return flat;
}

/**
 * Deterministic top-to-bottom, left-to-right N-column partition for horizontal
 * index tables with orphan-header prevention (never strands a stroke or initial
 * header at the bottom of a column). Shared 1:1 by Web Preview & PDF (ADR-0188).
 */
export function buildHorizontalIndexColumns(
  groups: readonly StrokeIndexGroup<IndexLayoutRowInput>[],
  columns: number | undefined,
  pageNumberStyle: 'chinese' | 'arabic',
): HorizontalIndexItem[][] {
  const colCount = normalizeIndexColumnCount(columns);
  const result: HorizontalIndexItem[][] = Array.from(
    { length: colCount },
    () => [],
  );
  const flat = flattenStrokeGroupsToHorizontalItems(groups, pageNumberStyle);
  if (flat.length === 0) return result;

  const totalWeight = flat.reduce(
    (sum, item) => sum + HORIZONTAL_WEIGHT[item.kind],
    0,
  );
  // Target balanced column height with a comfortable floor so short pages fill
  // left-to-right cleanly without stretching across empty columns.
  const targetColWeight = Math.max(12, Math.ceil((totalWeight / colCount) * 1.04));

  let colIdx = 0;
  let usedWeight = 0;

  for (let i = 0; i < flat.length; i++) {
    const item = flat[i]!;
    const itemW = HORIZONTAL_WEIGHT[item.kind];
    // Orphan prevention: a stroke header needs room for itself + initial + 1 entry;
    // an initial header needs room for itself + 1 entry.
    const lookaheadW =
      item.kind === 'stroke'
        ? HORIZONTAL_WEIGHT.stroke +
          HORIZONTAL_WEIGHT.initial +
          HORIZONTAL_WEIGHT.entry
        : item.kind === 'initial'
          ? HORIZONTAL_WEIGHT.initial + HORIZONTAL_WEIGHT.entry
          : itemW;

    if (
      colIdx < colCount - 1 &&
      usedWeight > 0 &&
      usedWeight + lookaheadW > targetColWeight
    ) {
      colIdx += 1;
      usedWeight = 0;
    }

    result[colIdx]!.push(item);
    usedWeight += itemW;
  }

  return result;
}

/**
 * Stable sort for vertical generation-grouped index tables:
 * ascending generation order while preserving intra-generation lineage ordering.
 */
export function sortIndexRowsByGeneration<T extends { generation: number }>(
  rows: readonly T[],
): T[] {
  return rows
    .map((row, idx) => ({ row, idx }))
    .sort((a, b) => {
      const ga = Number.isFinite(a.row.generation) ? a.row.generation : 0;
      const gb = Number.isFinite(b.row.generation) ? b.row.generation : 0;
      if (ga !== gb) return ga - gb;
      return a.idx - b.idx;
    })
    .map((item) => item.row);
}

function extractRowsFromVerticalInput(
  input:
    | readonly IndexLayoutRowInput[]
    | readonly StrokeIndexGroup<IndexLayoutRowInput>[],
): IndexLayoutRowInput[] {
  if (input.length === 0) return [];
  const first = input[0] as
    | IndexLayoutRowInput
    | StrokeIndexGroup<IndexLayoutRowInput>;
  if ('initialGroups' in first) {
    const out: IndexLayoutRowInput[] = [];
    for (const g of input as readonly StrokeIndexGroup<IndexLayoutRowInput>[]) {
      for (const ig of g.initialGroups) {
        for (const r of ig.rows) out.push(r);
      }
    }
    return out;
  }
  return [...(input as readonly IndexLayoutRowInput[])];
}

/**
 * Deterministic tiered vertical index layout (上下分层 × 层内自左向右竖列 × 按世代牌匾分组):
 * Reading order: Tier 0 (top) Left→Right → Tier 1 (middle) Left→Right → Tier 2 (bottom) Left→Right.
 * Shared 1:1 by Web Preview & PDF.
 */
export function buildVerticalIndexTiers(
  input:
    | readonly IndexLayoutRowInput[]
    | readonly StrokeIndexGroup<IndexLayoutRowInput>[],
  columns: number | undefined,
  pageNumberStyle: 'chinese' | 'arabic',
): VerticalIndexLayout {
  const colCount = normalizeIndexColumnCount(columns);
  const sortedRows = sortIndexRowsByGeneration(
    extractRowsFromVerticalInput(input),
  );
  const flat: VerticalIndexSlot[] = [];

  let currentGen: number | null = null;
  sortedRows.forEach((r, idx) => {
    const gen = Number.isFinite(r.generation) ? Math.round(r.generation) : 0;
    const genLabel = formatCompactIndexGenLabel(gen) || '未分世';
    if (currentGen !== gen) {
      currentGen = gen;
      flat.push({
        kind: 'generation',
        key: `v-gen-${gen}-${idx}`,
        generation: gen,
        label: genLabel,
      });
    }
    flat.push({
      kind: 'entry',
      key: `v-row-${gen}-${r.name}-${r.pageRef}-${idx}`,
      name: r.name,
      generation: gen,
      generationLabel: genLabel,
      pageRef: r.pageRef,
      compactPageLabel: formatCompactPageNo(r.pageRef, pageNumberStyle),
    });
  });

  const baseTiers = colCount >= 4 ? 3 : 2;
  const tierCount = flat.length <= 16 ? Math.min(2, baseTiers) : baseTiers;
  const minSlotsPerTier = colCount * 3 + 4;
  const slotsPerTier = Math.max(
    minSlotsPerTier,
    Math.ceil((flat.length / tierCount) * 1.05),
  );

  const tiers: VerticalIndexTier[] = Array.from(
    { length: tierCount },
    (_, tierIndex) => ({ tierIndex, slots: [] }),
  );

  if (flat.length === 0) {
    return { flow: 'ltr', tierCount, slotsPerTier, tiers };
  }

  let tierIdx = 0;
  for (let i = 0; i < flat.length; i++) {
    const slot = flat[i]!;
    const currentSlots = tiers[tierIdx]!.slots;
    const lookahead =
      slot.kind === 'generation'
        ? 2
        : slot.kind === 'stroke'
          ? 3
          : slot.kind === 'initial'
            ? 2
            : 1;

    if (
      tierIdx < tierCount - 1 &&
      currentSlots.length > 0 &&
      currentSlots.length + lookahead > slotsPerTier
    ) {
      tierIdx += 1;
    }

    tiers[tierIdx]!.slots.push(slot);
  }

  const actualMaxSlots = Math.max(
    minSlotsPerTier,
    ...tiers.map((t) => t.slots.length),
  );

  return {
    flow: 'ltr',
    tierCount,
    slotsPerTier: actualMaxSlots,
    tiers,
  };
}

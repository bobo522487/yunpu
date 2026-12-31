import {
  resolveBookProseTypography,
  resolveDefaultArticleDirection,
  type BookEulerChartMode,
  type BookGenerationTitleBorderStyle,
  type BookIndexColumnCount,
  type BookWritingDirection,
  type ResolvedBookProseTypography,
} from '@yunpu/shared';
import {
  normalizeCompiledPage,
  toChineseNumeral,
} from '@yunpu/genealogy-core';
import { formatPageNumberLabel } from '@/lib/banxinTypography';
import type {
  BookCanvasGridLayout,
  BookLayoutConfig,
  BookWidgetInstance,
  CanvasWidgetResolvedData,
  BookLineageLineColor,
  BookLineagePersonPageRef,
  BookLineageTreeVariant,
  BookRecord,
  CompiledLineageEntry,
  CompiledPage,
  EulerRegisterPageData,
  VerticalCrossPageBus,
} from '../types';
import {
  resolvePageChromeSpec,
  type PageChromeSpec,
} from './banxinChromeModel';
import {
  mergeBiographyRunsWithBoldNames,
  partitionChildrenRefsBySex,
  splitInlinePageRefSpans,
  type BiographyTextSpan,
} from './bookBiographyHighlight';
import type { BanxinSide } from './bookFlipReaderModel';
import {
  resolveBookLayoutOptions,
  type ResolvedBookLayoutOptions,
} from './bookLayoutPresets';
import { buildFallbackEulerGridPage } from './eulerRegisterLayout';
import {
  getLineageStyleStrategy,
  type ChartGeometryKind,
  type RegisterLayoutKind,
} from './lineageStyleStrategy';
import {
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
  resolveDiaoxianSpouseItems,
} from './bookSpouseFormat';
import { normalizeVerticalArticleImageHtml } from './bookArticleBlocks';
import {
  buildHorizontalIndexColumns,
  buildVerticalIndexTiers,
  normalizeIndexColumnCount,
  type HorizontalIndexItem,
  type VerticalIndexLayout,
} from './bookIndexLayout';
import {
  EDITOR_CSS_PX_PER_MM,
  formatCompactPageNo,
  formatTocPageNumber,
  clampTocLevel,
  resolveTocFormat,
  resolveTocTypography,
  type ResolvedTocFormat,
  type ResolvedTocTypography,
  normalizeBookArticleHtml,
  resolveArticleMetrics,
  resolveVerticalArticleHeaderMetrics,
  shouldSuppressArticlePageTitle,
  VERTICAL_MIN_COL_PITCH_RATIO,
  type ArticleMetrics,
  type VerticalArticleHeaderMetrics,
} from './bookTypesettingEngine';
import {
  groupIndexRowsByStrokeAndPinyin,
  type StrokeIndexGroup,
} from './chineseIndexGrouper';

type CompiledTreePerson = NonNullable<CompiledPage['treePersons']>[number];
export type SpouseFallbackLine = NonNullable<
  ReturnType<typeof formatSpouseFallbackLine>
>;

/**
 * 谱书内页统一无像素渲染场景 IR（ADR-0122）：
 * 消除 `CompiledPageRenderer`（DOM）与 `bookPdfGenerator`（Canvas PDF）之间重复的
 * 页型分支、目录回退、标头去重、检索分组、吊线排向与世系表世次分块计算。
 */

const CN_COUNT_DIGITS = [
  '〇',
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
];

export function toChineseCountWord(n: number): string {
  return n >= 0 && n <= 10 ? (CN_COUNT_DIGITS[n] ?? String(n)) : String(n);
}

export interface TocSceneEntry {
  key: string;
  title: string;
  sectionLabel: string;
  level: number;
  pageNo: number;
  pageNumberLabel: string;
  verticalPageLabel?: string;
  showSectionPrefix: boolean;
  indentMm?: number;
}

export interface TocPageScene {
  kind: 'toc';
  heading: string;
  isModernStyle: boolean;
  direction: 'vertical' | 'horizontal';
  typography?: ResolvedTocTypography;
  format?: ResolvedTocFormat;
  entries: TocSceneEntry[];
}

export interface ArticleHeaderLayoutMetrics
  extends VerticalArticleHeaderMetrics {
  titleBottomPx: number;
  authorBottomPx: number;
  verticalLineHeight: number;
}

export interface ArticlePageScene {
  kind: 'article';
  normalizedHtml: string;
  suppressTitle: boolean;
  rawTitle: string;
  rawAuthor: string;
  visibleTitle: string;
  visibleAuthor: string;
  isModernCenter: boolean;
  writingDirection: BookWritingDirection;
  metricsPxPerMm?: number;
  metrics?: ArticleMetrics;
  headerMetrics?: ArticleHeaderLayoutMetrics;
}

export interface LineageIndexClassicRow {
  key: string;
  generation: number;
  generationLabel: string;
  name: string;
  fatherName: string;
  refLabel: string;
  compactRefLabel: string;
  pageNumberLabel: string;
  targetPageNo: number;
}

export interface LineageIndexPageScene {
  kind: 'lineage_index';
  title: string;
  isModernStrokeLayout: boolean;
  columns: BookIndexColumnCount;
  tableDirection: 'horizontal' | 'vertical';
  strokeGroups: StrokeIndexGroup[];
  classicalRows: LineageIndexClassicRow[];
  verticalLayout?: VerticalIndexLayout;
  horizontalColumns?: HorizontalIndexItem[][];
}

export interface LineageTreePageScene {
  kind: 'lineage_tree';
  title: string;
  direction: 'horizontal' | 'vertical';
  variant: BookLineageTreeVariant;
  chartGeometry: ChartGeometryKind;
  eulerChartMode: BookEulerChartMode;
  generationTitleBorderStyle?: BookGenerationTitleBorderStyle;
  generationsPerPage: number;
  showSpouse: boolean;
  lineColor?: BookLineageLineColor;
  personPageRefMode?: BookLineagePersonPageRef;
  persons: CompiledTreePerson[];
  typography: ResolvedBookProseTypography;
  generations?: number[];
  crossPageBuses?: VerticalCrossPageBus[];
  showTierPlaques?: boolean;
}

export interface LineageTableChildSceneItem {
  name: string;
  pageRef?: number;
  compactPageNo: string;
  annotation?: string;
}

export interface LineageTableMemberScene {
  id: string;
  key: string;
  generation: number;
  branchHeader?: string;
  name: string;
  fatherName: string;
  fatherPageRef?: number;
  fatherCompactPageNo: string;
  chartPageRef?: number;
  chartCompactPageNo: string;
  isSpouseRow: boolean;
  identityLabel: string;
  rank: string;
  avatarUrl?: string;
  hasRenderedBio: boolean;
  bioSpans: BiographyTextSpan[];
  secondaryKinshipNotes: string[];
  spouseFallback: SpouseFallbackLine | null;
  sons: LineageTableChildSceneItem[];
  daughters: LineageTableChildSceneItem[];
  sonsCountLabel: string;
  daughtersCountLabel: string;
  bracketGenerationLabel: string;
  fatherText: string;
  summaryText: string;
}

export interface LineageTableGenerationGroup {
  key: string;
  generation: number;
  chineseGenerationLabel: string;
  branchHeader?: string;
  entries: LineageTableMemberScene[];
}

export interface LineageTablePageScene {
  kind: 'lineage_table';
  generationTitleBorderStyle?: BookGenerationTitleBorderStyle;
  variant: RegisterLayoutKind;
  title: string;
  genRangeLabel: string;
  showBiography: boolean;
  photoDisplayMode: ResolvedBookLayoutOptions['photoDisplayMode'];
  minGen: number;
  classicalTierCount: number;
  groups: LineageTableGenerationGroup[];
  classicalEntries: LineageTableMemberScene[];
  typography: ResolvedBookProseTypography;
  eulerGridPage?: EulerRegisterPageData;
}

export interface CanvasPageScene {
  kind: 'canvas_page';
  title: string;
  sourceNodeId?: string;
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
}

export type PageBodyRenderScene =
  | TocPageScene
  | ArticlePageScene
  | LineageIndexPageScene
  | LineageTreePageScene
  | LineageTablePageScene
  | CanvasPageScene;

export interface PageRenderScene {
  chrome: PageChromeSpec;
  resolved: ResolvedBookLayoutOptions;
  pageNumberStyle: BookLayoutConfig['pageNumberStyle'];
  body: PageBodyRenderScene;
}

export function deriveFallbackTocEntries(
  allPages: CompiledPage[],
): NonNullable<CompiledPage['tocEntries']> {
  const derived: NonNullable<CompiledPage['tocEntries']> = [];
  const seen = new Set<string>();
  for (const pg of allPages) {
    if (
      pg.type === 'cover' ||
      pg.type === 'title_page' ||
      pg.type === 'copyright' ||
      pg.type === 'back_cover' ||
      pg.type === 'toc'
    ) {
      continue;
    }
    const rawTitle = (pg.title || pg.eyebrowTitle || '').trim();
    if (!rawTitle) continue;
    const key = `${pg.sourceNodeId || rawTitle}::${pg.type}`;
    if (seen.has(key)) continue;
    seen.add(key);
    derived.push({
      title: rawTitle,
      sectionLabel: pg.eyebrowTitle || '',
      pageNo: pg.pageNo,
      level: 2,
    });
  }
  return derived;
}

export function buildDiaoxianSpouseCaptionForNode(
  spousesText: string | undefined,
  showTreeSpouse: boolean,
  maxLen: number,
): string | undefined {
  return showTreeSpouse
    ? formatDiaoxianSpouseCaption(spousesText, maxLen)
    : undefined;
}

export { resolveDiaoxianSpouseItems };

function buildArticleHeaderLayoutMetrics(
  metrics: ArticleMetrics,
  hasVisibleAuthor: boolean,
): ArticleHeaderLayoutMetrics {
  const verticalHeader = resolveVerticalArticleHeaderMetrics(metrics);
  return {
    ...verticalHeader,
    titleBottomPx: Math.round(
      metrics.titleFont * (hasVisibleAuthor ? 0.55 : 1.15),
    ),
    authorBottomPx: Math.round(metrics.authorFont * 1.2),
    verticalLineHeight: Math.max(
      VERTICAL_MIN_COL_PITCH_RATIO,
      metrics.lineRatio,
    ),
  };
}

export function resolveArticlePageLayoutMetrics(
  scene: ArticlePageScene,
  layout: BookLayoutConfig,
  pxPerMm: number,
): { metrics: ArticleMetrics; headerMetrics: ArticleHeaderLayoutMetrics } {
  if (
    scene.metrics &&
    scene.headerMetrics &&
    scene.metricsPxPerMm === pxPerMm
  ) {
    return {
      metrics: scene.metrics,
      headerMetrics: scene.headerMetrics,
    };
  }
  const metrics = resolveArticleMetrics(
    layout,
    pxPerMm,
    scene.writingDirection,
  );
  return {
    metrics,
    headerMetrics: buildArticleHeaderLayoutMetrics(
      metrics,
      Boolean(scene.visibleAuthor),
    ),
  };
}

export function resolveIndexPageLayout(
  scene: LineageIndexPageScene,
  pageNumberStyle: 'chinese' | 'arabic',
): {
  colCount: BookIndexColumnCount;
  strokeGroups: StrokeIndexGroup[];
  verticalLayout: VerticalIndexLayout | null;
  horizontalColumns: HorizontalIndexItem[][] | null;
} {
  const colCount = normalizeIndexColumnCount(scene.columns);
  const strokeGroups =
    scene.strokeGroups.length > 0
      ? scene.strokeGroups
      : groupIndexRowsByStrokeAndPinyin(
          scene.classicalRows.map((r) => ({
            name: r.name,
            generation: r.generation,
            fatherName: r.fatherName,
            pageRef: r.targetPageNo,
          })),
        );
  if (scene.tableDirection === 'vertical') {
    const verticalInput =
      scene.classicalRows.length > 0
        ? scene.classicalRows.map((r) => ({
            name: r.name,
            generation: r.generation,
            fatherName: r.fatherName,
            pageRef: r.targetPageNo,
          }))
        : strokeGroups;
    return {
      colCount,
      strokeGroups,
      verticalLayout:
        scene.verticalLayout ??
        buildVerticalIndexTiers(verticalInput, colCount, pageNumberStyle),
      horizontalColumns: null,
    };
  }
  return {
    colCount,
    strokeGroups,
    verticalLayout: null,
    horizontalColumns:
      scene.horizontalColumns ??
      buildHorizontalIndexColumns(strokeGroups, colCount, pageNumberStyle),
  };
}

export function buildPageRenderScene(options: {
  page: CompiledPage;
  book: BookRecord;
  layout: BookLayoutConfig;
  resolvedHall?: string;
  banxinSide?: BanxinSide;
  allPages?: CompiledPage[];
  pxPerMm?: number;
}): PageRenderScene {
  const {
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
    allPages = [],
    pxPerMm = EDITOR_CSS_PX_PER_MM,
  } = options;
  const resolved = resolveBookLayoutOptions(layout);
  const chrome = resolvePageChromeSpec({
    page,
    book,
    layout,
    resolvedHall,
    banxinSide,
  });
  const pageNumberStyle = layout.pageNumberStyle;
  const vm = normalizeCompiledPage(page, Math.max(0, (page.pageNo || 1) - 1));
  const isModernMode = chrome.isModernBook;
  const showLineageHeading = resolved.headerStyle === 'none';

  let body: PageBodyRenderScene;

  if (vm.type === 'toc') {
    const rawEntries =
      vm.tocEntries.length > 0
        ? vm.tocEntries
        : deriveFallbackTocEntries(allPages).map((entry, idx) => ({
            key: `fallback-toc-${idx}-${entry.pageNo}`,
            title: entry.title,
            sectionLabel: entry.sectionLabel ?? '',
            level: entry.level ?? 2,
            pageNo: entry.pageNo,
          }));
    const rawExplicit = page.title?.trim() ?? '';
    const isContinuationToc = page.title === '';
    const heading = isContinuationToc
      ? ''
      : rawExplicit && rawExplicit !== '谱书总目'
        ? rawExplicit
        : '目录';
    const tocTypography = resolveTocTypography(layout);
    const tocFormat = resolveTocFormat(layout);
    body = {
      kind: 'toc',
      heading,
      isModernStyle: isModernMode,
      direction: resolved.tocStyle,
      typography: tocTypography,
      format: tocFormat,
      entries: rawEntries
        .filter((entry) => tocFormat.levels[clampTocLevel(entry.level)].visible)
        .map((entry) => {
          const clampedLevel = clampTocLevel(entry.level);
          const pageLabel = layout.tocPageNumberStyle
            ? formatTocPageNumber(entry.pageNo, layout.tocPageNumberStyle)
            : formatPageNumberLabel(entry.pageNo, pageNumberStyle);
          return {
            ...entry,
            level: clampedLevel,
            pageNumberLabel: pageLabel,
            verticalPageLabel: pageLabel,
            showSectionPrefix: false,
            indentMm: tocFormat.levels[clampedLevel].indentMm,
          };
        }),
    };
  } else if (vm.type === 'canvas_page') {
    body = {
      kind: 'canvas_page',
      title: page.title || page.headerTitle || '组件页',
      sourceNodeId: page.sourceNodeId,
      gridLayout: page.canvasPage?.gridLayout ?? 'single',
      preset: page.canvasPage?.preset,
      direction: page.canvasPage?.direction,
      backgroundColor: page.canvasPage?.backgroundColor,
      backgroundImage: page.canvasPage?.backgroundImage,
      widgets: page.canvasPage?.widgets ?? [],
      stats: page.canvasPage?.stats,
      qrImageDataUrl: page.canvasPage?.qrImageDataUrl,
      resolvedWidgets: page.canvasPage?.resolvedWidgets,
    };
  } else if (vm.type === 'lineage_index') {
    const effectiveStyle = page.lineageStyle ?? layout.lineageStyle;
    const isModernStrokeLayout =
      effectiveStyle === 'modern_double' || isModernMode;
    const rawRows = page.indexRows ?? [];
    const normalizedIndexColumns = normalizeIndexColumnCount(
      resolved.indexTableColumns,
    );
    const indexStrokeGroups = groupIndexRowsByStrokeAndPinyin(rawRows);
    body = {
      kind: 'lineage_index',
      title: showLineageHeading ? page.title || '检索表' : '',
      isModernStrokeLayout,
      columns: normalizedIndexColumns,
      tableDirection: resolved.indexTableStyle,
      strokeGroups: indexStrokeGroups,
      ...(resolved.indexTableStyle === 'vertical'
        ? {
            verticalLayout: buildVerticalIndexTiers(
              rawRows,
              normalizedIndexColumns,
              pageNumberStyle,
            ),
          }
        : {
            horizontalColumns: buildHorizontalIndexColumns(
              indexStrokeGroups,
              normalizedIndexColumns,
              pageNumberStyle,
            ),
          }),
      classicalRows: vm.indexRows.map((row, idx) => {
        const raw = rawRows[idx];
        const targetPageNo = row.targetPageNo || raw?.pageRef || 0;
        return {
          key: row.key,
          generation: raw?.generation ?? 1,
          generationLabel: row.generationLabel,
          name: row.name,
          fatherName: row.fatherName,
          refLabel: row.refLabel,
          compactRefLabel: formatCompactPageNo(targetPageNo, pageNumberStyle),
          pageNumberLabel: formatPageNumberLabel(
            targetPageNo || 1,
            pageNumberStyle,
          ),
          targetPageNo,
        };
      }),
    };
  } else if (vm.type === 'lineage_tree') {
    const direction = resolved.lineageTreeStyle;
    body = {
      kind: 'lineage_tree',
      title: showLineageHeading ? (page.title ?? '世系图').trim() : '',
      direction,
      variant: resolved.lineageTreeVariant,
      chartGeometry: page.chartGeometry ?? resolved.chartGeometry,
      eulerChartMode: page.eulerChartMode ?? resolved.eulerChartMode,
      generationTitleBorderStyle: resolved.generationTitleBorderStyle,
      generationsPerPage:
        resolved.lineageTreeGenerations || (direction === 'horizontal' ? 6 : 5),
      showSpouse: resolved.showTreeSpouse,
      ...(resolved.lineageLineColor ? { lineColor: resolved.lineageLineColor } : {}),
      ...(resolved.lineagePersonPageRef ? { personPageRefMode: resolved.lineagePersonPageRef } : {}),
      persons: page.treePersons ?? [],
      typography: resolveBookProseTypography(layout),
      ...(page.treeGenerations ? { generations: page.treeGenerations } : {}),
      ...(page.treeCrossPageBuses
        ? { crossPageBuses: page.treeCrossPageBuses }
        : {}),
      ...(page.showTierPlaques !== undefined
        ? { showTierPlaques: page.showTierPlaques }
        : {}),
    };
  } else if (vm.type === 'lineage_table') {
    const effectiveStyle = page.lineageStyle ?? layout.lineageStyle;
    const styleStrategy = getLineageStyleStrategy(effectiveStyle);
    const registerVariant = styleStrategy.resolveRegisterLayout(
      resolved.registerDirection,
      resolved.headerStyle,
      resolved.registerStyle,
    );
    const isModernTable = registerVariant === 'modern_horizontal_table';
    const isModernBiography =
      registerVariant === 'modern_horizontal_flow' || isModernTable;
    const rawEntries: CompiledLineageEntry[] = page.lineageEntries ?? [];

    const memberScenes: LineageTableMemberScene[] = rawEntries.map(
      (rawEntry, idx) => {
        const vmItem = vm.lineageEntries[idx];
        const summaryText = vmItem?.summaryText ?? rawEntry.summaryText ?? '';
        const hasRenderedBio = Boolean(resolved.showBiography && summaryText);
        const rawBioSpans = hasRenderedBio
          ? mergeBiographyRunsWithBoldNames(
              rawEntry.summaryRuns,
              summaryText,
              rawEntry.highlightNames,
            )
          : [];
        const bioSpans = isModernTable
          ? splitInlinePageRefSpans(rawBioSpans)
          : rawBioSpans;
        const secondaryKinshipNotes = hasRenderedBio
          ? (rawEntry.childrenRefs ?? [])
              .filter(
                (c) =>
                  Boolean(c.annotation) && !summaryText.includes(c.annotation!),
              )
              .map((c) => `${c.name}（${c.annotation}）`)
          : [];
        const spouseFallback = !hasRenderedBio
          ? formatSpouseFallbackLine(rawEntry)
          : null;
        const { sons, daughters } = partitionChildrenRefsBySex(
          rawEntry.childrenRefs,
        );
        const mapChild = (c: {
          name: string;
          pageRef?: number;
          annotation?: string;
        }): LineageTableChildSceneItem => ({
          name: c.name,
          pageRef: c.pageRef,
          compactPageNo: c.pageRef
            ? formatCompactPageNo(c.pageRef, pageNumberStyle)
            : '',
          ...(c.annotation ? { annotation: c.annotation } : {}),
        });
        return {
          id: rawEntry.id,
          key: vmItem?.key ?? `${rawEntry.id}-${idx}`,
          generation: rawEntry.generation,
          ...(rawEntry.branchHeader ? { branchHeader: rawEntry.branchHeader } : {}),
          name: vmItem?.name ?? rawEntry.name,
          fatherName: vmItem?.fatherName ?? rawEntry.fatherName ?? '',
          fatherPageRef: rawEntry.fatherPageRef,
          fatherCompactPageNo: rawEntry.fatherPageRef
            ? formatCompactPageNo(rawEntry.fatherPageRef, pageNumberStyle)
            : '',
          chartPageRef: rawEntry.chartPageRef,
          chartCompactPageNo: rawEntry.chartPageRef
            ? formatCompactPageNo(rawEntry.chartPageRef, pageNumberStyle)
            : '',
          isSpouseRow: Boolean(rawEntry.isSpouseRow),
          identityLabel: rawEntry.identityLabel ?? '',
          rank: rawEntry.rank ?? '',
          avatarUrl:
            resolved.photoDisplayMode !== 'none'
              ? rawEntry.avatarUrl
              : undefined,
          hasRenderedBio,
          bioSpans,
          secondaryKinshipNotes,
          spouseFallback,
          sons: sons.map(mapChild),
          daughters: daughters.map(mapChild),
          sonsCountLabel: `子${toChineseCountWord(sons.length)}`,
          daughtersCountLabel: `女${toChineseCountWord(daughters.length)}`,
          bracketGenerationLabel:
            vmItem?.bracketGenerationLabel ??
            `〔${toChineseNumeral(rawEntry.generation)}世〕`,
          fatherText: vmItem?.fatherText ?? '',
          summaryText,
        };
      },
    );

    // ADR-0141: Preserve exact entry order by grouping ONLY consecutive same-generation entries,
    // starting a fresh group whenever a branchHeader begins or generation changes.
    const groups: LineageTableGenerationGroup[] = [];
    for (const member of memberScenes) {
      const prev = groups[groups.length - 1];
      if (
        prev &&
        !member.branchHeader &&
        prev.generation === member.generation
      ) {
        prev.entries.push(member);
      } else {
        groups.push({
          key: `${groups.length}-${member.generation}`,
          generation: member.generation,
          chineseGenerationLabel: `${toChineseNumeral(member.generation)}世`,
          ...(member.branchHeader ? { branchHeader: member.branchHeader } : {}),
          entries: [member],
        });
      }
    }
    const gens = Array.from(
      new Set(memberScenes.map((m) => m.generation)),
    ).sort((a, b) => a - b);
    const genRangeLabel =
      gens.length > 1
        ? `  第${toChineseNumeral(gens[0])}世—第${toChineseNumeral(gens[gens.length - 1])}世`
        : '';

    const minGen = gens.length > 0 ? gens[0] : 1;
    const classicalTierCount = Math.min(
      6,
      Math.max(5, resolved.lineageTreeGenerations || 5),
    );
    const eulerGridPage =
      registerVariant === 'euler_vertical_grid' ||
      registerVariant === 'euler_horizontal_grid'
        ? (page.eulerGridPage ??
          buildFallbackEulerGridPage(
            memberScenes,
            minGen,
            classicalTierCount,
            layout,
            showLineageHeading,
            registerVariant === 'euler_horizontal_grid'
              ? 'horizontal'
              : 'vertical',
          ))
        : undefined;

    body = {
      kind: 'lineage_table',
      generationTitleBorderStyle: resolved.generationTitleBorderStyle,
      variant: registerVariant,
      title: showLineageHeading
        ? page.title || (isModernBiography ? '' : '世系表')
        : '',
      genRangeLabel: showLineageHeading ? genRangeLabel : '',
      showBiography: resolved.showBiography,
      photoDisplayMode: resolved.photoDisplayMode,
      minGen,
      classicalTierCount,
      groups,
      classicalEntries: memberScenes,
      typography: resolveBookProseTypography(layout),
      ...(eulerGridPage ? { eulerGridPage } : {}),
    };
  } else {
    const writingDirection =
      page.articleLayoutOverride?.direction ??
      page.writingDirection ??
      resolveDefaultArticleDirection(layout);
    const baseHtml = normalizeBookArticleHtml(vm.contentHtml);
    const normalizedHtml =
      writingDirection === 'vertical'
        ? normalizeVerticalArticleImageHtml(baseHtml)
        : baseHtml;
    const rawTitle = (page.title || '').trim();
    const rawAuthor = (page.author || '').trim();
    const suppressTitle = shouldSuppressArticlePageTitle(
      rawTitle,
      normalizedHtml,
    );
    const visibleTitle = suppressTitle ? '' : rawTitle;
    const visibleAuthor = suppressTitle ? '' : rawAuthor;
    const articleMetrics = resolveArticleMetrics(
      layout,
      pxPerMm,
      writingDirection,
    );
    const articleHeaderMetrics = buildArticleHeaderLayoutMetrics(
      articleMetrics,
      Boolean(visibleAuthor),
    );
    body = {
      kind: 'article',
      normalizedHtml,
      suppressTitle,
      rawTitle,
      rawAuthor,
      visibleTitle,
      visibleAuthor,
      isModernCenter: isModernMode,
      writingDirection,
      metricsPxPerMm: pxPerMm,
      metrics: articleMetrics,
      headerMetrics: articleHeaderMetrics,
    };
  }

  return {
    chrome,
    resolved,
    pageNumberStyle,
    body,
  };
}

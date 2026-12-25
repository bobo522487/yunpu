import React from 'react';
import type { PageBodyRenderScene } from '../domain/bookPageScene';
import { getBookFontStack } from '../domain/bookTypesettingSpec';
import {
  alignSpouseGroupDotX,
  computeEulerTierMidY,
  computeHorizontalDiaoxianConnectors,
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianConnectors,
  computeVerticalDiaoxianLayout,
  formatEulerGenerationLabel,
  resolveCrossPageBusSpan,
  resolveDiaoxianNodeCaptions,
  resolveDiaoxianVariantSpec,
  type DiaoxianNodeAnchor,
} from '../domain/diaoxianLayout';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

const SERIF_FONT = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";
const HORIZONTAL_PLAQUE_HEADER_PX = 32;

const MicroBookPageIcon: React.FC = () => (
  <svg
    width="8"
    height="9"
    viewBox="0 0 10 12"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect
      x="0.75"
      y="0.75"
      width="8.5"
      height="10.5"
      rx="0.8"
      stroke="currentColor"
      strokeWidth="1"
    />
    <line x1="2.8" y1="3.4" x2="7.2" y2="3.4" stroke="currentColor" strokeWidth="0.9" />
    <line x1="2.8" y1="6" x2="7.2" y2="6" stroke="currentColor" strokeWidth="0.9" />
    <line x1="2.8" y1="8.6" x2="5.8" y2="8.6" stroke="currentColor" strokeWidth="0.9" />
  </svg>
);

const renderVerticalBracketedRef = (label: string) => label;

export interface DiaoxianFitMetrics {
  stepPx: number;
  contentHeightPx: number;
  scale: number;
}

export function computeDiaoxianFitMetrics(params: {
  count: number;
  baseStepPx: number;
  minStepPx: number;
  extraPaddingPx?: number;
  availableHeightPx: number | null;
}): DiaoxianFitMetrics {
  const safeCount = Math.max(1, params.count);
  const extra = params.extraPaddingPx ?? 0;

  if (params.availableHeightPx === null || params.availableHeightPx <= 0) {
    const contentHeightPx = Math.max(
      params.baseStepPx,
      safeCount * params.baseStepPx + extra,
    );
    return {
      stepPx: params.baseStepPx,
      contentHeightPx,
      scale: 1,
    };
  }

  const usableH = Math.max(1, params.availableHeightPx - extra);
  const fittedStep = Math.floor(usableH / safeCount);
  const stepPx = Math.max(
    params.minStepPx,
    Math.min(params.baseStepPx, fittedStep),
  );
  const contentHeightPx = Math.max(stepPx, safeCount * stepPx + extra);
  const scale =
    contentHeightPx > params.availableHeightPx
      ? Math.max(0.25, params.availableHeightPx / contentHeightPx)
      : 1;

  return {
    stepPx,
    contentHeightPx,
    scale,
  };
}

export interface VerticalNodeAnchorMetrics {
  dotCenterY: number;
  bottomY: number;
}

/**
 * Computes exact vertical dot center & bottom exit coordinates matching the DOM
 * layout of vertical diaoxian nodes so red connector lines never pierce names
 * or float away from dots when `topCaption` / `bottomCaption` vary.
 */
export function computeVerticalNodeAnchorMetrics(params: {
  tierTopY: number;
  tierHeightPx: number;
  hasTopCaption: boolean;
  hasBottomCaption: boolean;
  nameLength: number;
  isFirstTierLarge: boolean;
}): VerticalNodeAnchorMetrics {
  const topOffset = 2;
  const topCaptionH = params.hasTopCaption ? 12 : 0; // 10px line + 2px mb
  const dotSize = 6;
  const dotCenterY = params.tierTopY + topOffset + topCaptionH + dotSize / 2;
  const nameLinePx = (params.isFirstTierLarge ? 15 : 13) * 1.06;
  const nameH = Math.ceil(Math.max(1, params.nameLength) * nameLinePx);
  const bottomCaptionH = params.hasBottomCaption ? 12 : 0; // 2px mt + 10px line
  const rawBottomY =
    dotCenterY + dotSize / 2 + 2 + nameH + bottomCaptionH + 2;
  const bottomY = Math.min(params.tierTopY + params.tierHeightPx - 2, rawBottomY);
  return { dotCenterY, bottomY };
}

export const CompiledLineageTreeBody: React.FC<{
  body: Extract<PageBodyRenderScene, { kind: 'lineage_tree' }>;
  pageNumberStyle: 'chinese' | 'arabic';
  onJumpToPage?: (pageNo: number) => void;
}> = ({ body, pageNumberStyle, onJumpToPage }) => {
  const viewportRef = React.useRef<HTMLDivElement | null>(null);
  const [viewportHeight, setViewportHeight] = React.useState<number | null>(
    null,
  );

  React.useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const measure = () => {
      const h = Math.floor(el.clientHeight);
      setViewportHeight((prev) => {
        const next = h > 0 ? h : null;
        return prev === next ? prev : next;
      });
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [body.direction]);

  const rawPersons = body.persons;
  const variant = body.variant ?? 'style_1';
  const variantSpec = resolveDiaoxianVariantSpec(body.direction, variant);

  if (body.direction === 'horizontal') {
    const hLayout = computeHorizontalDiaoxianLayout(
      rawPersons,
      body.generationsPerPage,
      variantSpec.horizontalAlign,
    );
    const {
      minGen,
      colCount,
      totalRows,
      nodes,
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
    } = hLayout;
    const genCols = Array.from({ length: colCount }, (_, idx) => minGen + idx);

    const COL_UNIT = 56;
    const baseRowPx = variantSpec.isDetailed
      ? body.showSpouse
        ? 68
        : 54
      : body.showSpouse
        ? 54
        : 42;
    const minRowPx = variantSpec.isDetailed
      ? body.showSpouse
        ? 48
        : 36
      : body.showSpouse
        ? 38
        : 28;
    const hFit = computeDiaoxianFitMetrics({
      count: totalRows,
      baseStepPx: baseRowPx,
      minStepPx: minRowPx,
      extraPaddingPx: HORIZONTAL_PLAQUE_HEADER_PX + 10,
      availableHeightPx: viewportHeight,
    });
    const ROW_PX = hFit.stepPx;
    const DOT_R = 2.6;
    const DOT_CY_IN_ROW = variant === 'style_1' ? 19 : 11;
    const NAME_BOX_LEFT_IN_COL = 9;
    const NAME_BOX_W = 38;
    const PARENT_LINE_START_IN_COL = 48.5;
    const SPINE_X_IN_COL = 1.5;
    const svgW = colCount * COL_UNIT;
    const svgH = Math.max(ROW_PX, totalRows * ROW_PX + 10);
    const toPct = (x: number) => `${(x / svgW) * 100}%`;
    const treeTitleText = body.title;

    const computeRawDotCenterX = (colIdx: number, name: string) => {
      const colCenterX = colIdx * COL_UNIT + COL_UNIT / 2;
      const approxNameUnits = Math.min(
        NAME_BOX_W,
        Math.max(10, Array.from(name).length * 8.2),
      );
      return Math.max(
        colIdx * COL_UNIT + 5.5,
        colCenterX - approxNameUnits / 2 - 5.4,
      );
    };

    const anchors = new Map<string, DiaoxianNodeAnchor>();
    for (const n of nodes) {
      anchors.set(n.person.id, {
        dotX: computeRawDotCenterX(n.colIdx, n.person.name),
        y: n.rowIdx * ROW_PX + DOT_CY_IN_ROW,
        rightX: n.colIdx * COL_UNIT + PARENT_LINE_START_IN_COL,
        colIdx: n.colIdx,
      });
    }
    alignSpouseGroupDotX(spouseEdges, (id) => anchors.get(id));

    const connectorSegments = computeHorizontalDiaoxianConnectors({
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
      anchorStubNodes: nodes,
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: (colIdx, fallbackParentRightX, childColIdx) => {
        if (colIdx >= 0) {
          return colIdx * COL_UNIT + SPINE_X_IN_COL;
        }
        const parentStartX = fallbackParentRightX ?? 0;
        const targetCol = childColIdx ?? 0;
        return Math.max(
          parentStartX + 2,
          targetCol * COL_UNIT + SPINE_X_IN_COL,
        );
      },
      getAnchorStubStartX: (node) =>
        Math.max(0.5, node.colIdx * COL_UNIT + SPINE_X_IN_COL),
      contTopY: 0,
    });

    const renderHorizontalPlaque = (gen: number) => {
      const label = variantSpec.formatGenerationLabel(gen);
      if (body.generationTitleBorderStyle) {
        return (
          <GenerationTitlePlaque
            styleId={body.generationTitleBorderStyle}
            label={label}
            orientation="horizontal"
            size="xs"
            className="w-full"
          />
        );
      }
      if (variant === 'style_1') {
        return (
          <div
            className="h-[20px] flex items-center justify-center bg-[#fdfaf7] text-[#3a2520] text-center text-[10px] font-bold border border-[#c88c7e] outline outline-1 outline-offset-[-3px] outline-[#d9aba0] rounded-[1px] whitespace-nowrap"
            style={{ fontFamily: SERIF_FONT }}
          >
            {label}
          </div>
        );
      }
      if (variant === 'style_2') {
        return (
          <div
            className="h-[20px] flex items-center justify-center bg-[#1c1815] text-white text-center text-[10px] font-bold rounded-[5px] whitespace-nowrap"
            style={{ fontFamily: SERIF_FONT }}
          >
            {label}
          </div>
        );
      }
      return (
        <div
          className="h-[20px] flex items-center justify-center bg-[#1c1815] text-white text-center text-[10px] font-bold border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 rounded-[1px] whitespace-nowrap"
          style={{ fontFamily: SERIF_FONT }}
        >
          {label}
        </div>
      );
    };

    const secondaryNodeIds = new Set(
      rawPersons
        .filter((p) => Boolean(p.isDualHeirRef || p.isAdoptedOutRef))
        .map((p) => p.id),
    );
    const isSecondaryStub = (seg: { x2: number; y2: number }) => {
      for (const id of secondaryNodeIds) {
        const a = anchors.get(id);
        if (a && Math.abs(seg.x2 - a.dotX) < 1 && Math.abs(seg.y2 - a.y) < 1) {
          return true;
        }
      }
      return false;
    };
    // Horizontal diaoxian (modern_horizontal)
    return (
      <div
        className="h-full flex flex-col"
        data-diaoxian-direction="horizontal"
        data-diaoxian-variant={variant}
        data-chart-geometry={body.chartGeometry}
      >
        {treeTitleText && (
          <h2 className="text-[16px] font-bold text-center mb-2">
            {treeTitleText}
          </h2>
        )}
        <div
          ref={viewportRef}
          className="flex-1 min-h-0 overflow-hidden"
          data-testid="diaoxian-viewport-horizontal"
        >
          <div
            className="w-full"
            style={
              hFit.scale < 1
                ? {
                    transform: `scale(${hFit.scale})`,
                    transformOrigin: 'top center',
                  }
                : undefined
            }
          >
            <div
              className="grid mb-2"
              style={{
                gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))`,
              }}
            >
              {genCols.map((g) => (
                <div key={g} className="px-[2px]">
                  {renderHorizontalPlaque(g)}
                </div>
              ))}
            </div>
            <div
              className="relative w-full"
              style={{ height: `${svgH}px` }}
            >
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox={`0 0 ${svgW} ${svgH}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                data-testid="diaoxian-connectors-horizontal"
              >
                {connectorSegments.map((seg, idx) => {
                  const dashed = isSecondaryStub(seg);
                  return (
                    <line
                      key={`${seg.kind}-${idx}`}
                      x1={seg.x1}
                      y1={seg.y1}
                      x2={seg.x2}
                      y2={seg.y2}
                      stroke={dashed ? '#7a2e22' : '#c81e1e'}
                      strokeWidth="1.2"
                      strokeDasharray={dashed ? '4 3' : undefined}
                      vectorEffect="non-scaling-stroke"
                      data-testid={
                        seg.kind === 'spouse_bus'
                          ? 'diaoxian-spouse-bus'
                          : undefined
                      }
                    />
                  );
                })}
              </svg>
              {nodes.map(({ person: p, colIdx, rowIdx }) => {
                const isFemale = p.sex === 'female';
                const anchor = anchors.get(p.id);
                const dotCenterX =
                  anchor?.dotX ?? computeRawDotCenterX(colIdx, p.name);
                const dotCenterY =
                  anchor?.y ?? rowIdx * ROW_PX + DOT_CY_IN_ROW;
                const textLeftX = colIdx * COL_UNIT + NAME_BOX_LEFT_IN_COL;
                const textTop = rowIdx * ROW_PX + (variant === 'style_1' ? 1 : 3);
                const captions = resolveDiaoxianNodeCaptions({
                  person: p,
                  direction: 'horizontal',
                  variant,
                  pageNumberStyle,
                  showSpouse: body.showSpouse,
                });

                return (
                  <React.Fragment key={p.id}>
                    <span
                      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                        captions.isMissingPlaceholder
                          ? 'border border-dashed border-[#9c9288] bg-[#faf8f5] rounded-[2px]'
                          : `rounded-full ${
                              isFemale
                                ? 'bg-white border-[1.5px] border-[#c81e1e]'
                                : 'bg-[#c81e1e]'
                            }`
                      }`}
                      style={{
                        left: toPct(dotCenterX),
                        top: `${dotCenterY}px`,
                        width: `${DOT_R * 2}px`,
                        height: `${DOT_R * 2}px`,
                      }}
                    />
                    <div
                      className="absolute leading-tight text-center"
                      style={{
                        left: toPct(textLeftX),
                        top: `${textTop}px`,
                        width: toPct(NAME_BOX_W),
                      }}
                    >
                      {captions.parentContinuationName && (
                        <div className="text-[7.5px] leading-[9px] text-[#7a2e22] whitespace-nowrap">
                          {captions.parentContinuationName}
                        </div>
                      )}
                      {captions.topCaption && (
                        <div className="text-[8.5px] leading-[10px] text-[#6b635b] tabular-nums">
                          {captions.topCaption}
                        </div>
                      )}
                      <div
                        className={
                          captions.isMissingPlaceholder
                            ? 'text-[10.5px] leading-[15px] text-[#7c746a] border border-dashed border-[#9c9288] rounded-[2px] px-0.5'
                            : p.isSpouse
                              ? 'italic font-normal text-[11px] leading-[16px] text-[#4a423b] truncate'
                              : 'font-bold text-[12px] leading-[16px] text-[#1c1815] truncate'
                        }
                        style={{ fontFamily: SERIF_FONT }}
                        data-diaoxian-spouse={p.isSpouse ? 'true' : undefined}
                        data-diaoxian-missing={
                          captions.isMissingPlaceholder ? 'true' : undefined
                        }
                      >
                        {p.name}
                      </div>
                      {captions.kinshipNote && (
                        <div
                          className="text-[8px] leading-[10px] text-[#7a2e22] whitespace-nowrap"
                          data-testid="diaoxian-kinship-note"
                        >
                          {captions.kinshipNote}
                        </div>
                      )}
                      {captions.bottomCaption && (
                        <div className="text-[8.5px] leading-[10px] text-[#6b635b] tabular-nums">
                          {captions.bottomCaption}
                        </div>
                      )}
                      {captions.lifespanCaption && (
                        <div
                          className={`flex justify-center whitespace-nowrap tabular-nums leading-[11px] text-[#6b635b] ${
                            captions.lifespanCaption.length >= 13
                              ? 'text-[7.5px]'
                              : 'text-[8.5px]'
                          }`}
                          style={{ fontFamily: SERIF_FONT }}
                          data-testid="diaoxian-lifespan-caption"
                        >
                          {captions.lifespanCaption}
                        </div>
                      )}
                      {captions.spouseItems.length > 0 && (
                        <div
                          className="text-[10px] leading-[12.5px] mt-[1px] break-words"
                          style={{ fontFamily: SERIF_FONT }}
                          data-testid="diaoxian-spouse-caption"
                        >
                          {captions.spouseItems.map((sp, spIdx) => (
                            <span
                              key={`${sp.prefix}-${sp.name}-${spIdx}`}
                              className={
                                spIdx > 0
                                  ? 'ml-1 inline-block'
                                  : 'inline-block'
                              }
                            >
                              {sp.prefix && (
                                <span className="font-normal text-[#6b635b]">
                                  {sp.prefix}
                                </span>
                              )}
                              <span className="font-bold text-[#3a332d]">
                                {sp.name}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                      {captions.continuationForward && (
                        <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                          {onJumpToPage ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToPage(captions.continuationForward!.pageNo)
                              }
                              className="hover:text-primary cursor-pointer"
                            >
                              {captions.continuationForward.label}
                            </button>
                          ) : (
                            captions.continuationForward.label
                          )}
                        </div>
                      )}
                      {captions.continuationBack && (
                        <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                          {onJumpToPage ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToPage(captions.continuationBack!.pageNo)
                              }
                              className="hover:text-primary cursor-pointer"
                            >
                              {captions.continuationBack.label}
                            </button>
                          ) : (
                            captions.continuationBack.label
                          )}
                        </div>
                      )}
                    </div>
                  </React.Fragment>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 竖排吊线图：euler_grid（素纸无横格线，ADR-0186）vs su_beads（无横格垂珠体）
  const isEulerGrid = body.chartGeometry === 'euler_grid';
  const showPlaques = isEulerGrid ? body.showTierPlaques !== false : true;
  const chartFontFamily = isEulerGrid
    ? getBookFontStack(body.typography.body.fontFamily)
    : SERIF_FONT;
  const secondaryVerticalIds = new Set(
    rawPersons
      .filter((p) => Boolean(p.isDualHeirRef || p.isAdoptedOutRef))
      .map((p) => p.id),
  );
  // 欧式世数牌匾固定置于右侧（ADR-0186 Q5/Q8），不受 style_3 左牌匾开关干扰
  const isLeftBadge = isEulerGrid ? false : variantSpec.isLeftBadge;
  const vLayout = computeVerticalDiaoxianLayout(
    rawPersons,
    variantSpec.verticalMode,
    {
      showSpouse: body.showSpouse,
      isEulerChart: isEulerGrid,
      ...(isEulerGrid && body.generations?.length
        ? { fixedGenerations: body.generations }
        : {}),
    },
  );
  const SVG_W = 1000;
  const BADGE_PCT = showPlaques ? 12 : 0;
  const TREE_PCT = 100 - BADGE_PCT;
  const TREE_OFFSET_PCT = showPlaques && isLeftBadge ? BADGE_PCT : 0;
  const captionsByPersonId = new Map<
    string,
    ReturnType<typeof resolveDiaoxianNodeCaptions>
  >();
  let maxRequiredTierH = isEulerGrid ? 108 : variantSpec.isDetailed ? 76 : 74;
  for (const n of vLayout.nodes) {
    const captions = resolveDiaoxianNodeCaptions({
      person: n.person,
      direction: 'vertical',
      variant,
      pageNumberStyle,
      showSpouse: body.showSpouse,
      isEulerClassic: isEulerGrid,
    });
    captionsByPersonId.set(n.person.id, captions);
    if (isEulerGrid) {
      const isTopTier = n.tierIdx === 0;
      const topRefH = captions.continuationBack ? 46 : 0;
      const dotH = isTopTier ? 0 : 10;
      const nameCharPx = isTopTier ? 20 * 1.12 : 14.5 * 1.1;
      const nameH = Math.ceil(Math.max(1, Array.from(n.person.name).length) * nameCharPx);
      const footH = captions.continuationForward ? 48 : captions.bookPageRef ? 15 : 4;
      maxRequiredTierH = Math.max(maxRequiredTierH, topRefH + dotH + nameH + footH + 20);
    } else {
      const probe = computeVerticalNodeAnchorMetrics({
        tierTopY: 0,
        tierHeightPx: 400,
        hasTopCaption: Boolean(captions.topCaption),
        hasBottomCaption: Boolean(captions.bottomCaption),
        nameLength: Array.from(n.person.name).length,
        isFirstTierLarge: n.tierIdx === 0 && variant === 'style_1',
      });
      maxRequiredTierH = Math.max(maxRequiredTierH, probe.bottomY + 6);
    }
  }
  const baseTierH = Math.max(
    isEulerGrid ? 148 : variantSpec.isDetailed ? 96 : 88,
    maxRequiredTierH,
  );
  const minTierH = maxRequiredTierH;
  const vFit = computeDiaoxianFitMetrics({
    count: vLayout.generations.length,
    baseStepPx: baseTierH,
    minStepPx: minTierH,
    extraPaddingPx: 0,
    availableHeightPx: viewportHeight,
  });
  const TIER_H = vFit.stepPx;
  const svgH = Math.max(TIER_H, vLayout.generations.length * TIER_H);

  const toSvgX = (ratio: number) =>
    ((TREE_OFFSET_PCT + ratio * TREE_PCT) / 100) * SVG_W;

  // 欧式顶代可能含 ︵接X页︶，统一顶代基线并保证第 2–5 世圆圈严格水平齐平。
  const eulerTopTierHasAnyBack =
    isEulerGrid &&
    vLayout.nodes.some(
      (n) => n.tierIdx === 0 && Boolean(captionsByPersonId.get(n.person.id)?.continuationBack),
    );
  const EULER_TOP_DOT_PAD = eulerTopTierHasAnyBack ? 48 : 8;
  const EULER_SUB_DOT_PAD = 8;

  const verticalAnchorsById = new Map<string, VerticalNodeAnchorMetrics>();
  for (const n of vLayout.nodes) {
    const captions = captionsByPersonId.get(n.person.id)!;
    if (isEulerGrid) {
      const isTopTier = n.tierIdx === 0;
      const tierTop = n.tierIdx * TIER_H;
      const dotCenterY = isTopTier
        ? tierTop + EULER_TOP_DOT_PAD
        : tierTop + EULER_SUB_DOT_PAD + 3;
      const nameCharPx = isTopTier ? 20 * 1.12 : 14.5 * 1.1;
      const nameH = Math.ceil(Math.max(1, Array.from(n.person.name).length) * nameCharPx);
      const footH = captions.continuationForward ? 48 : captions.bookPageRef ? 15 : 2;
      const bottomY = Math.min(
        tierTop + TIER_H - 12,
        dotCenterY + (isTopTier ? 0 : 6) + 2 + nameH + footH + 2,
      );
      verticalAnchorsById.set(n.person.id, { dotCenterY, bottomY });
    } else {
      verticalAnchorsById.set(
        n.person.id,
        computeVerticalNodeAnchorMetrics({
          tierTopY: n.tierIdx * TIER_H,
          tierHeightPx: TIER_H,
          hasTopCaption: Boolean(captions.topCaption),
          hasBottomCaption: Boolean(captions.bottomCaption),
          nameLength: Array.from(n.person.name).length,
          isFirstTierLarge: n.tierIdx === 0 && variant === 'style_1',
        }),
      );
    }
  }

  const crossPageBuses = isEulerGrid ? (body.crossPageBuses ?? []) : [];
  const crossBusParentIds = new Set(crossPageBuses.map((b) => b.parentId));
  const tierIdxByGen = new Map(vLayout.generations.map((g, i) => [g, i]));

  const verticalConnectors = computeVerticalDiaoxianConnectors({
    edges: isEulerGrid
      ? vLayout.edges.filter((e) => !crossBusParentIds.has(e.parentId))
      : vLayout.edges,
    getAnchor: (id) => {
      const node = vLayout.nodeById.get(id);
      const metrics = verticalAnchorsById.get(id);
      if (!node || !metrics) return undefined;
      return {
        x: toSvgX(node.centerRatio),
        topY: isEulerGrid ? metrics.dotCenterY - 3 : metrics.dotCenterY,
        bottomY: metrics.bottomY,
      };
    },
  }).map((conn) => {
    if (!isEulerGrid) return conn;
    const parentNode = vLayout.nodeById.get(conn.parentId);
    const busY = parentNode
      ? computeEulerTierMidY((t) => t * TIER_H, TIER_H, parentNode.tierIdx)
      : conn.midY;
    return { ...conn, midY: busY };
  });

  const renderVerticalBadge = (gen: number) => {
    const label = isEulerGrid
      ? formatEulerGenerationLabel(gen)
      : variantSpec.formatGenerationLabel(gen);
    if (body.generationTitleBorderStyle) {
      return (
        <GenerationTitlePlaque
          styleId={body.generationTitleBorderStyle}
          label={label}
          orientation="vertical"
          size="xs"
        />
      );
    }
    if (isEulerGrid) {
      return (
        <GenerationTitlePlaque
          styleId="style_1"
          label={label}
          orientation="vertical"
          size="xs"
        />
      );
    }
    if (variantSpec.isDetailed) {
      return (
        <div
          className="min-w-[24px] min-h-[64px] flex items-center justify-center px-1.5 py-2 border border-[#c88c7e] outline outline-1 outline-offset-[-3px] outline-[#d9aba0] bg-[#fdfaf7] text-[#3a2520] text-[10px] font-bold leading-[1.2] tracking-widest rounded-[1px]"
          style={{
            writingMode: 'vertical-rl',
            textOrientation: 'upright',
            fontFamily: chartFontFamily,
          }}
        >
          {label}
        </div>
      );
    }
    return (
      <div
        className="min-w-[24px] min-h-[64px] flex items-center justify-center px-1.5 py-2 bg-[#1c1815] text-white border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 text-[10px] font-bold leading-[1.2] tracking-widest rounded-[5px]"
        style={{
          writingMode: 'vertical-rl',
          textOrientation: 'upright',
          fontFamily: chartFontFamily,
        }}
      >
        {label}
      </div>
    );
  };

  return (
    <div
      className="h-full flex flex-col"
      data-diaoxian-direction="vertical"
      data-diaoxian-variant={variant}
      data-chart-geometry={body.chartGeometry}
      data-euler-show-plaques={isEulerGrid ? String(showPlaques) : undefined}
    >
      {body.title && (
        <h2
          className="text-[16px] font-bold text-center mb-2"
          style={isEulerGrid ? { fontFamily: chartFontFamily } : undefined}
        >
          {body.title}
        </h2>
      )}
      <div
        ref={viewportRef}
        className="flex-1 min-h-0 overflow-hidden"
        data-testid="diaoxian-viewport-vertical"
      >
        <div
          className="relative w-full"
          style={{
            height: `${svgH}px`,
            ...(vFit.scale < 1
              ? {
                  transform: `scale(${vFit.scale})`,
                  transformOrigin: 'top center',
                }
              : {}),
          }}
        >
          <svg
            className="absolute inset-0 w-full pointer-events-none"
            height={svgH}
            viewBox={`0 0 ${SVG_W} ${svgH}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            data-testid="diaoxian-connectors-vertical"
          >
            {verticalConnectors.map((conn) => {
              const isSecondaryEdge = secondaryVerticalIds.has(conn.childId);
              return (
                <path
                  key={`${conn.parentId}-${conn.childId}`}
                  d={`M ${conn.x1} ${conn.y1} L ${conn.x1} ${conn.midY} L ${conn.x2} ${conn.midY} L ${conn.x2} ${conn.y2}`}
                  stroke={isSecondaryEdge ? '#7a2e22' : '#c81e1e'}
                  strokeWidth="1.25"
                  strokeDasharray={isSecondaryEdge ? '4 3' : undefined}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
            {crossPageBuses.map((bus) => {
              const pTierIdx =
                tierIdxByGen.get(bus.parentGeneration) ??
                Math.max(0, (tierIdxByGen.get(bus.childGeneration) ?? 1) - 1);
              const busY = computeEulerTierMidY((t) => t * TIER_H, TIER_H, pTierIdx);
              const parentNode = vLayout.nodeById.get(bus.parentId);
              const parentMetrics = verticalAnchorsById.get(bus.parentId);
              const parentX = parentNode ? toSvgX(parentNode.centerRatio) : null;
              const childAnchors = bus.childIds
                .map((id) => {
                  const n = vLayout.nodeById.get(id);
                  const m = verticalAnchorsById.get(id);
                  return n && m
                    ? { id, x: toSvgX(n.centerRatio), topY: m.dotCenterY - 3 }
                    : null;
                })
                .filter((a): a is { id: string; x: number; topY: number } => Boolean(a));
              const childXs = childAnchors.map((a) => a.x);
              const rightTreeEdge = ((TREE_OFFSET_PCT + TREE_PCT) / 100) * SVG_W;
              const { startX: busStartX, endX: busEndX } =
                resolveCrossPageBusSpan({
                  flow: bus.flow,
                  parentX,
                  childXs,
                  leftEdge: 0,
                  rightEdge: rightTreeEdge,
                });
              return (
                <g
                  key={`xbus-${bus.parentId}-${bus.flow}`}
                  data-testid="diaoxian-cross-page-bus"
                  data-bus-flow={bus.flow}
                >
                  {bus.parentOnThisPage && parentX !== null && parentMetrics && (
                    <line
                      x1={parentX}
                      y1={parentMetrics.bottomY}
                      x2={parentX}
                      y2={busY}
                      stroke="#c81e1e"
                      strokeWidth="1.25"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <line
                    x1={busStartX}
                    y1={busY}
                    x2={busEndX}
                    y2={busY}
                    stroke="#c81e1e"
                    strokeWidth="1.25"
                    vectorEffect="non-scaling-stroke"
                  />
                  {childAnchors.map((ca) => {
                    const isSecondary = secondaryVerticalIds.has(ca.id);
                    return (
                      <line
                        key={`xbus-drop-${ca.id}`}
                        x1={ca.x}
                        y1={busY}
                        x2={ca.x}
                        y2={ca.topY}
                        stroke={isSecondary ? '#7a2e22' : '#c81e1e'}
                        strokeWidth="1.25"
                        strokeDasharray={isSecondary ? '4 3' : undefined}
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
                  {bus.edgeLabel && (
                    <text
                      x={rightTreeEdge - 6}
                      y={busY - 4}
                      textAnchor="end"
                      fontSize="10"
                      fill="#7a2e22"
                    >
                      {bus.edgeLabel}
                    </text>
                  )}
                </g>
              );
            })}
            {!isEulerGrid &&
              vLayout.nodes
                .filter(
                  (n) =>
                    Boolean(n.person.parentOnPrevPage) &&
                    (!n.person.fatherId || !vLayout.nodeById.has(n.person.fatherId)),
                )
                .map((n) => {
                  const metrics = verticalAnchorsById.get(n.person.id);
                  if (!metrics) return null;
                  const x = toSvgX(n.centerRatio);
                  return (
                    <line
                      key={`cont-${n.person.id}`}
                      x1={x}
                      y1={0}
                      x2={x}
                      y2={metrics.dotCenterY}
                      stroke="#c81e1e"
                      strokeWidth="1.25"
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
          </svg>
          {vLayout.generations.map((gen, tierIdx) => (
            <div
              key={gen}
              className="absolute left-0 right-0 flex items-center"
              style={{ top: `${tierIdx * TIER_H}px`, height: `${TIER_H}px` }}
            >
              {showPlaques && isLeftBadge && (
                <div
                  className="shrink-0 flex items-center justify-center"
                  style={{ width: `${BADGE_PCT}%` }}
                >
                  {renderVerticalBadge(gen)}
                </div>
              )}
              <div className="relative flex-1 h-full">
                {vLayout.nodes
                  .filter((n) => n.tierIdx === tierIdx)
                  .map((n) => {
                    const isFemale = n.person.sex === 'female';
                    const isTopTierEuler = isEulerGrid && tierIdx === 0;
                    const isFirstTier = tierIdx === 0 && variant === 'style_1';
                    const captions = captionsByPersonId.get(n.person.id)!;

                    if (isEulerGrid) {
                      const anchorTop = isTopTierEuler
                        ? EULER_TOP_DOT_PAD
                        : EULER_SUB_DOT_PAD;
                      return (
                        <div
                          key={n.person.id}
                          className="absolute -translate-x-1/2 flex flex-col items-center"
                          style={{
                            left: `${n.centerRatio * 100}%`,
                            top: `${anchorTop}px`,
                          }}
                        >
                          {isTopTierEuler && captions.continuationBack && (
                            <div
                              className="absolute bottom-full mb-[3px] text-[9.5px] leading-[1.08] text-[#1c1815] whitespace-nowrap"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'mixed',
                                fontFamily: chartFontFamily,
                              }}
                              data-testid="diaoxian-continuation-back"
                            >
                              {onJumpToPage ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToPage(captions.continuationBack!.pageNo)
                                  }
                                  className="hover:text-primary cursor-pointer"
                                >
                                  {renderVerticalBracketedRef(
                                    captions.continuationBack.label,
                                  )}
                                </button>
                              ) : (
                                renderVerticalBracketedRef(
                                  captions.continuationBack.label,
                                )
                              )}
                            </div>
                          )}
                          {!isTopTierEuler && (
                            <span
                              data-testid="diaoxian-gender-dot"
                              className={`shrink-0 mb-[2px] ${
                                captions.isMissingPlaceholder
                                  ? 'border border-dashed border-[#9c9288] bg-[#faf8f5] rounded-[2px]'
                                  : `rounded-full ${
                                      isFemale
                                        ? 'bg-white border-[1.5px] border-[#c81e1e]'
                                        : 'bg-[#c81e1e]'
                                    }`
                              }`}
                              style={{ width: '6px', height: '6px' }}
                            />
                          )}
                          <div className="relative flex flex-col items-center">
                            <div
                              className={`leading-[1.1] tracking-[0.06em] ${
                                captions.isMissingPlaceholder
                                  ? 'text-[12px] text-[#7c746a] border border-dashed border-[#9c9288] px-0.5 py-0.5 rounded-[2px]'
                                  : `font-bold text-[#1c1815] ${
                                      isTopTierEuler ? 'text-[20px]' : 'text-[14.5px]'
                                    }`
                              }`}
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'upright',
                                fontFamily: chartFontFamily,
                              }}
                              data-diaoxian-missing={
                                captions.isMissingPlaceholder ? 'true' : undefined
                              }
                            >
                              {n.person.name}
                            </div>
                            {captions.spouseItems.length > 0 && (
                              <div
                                className="absolute right-full top-0 mr-[2px] text-[9.5px] leading-[1.12] flex gap-[1px] whitespace-nowrap"
                                style={{ fontFamily: chartFontFamily }}
                                data-testid="diaoxian-spouse-caption"
                              >
                                {captions.spouseItems.slice(0, 2).map((sp, spIdx) => (
                                  <span
                                    key={`${sp.prefix}-${sp.name}-${spIdx}`}
                                    style={{ writingMode: 'vertical-rl' }}
                                  >
                                    {sp.prefix && (
                                      <span className="font-normal text-[#6b635b]">
                                        {sp.prefix}
                                      </span>
                                    )}
                                    <span className="font-bold text-[#3a332d]">
                                      {sp.name}
                                    </span>
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                          {captions.continuationForward ? (
                            <div
                              className="mt-[2px] text-[9.5px] leading-[1.08] text-[#1c1815] whitespace-nowrap"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'mixed',
                                fontFamily: chartFontFamily,
                              }}
                              data-testid="diaoxian-continuation-forward"
                            >
                              {onJumpToPage ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToPage(captions.continuationForward!.pageNo)
                                  }
                                  className="hover:text-primary cursor-pointer"
                                >
                                  {renderVerticalBracketedRef(
                                    captions.continuationForward.label,
                                  )}
                                </button>
                              ) : (
                                renderVerticalBracketedRef(
                                  captions.continuationForward.label,
                                )
                              )}
                            </div>
                          ) : captions.bookPageRef ? (
                            <div
                              className="mt-[2px] flex items-center gap-[1px] text-[9.5px] leading-[10px] text-[#3a332d] tabular-nums whitespace-nowrap"
                              data-testid="diaoxian-book-page-ref"
                            >
                              {onJumpToPage ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    onJumpToPage(captions.bookPageRef!.pageNo)
                                  }
                                  className="flex items-center gap-[1px] hover:text-primary cursor-pointer"
                                >
                                  <MicroBookPageIcon />
                                  <span>{captions.bookPageRef.label}</span>
                                </button>
                              ) : (
                                <>
                                  <MicroBookPageIcon />
                                  <span>{captions.bookPageRef.label}</span>
                                </>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    }

                    return (
                      <div
                        key={n.person.id}
                        className="absolute -translate-x-1/2 flex flex-col items-center"
                        style={{
                          left: `${n.centerRatio * 100}%`,
                          top: '2px',
                        }}
                      >
                        {captions.continuationBack && (
                          <div
                            className="text-[7.5px] leading-[1.08] text-[#7a2e22] whitespace-nowrap"
                            style={{
                              writingMode: 'vertical-rl',
                              textOrientation: 'mixed',
                            }}
                            data-testid="diaoxian-continuation-back"
                          >
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onJumpToPage(captions.continuationBack!.pageNo)
                                }
                                className="hover:text-primary cursor-pointer"
                              >
                                {captions.continuationBack.label}
                              </button>
                            ) : (
                              captions.continuationBack.label
                            )}
                          </div>
                        )}
                        {!captions.continuationBack &&
                          captions.parentContinuationName && (
                            <div className="text-[7.5px] leading-[9px] text-[#7a2e22] whitespace-nowrap">
                              {captions.parentContinuationName}
                            </div>
                          )}
                        {captions.topCaption && (
                          <div className="text-[8.5px] leading-[10px] text-[#6b635b] mb-0.5 whitespace-nowrap">
                            {captions.topCaption}
                          </div>
                        )}
                        <span
                          className={`shrink-0 mb-0.5 ${
                            captions.isMissingPlaceholder
                              ? 'border border-dashed border-[#9c9288] bg-[#faf8f5] rounded-[2px]'
                              : `rounded-full ${
                                  isFemale
                                    ? 'bg-white border-[1.5px] border-[#c81e1e]'
                                    : 'bg-[#c81e1e]'
                                }`
                          }`}
                          style={{ width: '6px', height: '6px' }}
                        />
                        <div className="relative flex flex-col items-center">
                          {captions.inlineBriefBio && (
                            <div
                              className="absolute right-full top-0 mr-[3px] text-[7.5px] leading-[1.15] text-[#5c544d] max-h-[58px] overflow-hidden"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'mixed',
                                fontFamily: SERIF_FONT,
                              }}
                              data-testid="diaoxian-inline-brief"
                            >
                              {captions.inlineBriefBio}
                            </div>
                          )}
                          <div
                            className={`leading-[1.06] tracking-[0.06em] ${
                              captions.isMissingPlaceholder
                                ? 'text-[11px] text-[#7c746a] border border-dashed border-[#9c9288] px-0.5 py-0.5 rounded-[2px]'
                                : `font-bold text-[#1c1815] ${
                                    isFirstTier ? 'text-[15px]' : 'text-[13px]'
                                  }`
                            }`}
                            style={{
                              writingMode: 'vertical-rl',
                              textOrientation: 'upright',
                              fontFamily: SERIF_FONT,
                            }}
                            data-diaoxian-missing={
                              captions.isMissingPlaceholder ? 'true' : undefined
                            }
                          >
                            {n.person.name}
                          </div>
                          {captions.spouseItems.length > 0 && (
                            <div
                              className="absolute left-full top-0 ml-[2px] text-[9.5px] leading-[1.15] flex gap-[1px] whitespace-nowrap"
                              style={{ fontFamily: SERIF_FONT }}
                              data-testid="diaoxian-spouse-caption"
                            >
                              {captions.spouseItems.slice(0, 2).map((sp, spIdx) => (
                                <span
                                  key={`${sp.prefix}-${sp.name}-${spIdx}`}
                                  style={{ writingMode: 'vertical-rl' }}
                                >
                                  {sp.prefix && (
                                    <span className="font-normal text-[#6b635b]">
                                      {sp.prefix}
                                    </span>
                                  )}
                                  <span className="font-bold text-[#3a332d]">
                                    {sp.name}
                                  </span>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        {captions.kinshipNote && (
                          <div
                            className="text-[7.5px] leading-[9.5px] text-[#7a2e22] mt-0.5 whitespace-nowrap"
                            data-testid="diaoxian-kinship-note"
                          >
                            {captions.kinshipNote}
                          </div>
                        )}
                        {captions.bottomCaption && (
                          <div className="text-[8px] leading-[10px] text-[#6b635b] mt-0.5 tabular-nums whitespace-nowrap">
                            {captions.bottomCaption}
                          </div>
                        )}
                        {captions.continuationForward && (
                          <div
                            className="text-[7.5px] leading-[1.08] text-[#7a2e22] tabular-nums whitespace-nowrap"
                            style={{
                              writingMode: 'vertical-rl',
                              textOrientation: 'mixed',
                            }}
                            data-testid="diaoxian-continuation-forward"
                          >
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onJumpToPage(
                                    captions.continuationForward!.pageNo,
                                  )
                                }
                                className="hover:text-primary cursor-pointer"
                              >
                                {captions.continuationForward.label}
                              </button>
                            ) : (
                              captions.continuationForward.label
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
              {showPlaques && !isLeftBadge && (
                <div
                  className="shrink-0 flex items-center justify-center"
                  style={{ width: `${BADGE_PCT}%` }}
                >
                  {renderVerticalBadge(gen)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

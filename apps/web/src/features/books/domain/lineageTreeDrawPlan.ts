import type {
  BookLineageLineColor,
  BookLineagePersonPageRef,
  BookLineageTreeVariant,
  VerticalCrossPageBus,
} from '../types';
import type { ChartGeometryKind } from './lineageStyleStrategy';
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
  type DiaoxianNodeCaptions,
  type DiaoxianPerson,
  type DiaoxianVariantSpec,
  type DiaoxianLineSegment,
} from './diaoxianLayout';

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
  expandToFill?: boolean;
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
  const fittedStep = params.expandToFill
    ? usableH / safeCount
    : Math.floor(usableH / safeCount);
  const stepPx = params.expandToFill
    ? Math.max(params.minStepPx, fittedStep)
    : Math.max(params.minStepPx, Math.min(params.baseStepPx, fittedStep));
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
 * Single source of truth for vertical diaoxian node geometry shared across
 * Web preview layout planning and PDF canvas rendering.
 */
export const VERTICAL_TREE_NODE_METRICS = {
  defaultTopOffsetPx: 2,
  defaultBottomMarginPx: 2,
  captionHeightPx: 12, // 10px line + 2px margin
  dotSizePx: 6,
  nameFontPx: 13,
  firstTierLargeFontPx: 15,
  nameLineHeightRatio: 1.06,
  dotToNameGapPx: 2,
  bottomTailGapPx: 2,
  eulerTopNameFontPx: 20,
  eulerSubNameFontPx: 14.5,
  eulerTopNameLineRatio: 1.12,
  eulerSubNameLineRatio: 1.1,
  eulerBottomMarginPx: 12,
  eulerSubDotGapPx: 3,
  pdfNameLineRatio: 1.15,
  pdfNameMaxChars: 3,
  pdfCaptionDotGapPx: 2,
  pdfNameDotGapPx: 3,
  pdfBottomClipMarginPx: 12,
} as const;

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
  topOffsetPx?: number;
  bottomMarginPx?: number;
}): VerticalNodeAnchorMetrics {
  const m = VERTICAL_TREE_NODE_METRICS;
  const topOffset = params.topOffsetPx ?? m.defaultTopOffsetPx;
  const bottomMargin = params.bottomMarginPx ?? m.defaultBottomMarginPx;
  const topCaptionH = params.hasTopCaption ? m.captionHeightPx : 0;
  const dotSize = m.dotSizePx;
  const dotCenterY = params.tierTopY + topOffset + topCaptionH + dotSize / 2;
  const nameLinePx =
    (params.isFirstTierLarge ? m.firstTierLargeFontPx : m.nameFontPx) *
    m.nameLineHeightRatio;
  const nameH = Math.ceil(Math.max(1, params.nameLength) * nameLinePx);
  const bottomCaptionH = params.hasBottomCaption ? m.captionHeightPx : 0;
  const rawBottomY =
    dotCenterY +
    dotSize / 2 +
    m.dotToNameGapPx +
    nameH +
    bottomCaptionH +
    m.bottomTailGapPx;
  const bottomY = Math.min(
    params.tierTopY + params.tierHeightPx - bottomMargin,
    rawBottomY,
  );
  return { dotCenterY, bottomY };
}

export interface TreeContentBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/* -------------------------------------------------------------------------- */
/* Horizontal Lineage Tree Draw Plan                                          */
/* -------------------------------------------------------------------------- */

export interface HorizontalLineageTreeDrawPlanInput {
  persons: DiaoxianPerson[];
  generationsPerPage: number;
  variant?: BookLineageTreeVariant;
  pageNumberStyle: 'chinese' | 'arabic';
  showSpouse: boolean;
  lineColor?: BookLineageLineColor;
  personPageRefMode?: BookLineagePersonPageRef;
}

export interface WebHorizontalTreeMetrics {
  mode: 'web';
  viewportHeight: number | null;
  colUnit: number;
  plaqueHeaderPx: number;
  dotRadius: number;
  nameBoxLeftInCol: number;
  nameBoxWidth: number;
  parentLineStartInCol: number;
  spineXInCol: number;
}

export interface PdfHorizontalTreeMetrics {
  mode: 'pdf';
  box: TreeContentBox;
  startY: number;
  pxPerMm: number;
  plaqueBaseFontPx: number;
  plaqueMinFontPx: number;
  plaqueMaxFontPx: number;
  nodeNameMinFontPx: number;
  nodeNameMaxFontPx: number;
  nodeNameFloorFontPx: number;
  refFontPx: number;
  measureTextWidth: (text: string, fontSize: number, isSpouse: boolean) => number;
}

export type HorizontalLineageTreeMetrics =
  | WebHorizontalTreeMetrics
  | PdfHorizontalTreeMetrics;

export function createWebHorizontalTreeMetrics(params: {
  viewportHeight: number | null;
}): WebHorizontalTreeMetrics {
  return {
    mode: 'web',
    viewportHeight: params.viewportHeight,
    colUnit: 56,
    plaqueHeaderPx: 32,
    dotRadius: 2.6,
    nameBoxLeftInCol: 9,
    nameBoxWidth: 38,
    parentLineStartInCol: 48.5,
    spineXInCol: 1.5,
  };
}

export function createPdfHorizontalTreeMetrics(
  params: Omit<PdfHorizontalTreeMetrics, 'mode'>,
): PdfHorizontalTreeMetrics {
  return {
    mode: 'pdf',
    ...params,
  };
}

export interface HorizontalGenerationPlaquePlan {
  gen: number;
  colIdx: number;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  fontSize: number;
}

export interface HorizontalDrawNode {
  person: DiaoxianPerson;
  colIdx: number;
  rowIdx: number;
  colCenterX: number;
  dotX: number;
  rightX: number;
  y: number;
  textLeftX: number;
  textTopY: number;
  textWidth: number;
  fittedFont: number;
  label: string;
  isFemale: boolean;
  isSpouse: boolean;
  isSecondary: boolean;
  captions: DiaoxianNodeCaptions;
}

export interface HorizontalDrawSegment extends DiaoxianLineSegment {
  isSecondary: boolean;
}

export interface HorizontalLineageTreeDrawPlan {
  minGen: number;
  colCount: number;
  totalRows: number;
  variant: BookLineageTreeVariant;
  variantSpec: DiaoxianVariantSpec;
  fit: DiaoxianFitMetrics;
  canvas: {
    width: number;
    height: number;
    rowStep: number;
    colWidth: number;
    colGap: number;
    dotRadius: number;
    treeTop: number;
    plaqueTopY: number;
    plaqueHeight: number;
    plaqueFont: number;
    refFont: number;
    lineColor: BookLineageLineColor;
    strokeColor: string;
  };
  generationPlaques: HorizontalGenerationPlaquePlan[];
  nodes: HorizontalDrawNode[];
  segments: HorizontalDrawSegment[];
}

export function buildHorizontalLineageTreeDrawPlan(
  input: HorizontalLineageTreeDrawPlanInput,
  metrics: HorizontalLineageTreeMetrics,
): HorizontalLineageTreeDrawPlan {
  const variant = input.variant ?? 'style_1';
  const variantSpec = resolveDiaoxianVariantSpec('horizontal', variant);
  const hLayout = computeHorizontalDiaoxianLayout(
    input.persons,
    input.generationsPerPage,
    variantSpec.horizontalAlign,
  );
  const {
    minGen,
    colCount,
    totalRows,
    nodes: layoutNodes,
    edges,
    spouseEdges,
    topContinuationNodes,
    topSpouseContinuationNodes,
  } = hLayout;

  const secondaryNodeIds = new Set(
    input.persons
      .filter((p) => Boolean(p.isDualHeirRef || p.isAdoptedOutRef))
      .map((p) => p.id),
  );

  if (metrics.mode === 'web') {
    const baseRowPx = variantSpec.isDetailed
      ? input.showSpouse
        ? 68
        : 54
      : input.showSpouse
        ? 54
        : 42;
    const minRowPx = variantSpec.isDetailed
      ? input.showSpouse
        ? 48
        : 36
      : input.showSpouse
        ? 38
        : 28;
    const fit = computeDiaoxianFitMetrics({
      count: totalRows,
      baseStepPx: baseRowPx,
      minStepPx: minRowPx,
      extraPaddingPx: metrics.plaqueHeaderPx + 10,
      availableHeightPx: metrics.viewportHeight,
    });
    const rowStep = fit.stepPx;
    const dotCyInRow = variant === 'style_1' ? 19 : 11;
    const textTopOffset = variant === 'style_1' ? 1 : 3;
    const width = colCount * metrics.colUnit;
    const height = Math.max(rowStep, totalRows * rowStep + 10);

    const computeRawDotCenterX = (colIdx: number, name: string) => {
      const colCenterX = colIdx * metrics.colUnit + metrics.colUnit / 2;
      const approxNameUnits = Math.min(
        metrics.nameBoxWidth,
        Math.max(10, Array.from(name).length * 8.2),
      );
      return Math.max(
        colIdx * metrics.colUnit + 5.5,
        colCenterX - approxNameUnits / 2 - 5.4,
      );
    };

    const anchors = new Map<string, DiaoxianNodeAnchor & { rightX: number }>();
    for (const n of layoutNodes) {
      anchors.set(n.person.id, {
        dotX: computeRawDotCenterX(n.colIdx, n.person.name),
        y: n.rowIdx * rowStep + dotCyInRow,
        rightX: n.colIdx * metrics.colUnit + metrics.parentLineStartInCol,
        colIdx: n.colIdx,
      });
    }
    alignSpouseGroupDotX(spouseEdges, (id) => anchors.get(id));

    const rawSegments = computeHorizontalDiaoxianConnectors({
      edges,
      spouseEdges,
      topContinuationNodes,
      topSpouseContinuationNodes,
      anchorStubNodes: layoutNodes,
      getAnchor: (id) => anchors.get(id),
      getSpineXForColumn: (colIdx, fallbackParentRightX, childColIdx) => {
        if (colIdx >= 0) {
          return colIdx * metrics.colUnit + metrics.spineXInCol;
        }
        const parentStartX = fallbackParentRightX ?? 0;
        const targetCol = childColIdx ?? 0;
        return Math.max(
          parentStartX + 2,
          targetCol * metrics.colUnit + metrics.spineXInCol,
        );
      },
      getAnchorStubStartX: (node) =>
        Math.max(0.5, node.colIdx * metrics.colUnit + metrics.spineXInCol),
      contTopY: 0,
    });

    const isSecondaryStub = (seg: { x2: number; y2: number }) => {
      for (const id of secondaryNodeIds) {
        const a = anchors.get(id);
        if (a && Math.abs(seg.x2 - a.dotX) < 1 && Math.abs(seg.y2 - a.y) < 1) {
          return true;
        }
      }
      return false;
    };

    const segments: HorizontalDrawSegment[] = rawSegments.map((seg) => ({
      ...seg,
      isSecondary: isSecondaryStub(seg),
    }));

    const generationPlaques: HorizontalGenerationPlaquePlan[] = Array.from(
      { length: colCount },
      (_, colIdx) => {
        const gen = minGen + colIdx;
        return {
          gen,
          colIdx,
          label: variantSpec.formatGenerationLabel(gen),
          x: colIdx * metrics.colUnit,
          y: 0,
          w: metrics.colUnit,
          h: 20,
          fontSize: 10,
        };
      },
    );

    const nodes: HorizontalDrawNode[] = layoutNodes.map(
      ({ person, colIdx, rowIdx }) => {
        const anchor = anchors.get(person.id)!;
        const captions = resolveDiaoxianNodeCaptions({
          person,
          direction: 'horizontal',
          variant,
          pageNumberStyle: input.pageNumberStyle,
          showSpouse: input.showSpouse,
          personPageRefMode: input.personPageRefMode,
        });
        return {
          person,
          colIdx,
          rowIdx,
          colCenterX: colIdx * metrics.colUnit + metrics.colUnit / 2,
          dotX: anchor.dotX,
          rightX: anchor.rightX,
          y: anchor.y,
          textLeftX: colIdx * metrics.colUnit + metrics.nameBoxLeftInCol,
          textTopY: rowIdx * rowStep + textTopOffset,
          textWidth: metrics.nameBoxWidth,
          fittedFont: person.isSpouse ? 11 : 12,
          label: person.name,
          isFemale: person.sex === 'female',
          isSpouse: Boolean(person.isSpouse),
          isSecondary: secondaryNodeIds.has(person.id),
          captions,
        };
      },
    );

    return {
      minGen,
      colCount,
      totalRows,
      variant,
      variantSpec,
      fit,
      canvas: {
        width,
        height,
        rowStep,
        colWidth: metrics.colUnit,
        colGap: 0,
        dotRadius: metrics.dotRadius,
        treeTop: 0,
        plaqueTopY: 0,
        plaqueHeight: 20,
        plaqueFont: 10,
        refFont: 8.5,
        lineColor: input.lineColor ?? 'red',
        strokeColor: (input.lineColor ?? 'red') === 'black' ? '#1c1815' : '#c81e1e',
      },
      generationPlaques,
      nodes,
      segments,
    };
  }

  // PDF horizontal mode
  const { box, startY, pxPerMm } = metrics;
  const colGap = Math.max(
    Math.round(pxPerMm * 2.0),
    Math.round(box.w * 0.014),
  );
  const colW = (box.w - colGap * (colCount - 1)) / colCount;
  const plaqueTopY = startY;
  const plaqueH = Math.max(18, Math.round(metrics.plaqueBaseFontPx * 1.65));
  const plaqueFont = Math.max(
    metrics.plaqueMinFontPx,
    Math.min(metrics.plaqueMaxFontPx, Math.round(colW * 0.28)),
  );

  const generationPlaques: HorizontalGenerationPlaquePlan[] = Array.from(
    { length: colCount },
    (_, colIdx) => {
      const gen = minGen + colIdx;
      return {
        gen,
        colIdx,
        label: variantSpec.formatGenerationLabel(gen),
        x: box.x + colIdx * (colW + colGap),
        y: plaqueTopY,
        w: colW,
        h: plaqueH,
        fontSize: plaqueFont,
      };
    },
  );

  const treeTop = plaqueTopY + plaqueH + Math.round(pxPerMm * 5);
  const treeAvailH = Math.max(60, box.y + box.h - treeTop - 12);
  const maxRowStep = Math.round(pxPerMm * 14.5);
  const minRowStep = Math.round(pxPerMm * 8.6);
  const rowStep = Math.max(
    minRowStep,
    Math.min(maxRowStep, Math.floor(treeAvailH / totalRows)),
  );

  const baseNameFont = Math.max(
    metrics.nodeNameMinFontPx,
    Math.min(metrics.nodeNameMaxFontPx, Math.round(colW * 0.34)),
  );
  const minNameFont = metrics.nodeNameFloorFontPx;
  const dotR = Math.max(2.6, Math.round(baseNameFont * 0.17));
  const dotTextGap = Math.max(6, Math.round(pxPerMm * 1.8));
  const maxNameBoxW = Math.max(
    Math.round(baseNameFont * 1.4),
    colW - (dotR * 2 + dotTextGap + 8),
  );

  interface PdfHorizontalAnchor extends DiaoxianNodeAnchor {
    rightX: number;
    colCenterX: number;
    fittedFont: number;
    label: string;
    isFemale: boolean;
    isSpouse: boolean;
  }

  const nodeAnchor = new Map<string, PdfHorizontalAnchor>();
  for (const node of layoutNodes) {
    const { person: p, colIdx, rowIdx } = node;
    const gx = box.x + colIdx * (colW + colGap);
    const colCenterX = Math.round(gx + colW / 2);
    const ny = Math.round(treeTop + rowIdx * rowStep + rowStep * 0.34);
    if (ny > box.y + box.h - 14) continue;

    const isSpouse = Boolean(p.isSpouse);
    const label = isSpouse ? p.name.slice(0, 4) : p.name.slice(0, 3);
    let fittedFont = isSpouse
      ? Math.max(minNameFont, Math.round(baseNameFont * 0.92))
      : baseNameFont;
    let nameW = metrics.measureTextWidth(label, fittedFont, isSpouse);
    while (nameW > maxNameBoxW && fittedFont > minNameFont) {
      fittedFont -= 1;
      nameW = metrics.measureTextWidth(label, fittedFont, isSpouse);
    }

    const dotX = Math.max(
      Math.round(gx + dotR + 2),
      Math.round(colCenterX - nameW / 2 - dotTextGap - dotR),
    );
    const rightX = Math.min(
      Math.round(gx + colW - 2),
      Math.round(colCenterX + nameW / 2 + 4),
    );
    nodeAnchor.set(p.id, {
      colIdx,
      colCenterX,
      dotX,
      rightX,
      y: ny,
      fittedFont,
      label,
      isFemale: p.sex === 'female',
      isSpouse,
    });
  }

  alignSpouseGroupDotX(spouseEdges, (id) => nodeAnchor.get(id));

  const contTopY = plaqueTopY + plaqueH + Math.round(pxPerMm * 1.2);
  const rawSegments = computeHorizontalDiaoxianConnectors({
    edges,
    spouseEdges,
    topContinuationNodes,
    topSpouseContinuationNodes,
    anchorStubNodes: layoutNodes,
    getAnchor: (id) => nodeAnchor.get(id),
    getSpineXForColumn: (colIdx, fallbackX, childColIdx) => {
      const resolvedCol =
        colIdx >= 0
          ? colIdx
          : childColIdx !== undefined
            ? childColIdx
            : Math.max(
                0,
                Math.round(((fallbackX ?? box.x + 2) - box.x) / (colW + colGap)),
              );
      const colLeft = box.x + resolvedCol * (colW + colGap);
      return Math.max(box.x + 2, Math.round(colLeft - colGap / 2));
    },
    getAnchorStubStartX: (_node, anchor) =>
      Math.max(box.x + 1, anchor.dotX - Math.round(pxPerMm * 3.0)),
    minAnchorStubLength: 3,
    contTopY,
  });

  const segments: HorizontalDrawSegment[] = rawSegments.map((seg) => {
    let isSecondary = false;
    for (const id of secondaryNodeIds) {
      const a = nodeAnchor.get(id);
      if (a && Math.abs(seg.x2 - a.dotX) < 1 && Math.abs(seg.y2 - a.y) < 1) {
        isSecondary = true;
        break;
      }
    }
    return { ...seg, isSecondary };
  });

  const nodes: HorizontalDrawNode[] = [];
  for (const node of layoutNodes) {
    const pos = nodeAnchor.get(node.person.id);
    if (!pos) continue;
    const gx = box.x + node.colIdx * (colW + colGap);
    const captions = resolveDiaoxianNodeCaptions({
      person: node.person,
      direction: 'horizontal',
      variant,
      pageNumberStyle: input.pageNumberStyle,
      showSpouse: input.showSpouse,
    });
    nodes.push({
      person: node.person,
      colIdx: node.colIdx,
      rowIdx: node.rowIdx,
      colCenterX: pos.colCenterX,
      dotX: pos.dotX,
      rightX: pos.rightX,
      y: pos.y,
      textLeftX: gx,
      textTopY: pos.y,
      textWidth: colW,
      fittedFont: pos.fittedFont,
      label: pos.label,
      isFemale: pos.isFemale,
      isSpouse: pos.isSpouse,
      isSecondary: secondaryNodeIds.has(node.person.id),
      captions,
    });
  }

  return {
    minGen,
    colCount,
    totalRows,
    variant,
    variantSpec,
    fit: {
      stepPx: rowStep,
      contentHeightPx: totalRows * rowStep,
      scale: 1,
    },
    canvas: {
      width: box.w,
      height: box.h,
      rowStep,
      colWidth: colW,
      colGap,
      dotRadius: dotR,
      treeTop,
      plaqueTopY,
      plaqueHeight: plaqueH,
      plaqueFont,
      refFont: metrics.refFontPx,
      lineColor: input.lineColor ?? 'red',
      strokeColor: (input.lineColor ?? 'red') === 'black' ? '#1c1815' : '#c81e1e',
    },
    generationPlaques,
    nodes,
    segments,
  };
}

/* -------------------------------------------------------------------------- */
/* Vertical Lineage Tree Draw Plan                                            */
/* -------------------------------------------------------------------------- */

export interface VerticalLineageTreeDrawPlanInput {
  persons: DiaoxianPerson[];
  variant?: BookLineageTreeVariant;
  chartGeometry?: ChartGeometryKind;
  showTierPlaques?: boolean;
  generations?: number[];
  crossPageBuses?: VerticalCrossPageBus[];
  pageNumberStyle: 'chinese' | 'arabic';
  showSpouse: boolean;
  lineColor?: BookLineageLineColor;
  personPageRefMode?: BookLineagePersonPageRef;
}

export interface WebVerticalTreeMetrics {
  mode: 'web';
  viewportHeight: number | null;
  svgWidth: number;
  badgePct: number;
  dotRadius: number;
}

export interface PdfVerticalTreeMetrics {
  mode: 'pdf';
  box: TreeContentBox;
  startY: number;
  pxPerMm: number;
  badgeFontPx: number;
  baseNameFontPx: number;
  refFontPx: number;
  eulerTopNameFontPx: number;
  eulerSubNameFontPx: number;
}

export type VerticalLineageTreeMetrics =
  | WebVerticalTreeMetrics
  | PdfVerticalTreeMetrics;

export function createWebVerticalTreeMetrics(params: {
  viewportHeight: number | null;
}): WebVerticalTreeMetrics {
  return {
    mode: 'web',
    viewportHeight: params.viewportHeight,
    svgWidth: 1000,
    badgePct: 12,
    dotRadius: 3,
  };
}

export function createPdfVerticalTreeMetrics(
  params: Omit<PdfVerticalTreeMetrics, 'mode'>,
): PdfVerticalTreeMetrics {
  return {
    mode: 'pdf',
    ...params,
  };
}

export interface VerticalTierPlan {
  gen: number;
  tierIdx: number;
  label: string;
  topY: number;
  height: number;
  badgeBox: TreeContentBox;
}

export interface VerticalDrawNode {
  person: DiaoxianPerson;
  tierIdx: number;
  centerRatio: number;
  x: number;
  dotCenterY: number;
  bottomY: number;
  nameFont: number;
  isFemale: boolean;
  isTopTierEuler: boolean;
  isFirstTierLarge: boolean;
  isSecondary: boolean;
  captions: DiaoxianNodeCaptions;
}

export interface VerticalDrawConnector {
  parentId: string;
  childId: string;
  x1: number;
  y1: number;
  midY: number;
  x2: number;
  y2: number;
  isSecondary: boolean;
}

export interface VerticalDrawCrossPageBus {
  parentId: string;
  flow: VerticalCrossPageBus['flow'];
  busY: number;
  busStartX: number;
  busEndX: number;
  parentDrop: { x: number; y1: number; y2: number } | null;
  childDrops: Array<{
    childId: string;
    x: number;
    y1: number;
    y2: number;
    isSecondary: boolean;
  }>;
  edgeLabel?: string;
  edgeLabelX: number;
}

export interface VerticalPrevPageContinuationLine {
  personId: string;
  x: number;
  y1: number;
  y2: number;
}

export interface VerticalLineageTreeDrawPlan {
  isEulerGrid: boolean;
  showPlaques: boolean;
  isLeftBadge: boolean;
  variant: BookLineageTreeVariant;
  variantSpec: DiaoxianVariantSpec;
  fit: DiaoxianFitMetrics;
  canvas: {
    width: number;
    height: number;
    tierH: number;
    startY: number;
    treeAreaX: number;
    treeAreaW: number;
    leftEdge: number;
    rightTreeEdge: number;
    badgePct: number;
    treePct: number;
    treeOffsetPct: number;
    dotRadius: number;
    refFont: number;
    eulerTopDotPad: number;
    eulerSubDotPad: number;
    topHeaderBandH: number;
    nonEulerTopOffset: number;
    lineColor: BookLineageLineColor;
    strokeColor: string;
  };
  tiers: VerticalTierPlan[];
  nodes: VerticalDrawNode[];
  connectors: VerticalDrawConnector[];
  crossPageBuses: VerticalDrawCrossPageBus[];
  prevPageContinuationLines: VerticalPrevPageContinuationLine[];
}

export function buildVerticalLineageTreeDrawPlan(
  input: VerticalLineageTreeDrawPlanInput,
  metrics: VerticalLineageTreeMetrics,
): VerticalLineageTreeDrawPlan {
  const variant = input.variant ?? 'style_1';
  const variantSpec = resolveDiaoxianVariantSpec('vertical', variant);
  const isEulerGrid = input.chartGeometry === 'euler_grid';
  const showPlaques = input.showTierPlaques !== false;
  // 欧式世数牌匾固定置于右侧（ADR-0186 Q5/Q8），不受 style_3 左牌匾开关干扰
  const isLeftBadge = isEulerGrid ? false : variantSpec.isLeftBadge;

  const secondaryNodeIds = new Set(
    input.persons
      .filter((p) => Boolean(p.isDualHeirRef || p.isAdoptedOutRef))
      .map((p) => p.id),
  );

  const vLayout = computeVerticalDiaoxianLayout(
    input.persons,
    variantSpec.verticalMode,
    {
      showSpouse: input.showSpouse,
      isEulerChart: isEulerGrid,
      ...(input.generations?.length
        ? { fixedGenerations: input.generations }
        : {}),
    },
  );

  const captionsByPersonId = new Map<string, DiaoxianNodeCaptions>();
  for (const n of vLayout.nodes) {
    captionsByPersonId.set(
      n.person.id,
      resolveDiaoxianNodeCaptions({
        person: n.person,
        direction: 'vertical',
        variant,
        pageNumberStyle: input.pageNumberStyle,
        showSpouse: input.showSpouse,
        isEulerClassic: isEulerGrid,
        personPageRefMode: input.personPageRefMode,
      }),
    );
  }

  let fit: DiaoxianFitMetrics;
  let width: number;
  let height: number;
  let tierH: number;
  let startY: number;
  let treeAreaX: number;
  let treeAreaW: number;
  let leftEdge: number;
  let rightTreeEdge: number;
  let badgePct: number;
  let treePct: number;
  let treeOffsetPct: number;
  let dotRadius: number;
  let refFont: number;
  let eulerTopDotPad: number;
  let eulerSubDotPad: number;
  let prevContTopY: number;
  let prevContUsesDotRadius: boolean;
  let edgeLabelInset: number;
  let tiers: VerticalTierPlan[];

  const anchorById = new Map<
    string,
    { x: number; dotCenterY: number; bottomY: number; nameFont: number }
  >();

  const isVerticalStyle1 = !isEulerGrid && variant === 'style_1';
  let topHeaderBandH: number;
  let nonEulerTopOffset: number;

  if (metrics.mode === 'web') {
    badgePct = showPlaques ? metrics.badgePct : 0;
    treePct = 100 - badgePct;
    treeOffsetPct = showPlaques && isLeftBadge ? badgePct : 0;
    dotRadius = metrics.dotRadius;
    refFont = 9.5;
    topHeaderBandH = isVerticalStyle1 ? 34 : 0;
    startY = topHeaderBandH;
    width = metrics.svgWidth;

    let maxRequiredTierH = isEulerGrid ? 108 : variantSpec.isDetailed ? 76 : 74;
    for (const n of vLayout.nodes) {
      const captions = captionsByPersonId.get(n.person.id)!;
      if (isEulerGrid) {
        const isTopTier = n.tierIdx === 0;
        const topRefH = captions.continuationBack ? 46 : 0;
        const dotH = isTopTier ? 0 : 10;
        const nameCharPx = isTopTier
          ? VERTICAL_TREE_NODE_METRICS.eulerTopNameFontPx *
            VERTICAL_TREE_NODE_METRICS.eulerTopNameLineRatio
          : VERTICAL_TREE_NODE_METRICS.eulerSubNameFontPx *
            VERTICAL_TREE_NODE_METRICS.eulerSubNameLineRatio;
        const nameH = Math.ceil(
          Math.max(1, Array.from(n.person.name).length) * nameCharPx,
        );
        const footH = captions.continuationForward
          ? 48
          : captions.bookPageRef
            ? 15
            : 4;
        maxRequiredTierH = Math.max(
          maxRequiredTierH,
          topRefH + dotH + nameH + footH + 20,
        );
      } else {
        const probe = computeVerticalNodeAnchorMetrics({
          tierTopY: 0,
          tierHeightPx: 400,
          hasTopCaption: Boolean(captions.topCaption),
          hasBottomCaption: Boolean(captions.bottomCaption),
          nameLength: Array.from(n.person.name).length,
          isFirstTierLarge: false,
          topOffsetPx: 8,
          bottomMarginPx: 6,
        });
        maxRequiredTierH = Math.max(maxRequiredTierH, probe.bottomY + 8);
      }
    }

    const baseTierH = Math.max(
      isEulerGrid ? 148 : variantSpec.isDetailed ? 96 : 88,
      maxRequiredTierH,
    );
    fit = computeDiaoxianFitMetrics({
      count: vLayout.generations.length,
      baseStepPx: baseTierH,
      minStepPx: maxRequiredTierH,
      extraPaddingPx: topHeaderBandH,
      availableHeightPx: metrics.viewportHeight,
      expandToFill: true,
    });
    tierH = fit.stepPx;
    nonEulerTopOffset = Math.max(8, Math.round((tierH - 42) / 2));
    height = startY + Math.max(tierH, vLayout.generations.length * tierH);

    treeAreaX = (treeOffsetPct / 100) * width;
    treeAreaW = (treePct / 100) * width;
    leftEdge = 0;
    rightTreeEdge = ((treeOffsetPct + treePct) / 100) * width;
    prevContTopY = startY;
    prevContUsesDotRadius = false;
    edgeLabelInset = 6;

    const eulerTopTierHasAnyBack =
      isEulerGrid &&
      vLayout.nodes.some(
        (n) =>
          n.tierIdx === 0 &&
          Boolean(captionsByPersonId.get(n.person.id)?.continuationBack),
      );
    eulerTopDotPad = eulerTopTierHasAnyBack ? 48 : 8;
    eulerSubDotPad = 8;

    tiers = vLayout.generations.map((gen, tierIdx) => {
      const topY = startY + tierIdx * tierH;
      const badgeW = (badgePct / 100) * width;
      return {
        gen,
        tierIdx,
        label: isEulerGrid
          ? formatEulerGenerationLabel(gen)
          : variantSpec.formatGenerationLabel(gen),
        topY,
        height: tierH,
        badgeBox: {
          x: isLeftBadge ? 0 : width - badgeW,
          y: topY,
          w: badgeW,
          h: tierH,
        },
      };
    });

    for (const n of vLayout.nodes) {
      const captions = captionsByPersonId.get(n.person.id)!;
      const x = ((treeOffsetPct + n.centerRatio * treePct) / 100) * width;
      if (isEulerGrid) {
        const isTopTier = n.tierIdx === 0;
        const tierTop = startY + n.tierIdx * tierH;
        const dotCenterY = isTopTier
          ? tierTop + eulerTopDotPad
          : tierTop + eulerSubDotPad + dotRadius;
        const nameCharPx = isTopTier ? 20 * 1.12 : 14.5 * 1.1;
        const nameH = Math.ceil(
          Math.max(1, Array.from(n.person.name).length) * nameCharPx,
        );
        const footH = captions.continuationForward
          ? 48
          : captions.bookPageRef
            ? 15
            : 2;
        const bottomY = Math.min(
          tierTop + tierH - VERTICAL_TREE_NODE_METRICS.eulerBottomMarginPx,
          dotCenterY + (isTopTier ? 0 : dotRadius * 2) + 2 + nameH + footH + 2,
        );
        anchorById.set(n.person.id, {
          x,
          dotCenterY,
          bottomY,
          nameFont: isTopTier
            ? VERTICAL_TREE_NODE_METRICS.eulerTopNameFontPx
            : VERTICAL_TREE_NODE_METRICS.eulerSubNameFontPx,
        });
      } else {
        const m = computeVerticalNodeAnchorMetrics({
          tierTopY: startY + n.tierIdx * tierH,
          tierHeightPx: tierH,
          hasTopCaption: Boolean(captions.topCaption),
          hasBottomCaption: Boolean(captions.bottomCaption),
          nameLength: Array.from(n.person.name).length,
          isFirstTierLarge: false,
          topOffsetPx: nonEulerTopOffset,
          bottomMarginPx: 6,
        });
        anchorById.set(n.person.id, {
          x,
          dotCenterY: m.dotCenterY,
          bottomY: m.bottomY,
          nameFont: VERTICAL_TREE_NODE_METRICS.nameFontPx,
        });
      }
    }
  } else {
    // PDF vertical mode
    const { box, pxPerMm } = metrics;
    topHeaderBandH = isVerticalStyle1 ? Math.round(pxPerMm * 8.5) : 0;
    startY = metrics.startY + topHeaderBandH;
    width = box.w;
    height = box.h;
    const treeH = box.h - (startY - box.y);
    const tierCount = Math.max(1, vLayout.generations.length);
    tierH = treeH / tierCount;
    fit = {
      stepPx: tierH,
      contentHeightPx: treeH,
      scale: 1,
    };

    const badgeW = showPlaques
      ? Math.max(30, Math.round(metrics.badgeFontPx * 2.35))
      : 0;
    const badgeGap = showPlaques ? Math.round(pxPerMm * 2.2) : 0;
    treeAreaX =
      showPlaques && isLeftBadge ? box.x + badgeW + badgeGap : box.x;
    treeAreaW = showPlaques ? Math.max(60, box.w - badgeW - badgeGap) : box.w;
    leftEdge = box.x;
    rightTreeEdge = treeAreaX + treeAreaW;
    badgePct = box.w > 0 ? (badgeW / box.w) * 100 : 0;
    treePct = box.w > 0 ? (treeAreaW / box.w) * 100 : 100;
    treeOffsetPct = box.w > 0 ? ((treeAreaX - box.x) / box.w) * 100 : 0;
    dotRadius = Math.max(2.6, Math.round(pxPerMm * 0.9));
    refFont = metrics.refFontPx;
    const pdfMinTopPad = variantSpec.isDetailed
      ? Math.round(refFont * 1.4)
      : Math.round(pxPerMm * 2.2);
    const pdfStdBlockH =
      dotRadius * 2 +
      4 +
      Math.round(
        metrics.baseNameFontPx *
          VERTICAL_TREE_NODE_METRICS.pdfNameLineRatio *
          2.5,
      );
    nonEulerTopOffset = Math.max(
      pdfMinTopPad,
      Math.round((tierH - pdfStdBlockH) / 2),
    );
    prevContTopY = startY;
    prevContUsesDotRadius = true;
    edgeLabelInset = 4;

    const eulerTopHasAnyBack =
      isEulerGrid &&
      vLayout.nodes.some(
        (n) => n.tierIdx === 0 && Boolean(n.person.continuationFromPageRef),
      );
    eulerTopDotPad = eulerTopHasAnyBack
      ? Math.round(refFont * 4.9)
      : Math.round(pxPerMm * 1.5);
    eulerSubDotPad = Math.round(pxPerMm * 1.6);

    tiers = vLayout.generations.map((gen, tierIdx) => {
      const tierY = startY + tierIdx * tierH;
      const badgeX = isLeftBadge ? box.x : box.x + box.w - badgeW;
      const badgeH = Math.min(
        tierH * 0.82,
        Math.max(Math.round(metrics.badgeFontPx * 4.5 + 14), 56),
      );
      const badgeY = tierY + (tierH - badgeH) / 2;
      return {
        gen,
        tierIdx,
        label: isEulerGrid
          ? formatEulerGenerationLabel(gen)
          : variantSpec.formatGenerationLabel(gen),
        topY: tierY,
        height: tierH,
        badgeBox: {
          x: badgeX,
          y: badgeY,
          w: badgeW,
          h: badgeH,
        },
      };
    });

    for (const n of vLayout.nodes) {
      const tierY = startY + n.tierIdx * tierH;
      const cx = treeAreaX + n.centerRatio * treeAreaW;
      if (isEulerGrid) {
        const isTopTier = n.tierIdx === 0;
        const nameFont = isTopTier
          ? metrics.eulerTopNameFontPx
          : metrics.eulerSubNameFontPx;
        const dotY = isTopTier
          ? tierY + eulerTopDotPad
          : tierY + eulerSubDotPad + dotRadius;
        const chars = Array.from(n.person.name);
        const nameEndY =
          (isTopTier
            ? dotY
            : dotY + dotRadius + VERTICAL_TREE_NODE_METRICS.eulerSubDotGapPx) +
          chars.length *
            nameFont *
            VERTICAL_TREE_NODE_METRICS.eulerTopNameLineRatio;
        const footReserve = n.person.continuationPageRef
          ? Math.round(refFont * 4.8)
          : n.person.shixiPageRef
            ? Math.round(refFont * 1.6)
            : 4;
        const bottomY = Math.min(tierY + tierH - 10, nameEndY + footReserve);
        anchorById.set(n.person.id, {
          x: cx,
          dotCenterY: dotY,
          bottomY,
          nameFont,
        });
      } else {
        const dotY = tierY + nonEulerTopOffset + dotRadius;
        const nameFont = metrics.baseNameFontPx;
        const chars = Array.from(
          n.person.name.slice(0, VERTICAL_TREE_NODE_METRICS.pdfNameMaxChars),
        );
        const nameEndY =
          dotY +
          dotRadius +
          4 +
          chars.length *
            nameFont *
            VERTICAL_TREE_NODE_METRICS.pdfNameLineRatio;
        const bottomY = Math.min(
          tierY + tierH - 6,
          nameEndY + Math.round(refFont * 1.5),
        );
        anchorById.set(n.person.id, {
          x: cx,
          dotCenterY: dotY,
          bottomY,
          nameFont,
        });
      }
    }
  }

  // Shared vertical connector & cross-page bus orchestration (single source of truth)
  const rawCrossPageBuses = input.crossPageBuses ?? [];
  const crossBusParentIds = new Set(rawCrossPageBuses.map((b) => b.parentId));
  const tierIdxByGen = new Map(vLayout.generations.map((g, i) => [g, i]));
  const tierTopYFn = (t: number) => startY + t * tierH;

  const connectors: VerticalDrawConnector[] = computeVerticalDiaoxianConnectors({
    edges:
      crossBusParentIds.size > 0
        ? vLayout.edges.filter((e) => !crossBusParentIds.has(e.parentId))
        : vLayout.edges,
    getAnchor: (id) => {
      const pos = anchorById.get(id);
      if (!pos) return undefined;
      return {
        x: pos.x,
        topY: pos.dotCenterY - dotRadius,
        bottomY: pos.bottomY,
      };
    },
  }).map((conn) => {
    const parentNode = vLayout.nodeById.get(conn.parentId);
    const midY = parentNode
      ? computeEulerTierMidY(tierTopYFn, tierH, parentNode.tierIdx)
      : conn.midY;
    return {
      ...conn,
      midY,
      isSecondary: secondaryNodeIds.has(conn.childId),
    };
  });

  const crossPageBuses: VerticalDrawCrossPageBus[] = rawCrossPageBuses.map(
    (bus) => {
      const pTierIdx =
        tierIdxByGen.get(bus.parentGeneration) ??
        Math.max(0, (tierIdxByGen.get(bus.childGeneration) ?? 1) - 1);
      const busY = computeEulerTierMidY(tierTopYFn, tierH, pTierIdx);
      const parentPos = anchorById.get(bus.parentId);
      const childDrops = bus.childIds
        .map((id) => {
          const pos = anchorById.get(id);
          return pos
            ? {
                childId: id,
                x: pos.x,
                y1: busY,
                y2: pos.dotCenterY - dotRadius,
                isSecondary: secondaryNodeIds.has(id),
              }
            : null;
        })
        .filter(
          (item): item is NonNullable<typeof item> => item !== null,
        );
      const { startX: busStartX, endX: busEndX } = resolveCrossPageBusSpan({
        flow: bus.flow,
        parentX: parentPos ? parentPos.x : null,
        childXs: childDrops.map((c) => c.x),
        leftEdge,
        rightEdge: rightTreeEdge,
      });
      return {
        parentId: bus.parentId,
        flow: bus.flow,
        busY,
        busStartX,
        busEndX,
        parentDrop:
          bus.parentOnThisPage && parentPos
            ? { x: parentPos.x, y1: parentPos.bottomY, y2: busY }
            : null,
        childDrops,
        edgeLabel: bus.edgeLabel,
        edgeLabelX: rightTreeEdge - edgeLabelInset,
      };
    },
  );

  const prevPageContinuationLines: VerticalPrevPageContinuationLine[] = [];
  if (!isEulerGrid) {
    for (const n of vLayout.nodes) {
      if (
        n.person.parentOnPrevPage &&
        (!n.person.fatherId || !vLayout.nodeById.has(n.person.fatherId))
      ) {
        const caps = captionsByPersonId.get(n.person.id);
        if (n.tierIdx === 0 && caps?.continuationBackMeta) continue;
        const pos = anchorById.get(n.person.id);
        if (!pos) continue;
        const lineTopY =
          n.tierIdx === 0
            ? prevContTopY
            : Math.max(
                prevContTopY,
                Math.round(startY + n.tierIdx * tierH - tierH * 0.12),
              );
        prevPageContinuationLines.push({
          personId: n.person.id,
          x: pos.x,
          y1: lineTopY,
          y2: prevContUsesDotRadius
            ? pos.dotCenterY - dotRadius
            : pos.dotCenterY,
        });
      }
    }
  }

  const nodes: VerticalDrawNode[] = vLayout.nodes.map((n) => {
    const pos = anchorById.get(n.person.id)!;
    const captions = captionsByPersonId.get(n.person.id)!;
    return {
      person: n.person,
      tierIdx: n.tierIdx,
      centerRatio: n.centerRatio,
      x: pos.x,
      dotCenterY: pos.dotCenterY,
      bottomY: pos.bottomY,
      nameFont: pos.nameFont,
      isFemale: n.person.sex === 'female',
      isTopTierEuler: isEulerGrid && n.tierIdx === 0,
      isFirstTierLarge: false,
      isSecondary: secondaryNodeIds.has(n.person.id),
      captions,
    };
  });

  return {
    isEulerGrid,
    showPlaques,
    isLeftBadge,
    variant,
    variantSpec,
    fit,
    canvas: {
      width,
      height,
      tierH,
      startY,
      treeAreaX,
      treeAreaW,
      leftEdge,
      rightTreeEdge,
      badgePct,
      treePct,
      treeOffsetPct,
      dotRadius,
      refFont,
      eulerTopDotPad,
      eulerSubDotPad,
      topHeaderBandH,
      nonEulerTopOffset,
      lineColor:
        input.lineColor ?? (variant === 'style_1' && !isEulerGrid ? 'black' : 'red'),
      strokeColor:
        (input.lineColor ??
          (variant === 'style_1' && !isEulerGrid ? 'black' : 'red')) === 'black'
          ? '#1c1815'
          : '#c81e1e',
    },
    tiers,
    nodes,
    connectors,
    crossPageBuses,
    prevPageContinuationLines,
  };
}

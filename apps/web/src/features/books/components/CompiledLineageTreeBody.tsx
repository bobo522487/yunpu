import { toChineseNumeral } from '@yunpu/genealogy-core';
import React from 'react';
import {
  resolveDiaoxianSpouseItems,
  type PageBodyRenderScene,
} from '../domain/bookPageScene';
import { formatCompactPageNo } from '../domain/bookTypesettingEngine';
import {
  computeHorizontalDiaoxianLayout,
  computeVerticalDiaoxianLayout,
  type VerticalDiaoxianMode,
} from '../domain/diaoxianLayout';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

const SERIF_FONT = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

export const CompiledLineageTreeBody: React.FC<{
  body: Extract<PageBodyRenderScene, { kind: 'lineage_tree' }>;
  pageNumberStyle: 'chinese' | 'arabic';
  onJumpToPage?: (pageNo: number) => void;
}> = ({ body, pageNumberStyle, onJumpToPage }) => {
  const rawPersons = body.persons;
  const variant = body.variant ?? 'style_1';

  if (body.direction === 'horizontal') {
    const hAlign = variant === 'style_2' ? 'center' : 'top';
    const hLayout = computeHorizontalDiaoxianLayout(
      rawPersons,
      body.generationsPerPage,
      hAlign,
    );
    const {
      minGen,
      colCount,
      totalRows,
      nodes,
      edges,
      spouseEdges,
      nodeById,
      topContinuationNodes,
      topSpouseContinuationNodes,
    } = hLayout;
    const genCols = Array.from({ length: colCount }, (_, idx) => minGen + idx);

    const COL_UNIT = 56;
    const isDetailed = variant === 'style_3';
    const ROW_PX = isDetailed
      ? body.showSpouse
        ? 68
        : 54
      : body.showSpouse
        ? 54
        : 42;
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

    const dotCenterXById = new Map<string, number>();
    for (const n of nodes) {
      dotCenterXById.set(
        n.person.id,
        computeRawDotCenterX(n.colIdx, n.person.name),
      );
    }
    for (const sEdge of spouseEdges) {
      const ids = [sEdge.partnerId, ...sEdge.spouseIds];
      const xs = ids
        .map((id) => dotCenterXById.get(id))
        .filter((x): x is number => x !== undefined);
      if (xs.length > 1) {
        const alignedX = Math.min(...xs);
        for (const id of ids) {
          if (dotCenterXById.has(id)) dotCenterXById.set(id, alignedX);
        }
      }
    }
    const getDotCenterX = (colIdx: number, name: string, personId?: string) =>
      (personId ? dotCenterXById.get(personId) : undefined) ??
      computeRawDotCenterX(colIdx, name);

    const topContByCol = new Map<
      number,
      Array<{ cy: number; dotCenterX: number }>
    >();
    for (const tn of topContinuationNodes) {
      const list = topContByCol.get(tn.colIdx) ?? [];
      list.push({
        cy: tn.rowIdx * ROW_PX + DOT_CY_IN_ROW,
        dotCenterX: getDotCenterX(tn.colIdx, tn.person.name, tn.person.id),
      });
      topContByCol.set(tn.colIdx, list);
    }
    const topSpouseContByCol = new Map<
      number,
      Array<{ cy: number; dotCenterX: number }>
    >();
    for (const tn of topSpouseContinuationNodes) {
      const list = topSpouseContByCol.get(tn.colIdx) ?? [];
      list.push({
        cy: tn.rowIdx * ROW_PX + DOT_CY_IN_ROW,
        dotCenterX: getDotCenterX(tn.colIdx, tn.person.name, tn.person.id),
      });
      topSpouseContByCol.set(tn.colIdx, list);
    }

    const renderHorizontalPlaque = (gen: number) => {
      const cnGen = toChineseNumeral(gen);
      if (body.generationTitleBorderStyle) {
        const text = variant === 'style_3' ? `第${cnGen}世` : `${cnGen}世`;
        return (
          <GenerationTitlePlaque
            styleId={body.generationTitleBorderStyle}
            label={text}
            orientation="horizontal"
            size="xs"
            className="w-full"
          />
        );
      }
      if (variant === 'style_1') {
        return (
          <div
            className="bg-[#fdfaf7] text-[#3a2520] text-center text-[10px] font-bold py-0.5 border border-[#c88c7e] outline outline-1 outline-offset-[-3px] outline-[#d9aba0] rounded-[1px] whitespace-nowrap"
            style={{ fontFamily: SERIF_FONT }}
          >
            {cnGen}世
          </div>
        );
      }
      if (variant === 'style_2') {
        return (
          <div
            className="bg-[#1c1815] text-white text-center text-[10px] font-bold py-0.5 rounded-[5px] whitespace-nowrap"
            style={{ fontFamily: SERIF_FONT }}
          >
            {cnGen}世
          </div>
        );
      }
      return (
        <div
          className="bg-[#1c1815] text-white text-center text-[10px] font-bold py-0.5 border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 rounded-[1px] whitespace-nowrap"
          style={{ fontFamily: SERIF_FONT }}
        >
          第{cnGen}世
        </div>
      );
    };

    return (
      <div
        className="h-full flex flex-col"
        data-diaoxian-direction="horizontal"
        data-diaoxian-variant={variant}
      >
        {treeTitleText && (
          <h2 className="text-[16px] font-bold text-center mb-2">
            {treeTitleText}
          </h2>
        )}
        <div className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="w-full">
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
                {edges.map((edge) => {
                  const parentNode = nodeById.get(edge.parentId);
                  if (!parentNode) return null;
                  const childNodes = edge.childIds
                    .map((id) => nodeById.get(id))
                    .filter((n): n is NonNullable<typeof n> => Boolean(n));
                  if (childNodes.length === 0) return null;

                  const parentStartX =
                    parentNode.colIdx * COL_UNIT + PARENT_LINE_START_IN_COL;
                  const parentY = parentNode.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                  const minChildCol = Math.min(
                    ...childNodes.map((c) => c.colIdx),
                  );
                  const spineX = Math.max(
                    parentStartX + 2,
                    minChildCol * COL_UNIT + SPINE_X_IN_COL,
                  );
                  const minY = Math.min(
                    parentY,
                    ...childNodes.map((c) => c.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                  );
                  const maxY = Math.max(
                    parentY,
                    ...childNodes.map((c) => c.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                  );

                  return (
                    <g
                      key={edge.parentId}
                      stroke="#c81e1e"
                      strokeWidth="1.2"
                      fill="none"
                    >
                      <line
                        x1={parentStartX}
                        y1={parentY}
                        x2={spineX}
                        y2={parentY}
                        vectorEffect="non-scaling-stroke"
                      />
                      {maxY > minY && (
                        <line
                          x1={spineX}
                          y1={minY}
                          x2={spineX}
                          y2={maxY}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                      {childNodes.map((cn) => {
                        const cy = cn.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                        const dotCenterX = getDotCenterX(
                          cn.colIdx,
                          cn.person.name,
                          cn.person.id,
                        );
                        return (
                          <line
                            key={cn.person.id}
                            x1={spineX}
                            y1={cy}
                            x2={dotCenterX}
                            y2={cy}
                            vectorEffect="non-scaling-stroke"
                          />
                        );
                      })}
                    </g>
                  );
                })}
                {Array.from(topContByCol.entries()).map(([colIdx, items]) => {
                  const spineX = colIdx * COL_UNIT + SPINE_X_IN_COL;
                  const maxY = Math.max(...items.map((it) => it.cy));
                  return (
                    <g
                      key={`top-cont-${colIdx}`}
                      stroke="#c81e1e"
                      strokeWidth="1.2"
                      fill="none"
                    >
                      <line
                        x1={spineX}
                        y1={0}
                        x2={spineX}
                        y2={maxY}
                        vectorEffect="non-scaling-stroke"
                      />
                      {items.map((it, idx) => (
                        <line
                          key={idx}
                          x1={spineX}
                          y1={it.cy}
                          x2={it.dotCenterX}
                          y2={it.cy}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  );
                })}
                {spouseEdges.map((sEdge) => {
                  const partnerNode = nodeById.get(sEdge.partnerId);
                  if (!partnerNode) return null;
                  const spNodes = sEdge.spouseIds
                    .map((id) => nodeById.get(id))
                    .filter((n): n is NonNullable<typeof n> => Boolean(n));
                  if (spNodes.length === 0) return null;

                  const partnerY = partnerNode.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                  const lineX = getDotCenterX(
                    partnerNode.colIdx,
                    partnerNode.person.name,
                    partnerNode.person.id,
                  );
                  const minY = Math.min(
                    partnerY,
                    ...spNodes.map((sp) => sp.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                  );
                  const maxY = Math.max(
                    partnerY,
                    ...spNodes.map((sp) => sp.rowIdx * ROW_PX + DOT_CY_IN_ROW),
                  );
                  return (
                    <g
                      key={`spouse-bus-${sEdge.partnerId}`}
                      stroke="#c81e1e"
                      strokeWidth="1.2"
                      fill="none"
                      data-testid="diaoxian-spouse-bus"
                    >
                      {maxY > minY && (
                        <line
                          x1={lineX}
                          y1={minY}
                          x2={lineX}
                          y2={maxY}
                          vectorEffect="non-scaling-stroke"
                        />
                      )}
                    </g>
                  );
                })}
                {Array.from(topSpouseContByCol.entries()).map(
                  ([colIdx, items]) => (
                    <g
                      key={`top-spouse-cont-${colIdx}`}
                      stroke="#c81e1e"
                      strokeWidth="1.2"
                      fill="none"
                    >
                      {items.map((it, idx) => (
                        <line
                          key={idx}
                          x1={it.dotCenterX}
                          y1={0}
                          x2={it.dotCenterX}
                          y2={it.cy}
                          vectorEffect="non-scaling-stroke"
                        />
                      ))}
                    </g>
                  ),
                )}
                {nodes
                  .filter((n) => Boolean(n.person.continuationFromPageRef))
                  .map((n) => {
                    const cy = n.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                    const dotCenterX = getDotCenterX(
                      n.colIdx,
                      n.person.name,
                      n.person.id,
                    );
                    const stubStartX = Math.max(
                      0.5,
                      n.colIdx * COL_UNIT + SPINE_X_IN_COL,
                    );
                    return (
                      <line
                        key={`anchor-stub-${n.person.id}`}
                        x1={stubStartX}
                        y1={cy}
                        x2={dotCenterX}
                        y2={cy}
                        stroke="#c81e1e"
                        strokeWidth="1.2"
                        vectorEffect="non-scaling-stroke"
                      />
                    );
                  })}
              </svg>
              {nodes.map(({ person: p, colIdx, rowIdx }) => {
                const isFemale = p.sex === 'female';
                const dotCenterX = getDotCenterX(colIdx, p.name, p.id);
                const dotCenterY = rowIdx * ROW_PX + DOT_CY_IN_ROW;
                const textLeftX = colIdx * COL_UNIT + NAME_BOX_LEFT_IN_COL;
                const textTop = rowIdx * ROW_PX + (variant === 'style_1' ? 1 : 3);
                const spouseItems = !p.isSpouse
                  ? resolveDiaoxianSpouseItems(p, body.showSpouse)
                  : [];
                const pageRefLabel = p.shixiPageRef
                  ? formatCompactPageNo(p.shixiPageRef, pageNumberStyle)
                  : null;

                return (
                  <React.Fragment key={p.id}>
                    <span
                      className={`absolute rounded-full -translate-x-1/2 -translate-y-1/2 ${
                        isFemale
                          ? 'bg-white border-[1.5px] border-[#c81e1e]'
                          : 'bg-[#c81e1e]'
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
                      {variant === 'style_1' && pageRefLabel && (
                        <div className="text-[8.5px] leading-[10px] text-[#6b635b] tabular-nums">
                          {pageRefLabel}页
                        </div>
                      )}
                      {variant === 'style_3' && p.rank && (
                        <div className="text-[8.5px] leading-[10px] text-[#6b635b]">
                          {p.rank}
                        </div>
                      )}
                      <div
                        className={
                          p.isSpouse
                            ? 'italic font-normal text-[11px] leading-[16px] text-[#4a423b] truncate'
                            : 'font-bold text-[12px] leading-[16px] text-[#1c1815] truncate'
                        }
                        style={{ fontFamily: SERIF_FONT }}
                        data-diaoxian-spouse={p.isSpouse ? 'true' : undefined}
                      >
                        {p.name}
                      </div>
                      {variant === 'style_2' && pageRefLabel && (
                        <div className="text-[8.5px] leading-[10px] text-[#6b635b] tabular-nums">
                          {pageRefLabel}页
                        </div>
                      )}
                      {variant === 'style_3' && p.briefBio && (
                        <div
                          className={`flex justify-center whitespace-nowrap tabular-nums leading-[11px] text-[#6b635b] ${
                            p.briefBio.length >= 13 ? 'text-[7.5px]' : 'text-[8.5px]'
                          }`}
                          style={{ fontFamily: SERIF_FONT }}
                          data-testid="diaoxian-lifespan-caption"
                        >
                          {p.briefBio}
                        </div>
                      )}
                      {spouseItems.length > 0 && (
                        <div
                          className="text-[10px] leading-[12.5px] mt-[1px] break-words"
                          style={{ fontFamily: SERIF_FONT }}
                          data-testid="diaoxian-spouse-caption"
                        >
                          {spouseItems.map((sp, spIdx) => (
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
                      {p.continuationPageRef && (
                        <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                          {onJumpToPage ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToPage(p.continuationPageRef!)
                              }
                              className="hover:text-primary cursor-pointer"
                            >
                              ↘
                              {formatCompactPageNo(
                                p.continuationPageRef,
                                pageNumberStyle,
                              )}
                            </button>
                          ) : (
                            <>
                              ↘
                              {formatCompactPageNo(
                                p.continuationPageRef,
                                pageNumberStyle,
                              )}
                            </>
                          )}
                        </div>
                      )}
                      {p.continuationFromPageRef && (
                        <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                          {onJumpToPage ? (
                            <button
                              type="button"
                              onClick={() =>
                                onJumpToPage(p.continuationFromPageRef!)
                              }
                              className="hover:text-primary cursor-pointer"
                            >
                              ↖
                              {formatCompactPageNo(
                                p.continuationFromPageRef,
                                pageNumberStyle,
                              )}
                            </button>
                          ) : (
                            <>
                              ↖
                              {formatCompactPageNo(
                                p.continuationFromPageRef,
                                pageNumberStyle,
                              )}
                            </>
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

  // Vertical diaoxian (styles 1, 2, 3)
  const vMode: VerticalDiaoxianMode =
    variant === 'style_2'
      ? 'rtl_right'
      : variant === 'style_3'
        ? 'ltr_left'
        : 'rtl_center';
  const isLeftBadge = variant === 'style_3';
  const vLayout = computeVerticalDiaoxianLayout(rawPersons, vMode);
  const TIER_H = variant === 'style_3' ? 92 : 84;
  const SVG_W = 1000;
  const BADGE_PCT = 10;
  const TREE_PCT = 100 - BADGE_PCT;
  const TREE_OFFSET_PCT = isLeftBadge ? BADGE_PCT : 0;
  const DOT_TOP = variant === 'style_3' ? 18 : 10;
  const svgH = Math.max(TIER_H, vLayout.generations.length * TIER_H);

  const toSvgX = (ratio: number) =>
    ((TREE_OFFSET_PCT + ratio * TREE_PCT) / 100) * SVG_W;

  const renderVerticalBadge = (gen: number) => {
    const label = `${variant === 'style_3' ? '第' : ''}${toChineseNumeral(gen)}世`;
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
    if (variant === 'style_3') {
      return (
        <div
          className="px-1 py-1.5 border border-[#c88c7e] outline outline-1 outline-offset-[-3px] outline-[#d9aba0] bg-[#fdfaf7] text-[#3a2520] text-[10px] font-bold leading-[1.15] tracking-widest rounded-[1px]"
          style={{
            writingMode: 'vertical-rl',
            fontFamily: SERIF_FONT,
          }}
        >
          {label}
        </div>
      );
    }
    return (
      <div
        className="px-1.5 py-1.5 bg-[#1c1815] text-white border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 text-[10px] font-bold leading-[1.15] tracking-widest rounded-[5px]"
        style={{
          writingMode: 'vertical-rl',
          fontFamily: SERIF_FONT,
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
    >
      <h2 className="text-[16px] font-bold text-center mb-2">
        {body.title || '吊线图'}
      </h2>
      <div className="flex-1 overflow-auto">
        <div className="relative w-full" style={{ height: `${svgH}px` }}>
          <svg
            className="absolute inset-0 w-full pointer-events-none"
            height={svgH}
            viewBox={`0 0 ${SVG_W} ${svgH}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            data-testid="diaoxian-connectors-vertical"
          >
            {vLayout.edges.map((edge) => {
              const pNode = vLayout.nodeById.get(edge.parentId);
              const cNode = vLayout.nodeById.get(edge.childId);
              if (!pNode || !cNode) return null;
              const px = toSvgX(pNode.centerRatio);
              const cx = toSvgX(cNode.centerRatio);
              const py = pNode.tierIdx * TIER_H + TIER_H - 12;
              const cy = cNode.tierIdx * TIER_H + DOT_TOP;
              const midY = py + (cy - py) * 0.45;
              return (
                <path
                  key={`${edge.parentId}-${edge.childId}`}
                  d={`M ${px} ${py} L ${px} ${midY} L ${cx} ${midY} L ${cx} ${cy}`}
                  stroke="#c81e1e"
                  strokeWidth="1.25"
                  fill="none"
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
              {isLeftBadge && (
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
                    const isFirstTier = tierIdx === 0 && variant === 'style_1';
                    const spouseItems = resolveDiaoxianSpouseItems(
                      n.person,
                      body.showSpouse,
                    );
                    const pageRef = n.person.shixiPageRef
                      ? formatCompactPageNo(
                          n.person.shixiPageRef,
                          pageNumberStyle,
                        )
                      : null;

                    return (
                      <div
                        key={n.person.id}
                        className="absolute -translate-x-1/2 flex flex-col items-center"
                        style={{
                          left: `${n.centerRatio * 100}%`,
                          top: '2px',
                        }}
                      >
                        {variant === 'style_3' && n.person.rank && (
                          <div className="text-[8.5px] leading-[10px] text-[#6b635b] mb-0.5 whitespace-nowrap">
                            {n.person.rank}
                          </div>
                        )}
                        <span
                          className={`rounded-full shrink-0 mb-0.5 ${
                            isFemale
                              ? 'bg-white border-[1.5px] border-[#c81e1e]'
                              : 'bg-[#c81e1e]'
                          }`}
                          style={{ width: '6px', height: '6px' }}
                        />
                        <div className="flex items-start gap-0.5">
                          <div
                            className={`font-bold text-[#1c1815] leading-none tracking-[0.06em] ${
                              isFirstTier ? 'text-[15px]' : 'text-[13px]'
                            }`}
                            style={{
                              writingMode: 'vertical-rl',
                              fontFamily: SERIF_FONT,
                            }}
                          >
                            {n.person.name}
                          </div>
                          {spouseItems.length > 0 && (
                            <div
                              className="text-[9.5px] leading-[1.15] flex gap-[1px]"
                              style={{ fontFamily: SERIF_FONT }}
                              data-testid="diaoxian-spouse-caption"
                            >
                              {spouseItems.slice(0, 2).map((sp, spIdx) => (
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
                        {pageRef && (
                          <div className="text-[8px] leading-[10px] text-[#6b635b] mt-0.5 tabular-nums whitespace-nowrap">
                            {variant === 'style_3'
                              ? `（转${pageRef}页）`
                              : `${pageRef}页`}
                          </div>
                        )}
                      </div>
                    );
                  })}
              </div>
              {!isLeftBadge && (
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

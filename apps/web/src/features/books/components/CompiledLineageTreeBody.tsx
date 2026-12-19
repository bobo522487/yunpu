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
} from '../domain/diaoxianLayout';

export const CompiledLineageTreeBody: React.FC<{
  body: Extract<PageBodyRenderScene, { kind: 'lineage_tree' }>;
  pageNumberStyle: 'chinese' | 'arabic';
  onJumpToPage?: (pageNo: number) => void;
}> = ({ body, pageNumberStyle, onJumpToPage }) => {
    const rawPersons = body.persons;
    if (body.direction === 'horizontal') {
      const hLayout = computeHorizontalDiaoxianLayout(
        rawPersons,
        body.generationsPerPage,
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

      // Full-width responsive coordinate system: all 9 generations fit 100% of page width without horizontal clipping (ADR-0114)
      const COL_UNIT = 52;
      const ROW_PX = body.showSpouse ? 50 : 38;
      const DOT_R = 2.6;
      const DOT_CY_IN_ROW = 9;
      const NAME_BOX_LEFT_IN_COL = 10;
      const NAME_BOX_W = 32; // centered at colIdx * 52 + 26 === exact column/plaque center
      const PARENT_LINE_START_IN_COL = 43.5;
      const SPINE_X_IN_COL = 1.5;
      const svgW = colCount * COL_UNIT;
      const svgH = Math.max(ROW_PX, totalRows * ROW_PX + 8);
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
      // Align dots vertically within each couple group so the vertical red line runs straight dot-to-dot (ADR-0123)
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

      // Group vertical top-continuation nodes by column so each column gets one clean vertical red spine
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

      return (
        <div className="h-full flex flex-col">
          {treeTitleText && (
            <h2 className="text-[16px] font-bold text-center mb-2">
              {treeTitleText}
            </h2>
          )}
          <div className="flex-1 overflow-y-auto overflow-x-hidden">
            <div className="w-full">
              <div
                className="grid mb-2"
                style={{ gridTemplateColumns: `repeat(${colCount}, minmax(0, 1fr))` }}
              >
                {genCols.map((g) => (
                  <div key={g} className="px-[1.5px]">
                    <div className="bg-[#1c1815] text-white text-center text-[10px] font-bold py-0.5 border border-[#1c1815] outline outline-1 outline-offset-[-2px] outline-white/80 rounded-[3px] whitespace-nowrap">
                      {g}世
                    </div>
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
                    const minChildCol = Math.min(...childNodes.map((c) => c.colIdx));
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
                          const dotCenterX = getDotCenterX(cn.colIdx, cn.person.name, cn.person.id);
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
                  {Array.from(topSpouseContByCol.entries()).map(([colIdx, items]) => (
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
                  ))}
                  {nodes
                    .filter((n) => Boolean(n.person.continuationFromPageRef))
                    .map((n) => {
                      const cy = n.rowIdx * ROW_PX + DOT_CY_IN_ROW;
                      const dotCenterX = getDotCenterX(n.colIdx, n.person.name, n.person.id);
                      const stubStartX = Math.max(0.5, n.colIdx * COL_UNIT + SPINE_X_IN_COL);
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
                  const textTop = rowIdx * ROW_PX + 1;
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
                        <div
                          className={
                            p.isSpouse
                              ? 'italic font-normal text-[11px] leading-[16px] text-[#4a423b] truncate'
                              : 'font-bold text-[12px] leading-[16px] text-[#1c1815] truncate'
                          }
                          style={{ fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" }}
                          data-diaoxian-spouse={p.isSpouse ? 'true' : undefined}
                        >
                          {p.name}
                        </div>
                        {!p.isSpouse && (() => {
                          const spouseItems = resolveDiaoxianSpouseItems(
                            p,
                            body.showSpouse,
                          );
                          if (spouseItems.length === 0) return null;
                          return (
                            <div
                              className="text-[10px] leading-[12.5px] mt-[1px] break-words"
                              style={{ fontFamily: "'Noto Serif SC', 'Songti SC', 'SimSun', serif" }}
                              data-testid="diaoxian-spouse-caption"
                            >
                              {spouseItems.map((sp, spIdx) => (
                                <span
                                  key={`${sp.prefix}-${sp.name}-${spIdx}`}
                                  className={spIdx > 0 ? 'ml-1 inline-block' : 'inline-block'}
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
                          );
                        })()}
                        {p.continuationPageRef && (
                          <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() => onJumpToPage(p.continuationPageRef!)}
                                className="hover:text-primary cursor-pointer"
                              >
                                ↘{formatCompactPageNo(p.continuationPageRef, pageNumberStyle)}
                              </button>
                            ) : (
                              <>↘{formatCompactPageNo(p.continuationPageRef, pageNumberStyle)}</>
                            )}
                          </div>
                        )}
                        {p.continuationFromPageRef && (
                          <div className="text-[9px] leading-[11px] text-[#6b635b] tabular-nums">
                            {onJumpToPage ? (
                              <button
                                type="button"
                                onClick={() => onJumpToPage(p.continuationFromPageRef!)}
                                className="hover:text-primary cursor-pointer"
                              >
                                ↖{formatCompactPageNo(p.continuationFromPageRef, pageNumberStyle)}
                              </button>
                            ) : (
                              <>↖{formatCompactPageNo(p.continuationFromPageRef, pageNumberStyle)}</>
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

    const vLayout = computeVerticalDiaoxianLayout(rawPersons);
    const TIER_H = body.showSpouse ? 82 : 68;
    const SVG_W = 1000;
    const svgH = Math.max(TIER_H, vLayout.generations.length * TIER_H);

    return (
      <div className="h-full flex flex-col">
        <h2 className="text-[16px] font-bold text-center mb-3">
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
                const px = pNode.centerRatio * SVG_W * 0.88;
                const cx = cNode.centerRatio * SVG_W * 0.88;
                const py = pNode.tierIdx * TIER_H + (body.showSpouse ? 50 : 38);
                const cy = cNode.tierIdx * TIER_H + 10;
                const midY = (py + cy) / 2;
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
                className="absolute left-0 right-0 flex items-center border-t border-dashed border-[#d6cfc7] first:border-t-0"
                style={{ top: `${tierIdx * TIER_H}px`, height: `${TIER_H}px` }}
              >
                <div className="relative flex-1 h-full">
                  {vLayout.nodes
                    .filter((n) => n.tierIdx === tierIdx)
                    .map((n) => (
                      <div
                        key={n.person.id}
                        className="absolute top-[10px] -translate-x-1/2 bg-white border border-[#1c1815] px-2.5 py-1 text-[13px] font-bold text-center whitespace-nowrap rounded-[2px]"
                        style={{ left: `${n.centerRatio * 88}%` }}
                      >
                        <div>{n.person.name}</div>
                        {(() => {
                          const spouseItems = resolveDiaoxianSpouseItems(
                            n.person,
                            body.showSpouse,
                          );
                          if (spouseItems.length === 0) return null;
                          return (
                            <div
                              className="text-[10px] leading-tight mt-0.5"
                              data-testid="diaoxian-spouse-caption"
                            >
                              {spouseItems.map((sp, spIdx) => (
                                <span
                                  key={`${sp.prefix}-${sp.name}-${spIdx}`}
                                  className={spIdx > 0 ? 'ml-1 inline-block' : 'inline-block'}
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
                          );
                        })()}
                      </div>
                    ))}
                </div>
                <div className="w-[12%] text-right text-[11px] font-semibold text-[#6b635b] pr-1">
                  {toChineseNumeral(gen)}世
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    );
};

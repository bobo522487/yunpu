import React from 'react';
import type { PageBodyRenderScene } from '../domain/bookPageScene';
import { getBookFontStack } from '../domain/bookTypesettingSpec';
import {
  buildHorizontalLineageTreeDrawPlan,
  buildVerticalLineageTreeDrawPlan,
  createWebHorizontalTreeMetrics,
  createWebVerticalTreeMetrics,
} from '../domain/lineageTreeDrawPlan';
import { GenerationTitlePlaque } from './GenerationTitlePlaque';

export {
  computeDiaoxianFitMetrics,
  computeVerticalNodeAnchorMetrics,
  type DiaoxianFitMetrics,
  type VerticalNodeAnchorMetrics,
} from '../domain/lineageTreeDrawPlan';

const SERIF_FONT = "'Noto Serif SC', 'Songti SC', 'SimSun', serif";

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

  if (body.direction === 'horizontal') {
    const plan = buildHorizontalLineageTreeDrawPlan(
      {
        persons: body.persons,
        generationsPerPage: body.generationsPerPage,
        variant: body.variant,
        pageNumberStyle,
        showSpouse: body.showSpouse,
        lineColor: body.lineColor,
        personPageRefMode: body.personPageRefMode,
      },
      createWebHorizontalTreeMetrics({ viewportHeight }),
    );
    const { variant, colCount, fit, canvas, generationPlaques, nodes, segments } =
      plan;
    const toPct = (x: number) => `${(x / canvas.width) * 100}%`;

    const renderHorizontalPlaque = (label: string) => {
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

    return (
      <div
        className="h-full flex flex-col"
        data-diaoxian-direction="horizontal"
        data-diaoxian-variant={variant}
        data-diaoxian-line-color={canvas.lineColor}
        data-chart-geometry={body.chartGeometry}
      >
        {body.title && (
          <h2 className="text-[16px] font-bold text-center mb-2">
            {body.title}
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
              fit.scale < 1
                ? {
                    transform: `scale(${fit.scale})`,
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
              {generationPlaques.map((plaque) => (
                <div key={plaque.gen} className="px-[2px]">
                  {renderHorizontalPlaque(plaque.label)}
                </div>
              ))}
            </div>
            <div
              className="relative w-full"
              style={{ height: `${canvas.height}px` }}
            >
              <svg
                className="absolute inset-0 w-full h-full pointer-events-none"
                viewBox={`0 0 ${canvas.width} ${canvas.height}`}
                preserveAspectRatio="none"
                aria-hidden="true"
                data-testid="diaoxian-connectors-horizontal"
              >
                {segments.map((seg, idx) => (
                  <line
                    key={`${seg.kind}-${idx}`}
                    x1={seg.x1}
                    y1={seg.y1}
                    x2={seg.x2}
                    y2={seg.y2}
                    stroke={seg.isSecondary ? '#7a2e22' : canvas.strokeColor}
                    strokeWidth="1.2"
                    strokeDasharray={seg.isSecondary ? '4 3' : undefined}
                    vectorEffect="non-scaling-stroke"
                    data-testid={
                      seg.kind === 'spouse_bus'
                        ? 'diaoxian-spouse-bus'
                        : undefined
                    }
                  />
                ))}
              </svg>
              {nodes.map((node) => {
                const { person: p, captions } = node;
                return (
                  <React.Fragment key={p.id}>
                    <span
                      className={`absolute -translate-x-1/2 -translate-y-1/2 ${
                        captions.isMissingPlaceholder
                          ? 'border border-dashed border-[#9c9288] bg-[#faf8f5] rounded-[2px]'
                          : `rounded-full ${
                              node.isFemale
                                ? canvas.lineColor === 'black'
                                  ? 'bg-white border-[1.5px] border-[#1c1815]'
                                  : 'bg-white border-[1.5px] border-[#c81e1e]'
                                : canvas.lineColor === 'black'
                                  ? 'bg-[#1c1815]'
                                  : 'bg-[#c81e1e]'
                            }`
                      }`}
                      style={{
                        left: toPct(node.dotX),
                        top: `${node.y}px`,
                        width: `${canvas.dotRadius * 2}px`,
                        height: `${canvas.dotRadius * 2}px`,
                      }}
                    />
                    <div
                      className="absolute leading-tight text-center"
                      style={{
                        left: toPct(node.textLeftX),
                        top: `${node.textTopY}px`,
                        width: toPct(node.textWidth),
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
                        <span>{p.name}</span>
                        {captions.besidePageRef && (
                          <span
                            className="ml-0.5 text-[8.5px] font-normal text-[#6b635b]"
                            data-testid="diaoxian-beside-page-ref"
                          >
                            {captions.besidePageRef.label}
                          </span>
                        )}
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

  // 竖排吊线图：由 lineageTreeDrawPlan 统一计算节点、连线、欧式跨页横梁与续接桩
  const plan = buildVerticalLineageTreeDrawPlan(
    {
      persons: body.persons,
      variant: body.variant,
      chartGeometry: body.chartGeometry,
      showTierPlaques: body.showTierPlaques,
      generations: body.generations,
      crossPageBuses: body.crossPageBuses,
      pageNumberStyle,
      showSpouse: body.showSpouse,
      lineColor: body.lineColor,
      personPageRefMode: body.personPageRefMode,
    },
    createWebVerticalTreeMetrics({ viewportHeight }),
  );
  const {
    isEulerGrid,
    showPlaques,
    isLeftBadge,
    variant,
    variantSpec,
    fit,
    canvas,
    tiers,
    nodes,
    connectors,
    crossPageBuses,
    prevPageContinuationLines,
  } = plan;
  const chartFontFamily = isEulerGrid
    ? getBookFontStack(body.typography.body.fontFamily)
    : SERIF_FONT;

  const renderVerticalBadge = (label: string) => {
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
    if (variant === 'style_1') {
      return (
        <div
          className="min-w-[24px] min-h-[64px] flex items-center justify-center px-1.5 py-2 border-[1.5px] border-[#b91c1c] outline outline-1 outline-offset-[-3px] outline-[#dc2626]/70 bg-white text-[#1c1815] text-[10.5px] font-bold leading-[1.2] tracking-widest rounded-[4px]"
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
      data-diaoxian-line-color={canvas.lineColor}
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
            height: `${canvas.height}px`,
            ...(fit.scale < 1
              ? {
                  transform: `scale(${fit.scale})`,
                  transformOrigin: 'top center',
                }
              : {}),
          }}
        >
          <svg
            className="absolute inset-0 w-full pointer-events-none"
            height={canvas.height}
            viewBox={`0 0 ${canvas.width} ${canvas.height}`}
            preserveAspectRatio="none"
            aria-hidden="true"
            data-testid="diaoxian-connectors-vertical"
          >
            {connectors.map((conn) => (
              <path
                key={`${conn.parentId}-${conn.childId}`}
                d={`M ${conn.x1} ${conn.y1} L ${conn.x1} ${conn.midY} L ${conn.x2} ${conn.midY} L ${conn.x2} ${conn.y2}`}
                stroke={conn.isSecondary ? '#7a2e22' : canvas.strokeColor}
                strokeWidth="1.25"
                strokeDasharray={conn.isSecondary ? '4 3' : undefined}
                fill="none"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            {crossPageBuses.map((bus) => (
              <g
                key={`xbus-${bus.parentId}-${bus.flow}`}
                data-testid="diaoxian-cross-page-bus"
                data-bus-flow={bus.flow}
              >
                {bus.parentDrop && (
                  <line
                    x1={bus.parentDrop.x}
                    y1={bus.parentDrop.y1}
                    x2={bus.parentDrop.x}
                    y2={bus.parentDrop.y2}
                    stroke={canvas.strokeColor}
                    strokeWidth="1.25"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                <line
                  x1={bus.busStartX}
                  y1={bus.busY}
                  x2={bus.busEndX}
                  y2={bus.busY}
                  stroke={canvas.strokeColor}
                  strokeWidth="1.25"
                  vectorEffect="non-scaling-stroke"
                />
                {bus.childDrops.map((drop) => (
                  <line
                    key={`xbus-drop-${drop.childId}`}
                    x1={drop.x}
                    y1={drop.y1}
                    x2={drop.x}
                    y2={drop.y2}
                    stroke={drop.isSecondary ? '#7a2e22' : canvas.strokeColor}
                    strokeWidth="1.25"
                    strokeDasharray={drop.isSecondary ? '4 3' : undefined}
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
                {bus.edgeLabel && (
                  <text
                    x={bus.edgeLabelX}
                    y={bus.busY - 4}
                    textAnchor="end"
                    fontSize="10"
                    fill="#7a2e22"
                  >
                    {bus.edgeLabel}
                  </text>
                )}
              </g>
            ))}
            {prevPageContinuationLines.map((line) => (
              <line
                key={`cont-${line.personId}`}
                x1={line.x}
                y1={line.y1}
                x2={line.x}
                y2={line.y2}
                stroke={canvas.strokeColor}
                strokeWidth="1.25"
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </svg>
          {tiers.map((tier) => (
            <div
              key={tier.gen}
              className="absolute left-0 right-0 flex items-center"
              style={{ top: `${tier.topY}px`, height: `${tier.height}px` }}
            >
              {showPlaques && isLeftBadge && (
                <div
                  className="shrink-0 flex items-center justify-center"
                  style={{ width: `${canvas.badgePct}%` }}
                >
                  {renderVerticalBadge(tier.label)}
                </div>
              )}
              <div className="relative flex-1 h-full">
                {nodes
                  .filter((n) => n.tierIdx === tier.tierIdx)
                  .map((n) => {
                    const { person, captions, isFemale, isTopTierEuler, isFirstTierLarge } = n;

                    if (isEulerGrid) {
                      const anchorTop = isTopTierEuler
                        ? canvas.eulerTopDotPad
                        : canvas.eulerSubDotPad;
                      return (
                        <div
                          key={person.id}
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
                                  {captions.continuationBack.label}
                                </button>
                              ) : (
                                captions.continuationBack.label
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
                                        ? canvas.lineColor === 'black'
                                          ? 'bg-white border-[1.5px] border-[#1c1815]'
                                          : 'bg-white border-[1.5px] border-[#c81e1e]'
                                        : canvas.lineColor === 'black'
                                          ? 'bg-[#1c1815]'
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
                              {person.name}
                            </div>
                            {captions.besidePageRef && (
                              <div
                                className="absolute left-full top-0 ml-[2px] text-[9px] leading-[1.1] text-[#5c544d] whitespace-nowrap"
                                style={{
                                  writingMode: 'vertical-rl',
                                  textOrientation: 'upright',
                                  fontFamily: chartFontFamily,
                                }}
                                data-testid="diaoxian-beside-page-ref"
                              >
                                {captions.besidePageRef.label}
                              </div>
                            )}
                            {captions.spouseItems.length > 0 && (
                              <div
                                className="absolute right-full bottom-0 mr-[2px] text-[9.5px] leading-[1.12] flex items-end gap-[1px] whitespace-nowrap"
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
                                  {captions.continuationForward.label}
                                </button>
                              ) : (
                                captions.continuationForward.label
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
                        key={person.id}
                        className="absolute -translate-x-1/2 flex flex-col items-center"
                        style={{
                          left: `${n.centerRatio * 100}%`,
                          top: `${canvas.nonEulerTopOffset}px`,
                        }}
                      >
                        {captions.ancestorLabel && (
                          <div
                            className="absolute bottom-full mb-[3px] text-[8.5px] leading-[1.08] text-[#3a332d] whitespace-nowrap"
                            style={{
                              writingMode: 'vertical-rl',
                              textOrientation: 'upright',
                              fontFamily: SERIF_FONT,
                            }}
                            data-testid="diaoxian-ancestor-label"
                          >
                            {captions.ancestorLabel}
                          </div>
                        )}
                        {captions.continuationBackMeta ? (
                          <div
                            className="absolute bottom-full mb-[3px] flex flex-col items-center text-[#3a332d] whitespace-nowrap"
                            data-testid="diaoxian-continuation-back"
                          >
                            {captions.continuationBackMeta.fatherNote && (
                              <span
                                className="text-[8px] leading-[1.08]"
                                style={{
                                  writingMode: 'vertical-rl',
                                  textOrientation: 'upright',
                                  fontFamily: SERIF_FONT,
                                }}
                              >
                                {captions.continuationBackMeta.fatherNote}
                              </span>
                            )}
                            {onJumpToPage && captions.continuationBack ? (
                              <button
                                type="button"
                                onClick={() =>
                                  onJumpToPage(captions.continuationBack!.pageNo)
                                }
                                className="text-[8px] leading-[10px] tabular-nums hover:text-primary cursor-pointer"
                              >
                                {captions.continuationBackMeta.pageTag}
                              </button>
                            ) : (
                              <span className="text-[8px] leading-[10px] tabular-nums">
                                {captions.continuationBackMeta.pageTag}
                              </span>
                            )}
                          </div>
                        ) : captions.continuationBack ? (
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
                        ) : null}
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
                                    ? canvas.lineColor === 'black'
                                      ? 'bg-white border-[1.5px] border-[#1c1815]'
                                      : 'bg-white border-[1.5px] border-[#c81e1e]'
                                    : canvas.lineColor === 'black'
                                      ? 'bg-[#1c1815]'
                                      : 'bg-[#c81e1e]'
                                }`
                          }`}
                          data-testid="diaoxian-gender-dot"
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
                                    isFirstTierLarge ? 'text-[15px]' : 'text-[13px]'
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
                            {person.name}
                          </div>
                          {captions.besidePageRef && (
                            <div
                              className="absolute right-full top-0 mr-[2px] text-[8.5px] leading-[1.1] text-[#5c544d] whitespace-nowrap"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'upright',
                                fontFamily: SERIF_FONT,
                              }}
                              data-testid="diaoxian-beside-page-ref"
                            >
                              {captions.besidePageRef.label}
                            </div>
                          )}
                          {captions.spouseItems.length > 0 && (
                            <div
                              className="absolute left-full bottom-0 ml-[2px] text-[9.5px] leading-[1.15] flex items-end gap-[1px] whitespace-nowrap"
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
                  style={{ width: `${canvas.badgePct}%` }}
                >
                  {renderVerticalBadge(tier.label)}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  CUSTOM_PAGE_MARGIN_MAX_MM,
  CUSTOM_PAGE_MARGIN_MIN_MM,
  clampCustomPageMarginsMm,
  resolveDefaultPageEdgeMarginsMm,
  resolvePaperDimensionsMm,
  type CustomPageMarginsMm,
} from '../domain/bookTypesettingSpec';
import type { BookLayoutConfig } from '../types';

export interface CustomPageMarginsDialogProps {
  open: boolean;
  layout: BookLayoutConfig;
  onOpenChange: (open: boolean) => void;
  onConfirm: (next: CustomPageMarginsMm) => void;
  onResetDefault: () => void;
}

const PAPER_SIZE_LABELS: Record<string, string> = {
  thread_185x290: '标准线装',
  d16_210x285: '大度 16 开',
  k16_185x260: '正度 16 开',
};

const BINDING_LABELS: Record<string, string> = {
  thread: '仿古线装',
  hardcover: '硬壳精装',
};

function formatMmValue(mm: number): string {
  const rounded = Math.round(mm * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

interface MarginFieldConfig {
  key: keyof CustomPageMarginsMm;
  label: string;
  testId: string;
}

const MARGIN_FIELDS: readonly MarginFieldConfig[] = [
  { key: 'topMm', label: '天头', testId: 'custom-margin-top' },
  { key: 'bottomMm', label: '地脚', testId: 'custom-margin-bottom' },
  { key: 'leftMm', label: '左边', testId: 'custom-margin-left' },
  { key: 'rightMm', label: '右边', testId: 'custom-margin-right' },
];

export const CustomPageMarginsDialog: React.FC<CustomPageMarginsDialogProps> = ({
  open,
  layout,
  onOpenChange,
  onConfirm,
  onResetDefault,
}) => {
  const paperMm = useMemo(
    () => resolvePaperDimensionsMm(layout.paperSize),
    [layout.paperSize],
  );
  const defaultEdgeMm = useMemo(
    () => resolveDefaultPageEdgeMarginsMm(layout),
    [layout],
  );

  const initialDraft = useMemo<CustomPageMarginsMm>(() => {
    if (layout.customPageMargins) {
      return clampCustomPageMarginsMm(layout.customPageMargins, paperMm);
    }
    return clampCustomPageMarginsMm(
      {
        topMm: defaultEdgeMm.topMm,
        bottomMm: defaultEdgeMm.bottomMm,
        leftMm: defaultEdgeMm.leftMm,
        rightMm: defaultEdgeMm.rightMm,
      },
      paperMm,
    );
  }, [layout.customPageMargins, defaultEdgeMm, paperMm]);

  const [draft, setDraft] = useState<CustomPageMarginsMm>(initialDraft);

  useEffect(() => {
    if (open) {
      setDraft(initialDraft);
    }
  }, [open, initialDraft]);

  const activeMargins = useMemo(
    () => clampCustomPageMarginsMm(draft, paperMm),
    [draft, paperMm],
  );

  const handleFieldChange = (
    key: keyof CustomPageMarginsMm,
    rawValue: string,
  ) => {
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) {
      setDraft((prev) => ({ ...prev, [key]: 0 }));
      return;
    }
    const clamped = Math.max(
      CUSTOM_PAGE_MARGIN_MIN_MM,
      Math.min(CUSTOM_PAGE_MARGIN_MAX_MM, Math.round(parsed * 10) / 10),
    );
    setDraft((prev) => ({ ...prev, [key]: clamped }));
  };

  const handleConfirm = () => {
    onConfirm(clampCustomPageMarginsMm(draft, paperMm));
    onOpenChange(false);
  };

  const handleReset = () => {
    onResetDefault();
    onOpenChange(false);
  };

  // Interactive SVG preview geometry (proportional to actual paper size)
  const svgW = 360;
  const svgH = 290;
  const maxPaperDrawW = 220;
  const maxPaperDrawH = 228;
  const mmToSvg = Math.min(
    maxPaperDrawW / paperMm.widthMm,
    maxPaperDrawH / paperMm.heightMm,
  );
  const drawPaperW = paperMm.widthMm * mmToSvg;
  const drawPaperH = paperMm.heightMm * mmToSvg;
  const paperX = (svgW - drawPaperW) / 2;
  const paperY = (svgH - drawPaperH) / 2;

  const defRect = {
    xMm: defaultEdgeMm.leftMm,
    yMm: defaultEdgeMm.topMm,
    wMm: Math.max(1, paperMm.widthMm - defaultEdgeMm.leftMm - defaultEdgeMm.rightMm),
    hMm: Math.max(1, paperMm.heightMm - defaultEdgeMm.topMm - defaultEdgeMm.bottomMm),
  };
  const tgtRect = {
    xMm: activeMargins.leftMm,
    yMm: activeMargins.topMm,
    wMm: Math.max(1, paperMm.widthMm - activeMargins.leftMm - activeMargins.rightMm),
    hMm: Math.max(1, paperMm.heightMm - activeMargins.topMm - activeMargins.bottomMm),
  };
  const frameSizeLabel = `${formatMmValue(tgtRect.wMm)}×${formatMmValue(tgtRect.hMm)} mm`;

  const bindingLabel =
    BINDING_LABELS[layout.bindingStyle ?? 'thread'] ?? '标准装订';
  const paperLabel =
    PAPER_SIZE_LABELS[layout.paperSize ?? 'thread_185x290'] ?? '标准开本';

  const tgtX = paperX + tgtRect.xMm * mmToSvg;
  const tgtY = paperY + tgtRect.yMm * mmToSvg;
  const tgtW = tgtRect.wMm * mmToSvg;
  const tgtH = tgtRect.hMm * mmToSvg;

  const defX = paperX + defRect.xMm * mmToSvg;
  const defY = paperY + defRect.yMm * mmToSvg;
  const defW = defRect.wMm * mmToSvg;
  const defH = defRect.hMm * mmToSvg;

  const calloutColor = '#9b1c1c';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-w-[780px] p-0 overflow-hidden gap-0"
        data-testid="custom-page-margins-dialog"
      >
        <DialogHeader className="px-6 py-4 border-b border-border/70">
          <DialogTitle className="text-[18px] font-semibold tracking-tight text-foreground">
            自定义页边距
          </DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 md:grid-cols-[290px_1fr] gap-6 px-6 py-5">
          {/* Left: 4 margin inputs */}
          <div className="flex flex-col gap-4">
            <div className="text-xs text-muted-foreground">
              {bindingLabel} · {paperLabel}（{paperMm.widthMm}×{paperMm.heightMm}{' '}
              mm）
            </div>

            <div className="grid grid-cols-2 gap-3">
              {MARGIN_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="flex flex-col gap-1.5"
                >
                  <span className="text-xs font-medium text-foreground">
                    {field.label}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.5"
                      min={CUSTOM_PAGE_MARGIN_MIN_MM}
                      max={CUSTOM_PAGE_MARGIN_MAX_MM}
                      data-testid={field.testId}
                      aria-label={field.label}
                      value={draft[field.key]}
                      onChange={(e) =>
                        handleFieldChange(field.key, e.target.value)
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm tabular-nums text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                    <span className="text-xs text-muted-foreground shrink-0">
                      mm
                    </span>
                  </div>
                </label>
              ))}
            </div>

            <div className="text-[11px] text-muted-foreground">
              四边可填 {CUSTOM_PAGE_MARGIN_MIN_MM}~{CUSTOM_PAGE_MARGIN_MAX_MM}{' '}
              mm，步进 0.5 mm；以单页（奇数页）为准，偶数页左右自动镜像。
            </div>

            <p className="text-xs leading-relaxed text-muted-foreground pt-1 border-t border-border/60">
              按「整页 → 去页边距 → 去页眉/版心 → 内容区」重新排版与分页，字号保持不变。整本谱书各版式共用这一份设置。
            </p>
          </div>

          {/* Right: Live mm schematic preview */}
          <div className="flex flex-col gap-2">
            <div className="rounded-lg border border-border/70 bg-muted/25 flex items-center justify-center p-3">
              <svg
                viewBox={`0 0 ${svgW} ${svgH}`}
                className="w-full max-w-[360px] h-auto select-none"
                role="img"
                aria-label={`单页版心预览，${frameSizeLabel}`}
              >
                {/* Paper outline */}
                <rect
                  x={paperX}
                  y={paperY}
                  width={drawPaperW}
                  height={drawPaperH}
                  fill="#ffffff"
                  stroke="#94a3b8"
                  strokeWidth={1}
                />

                {/* Default content frame (gray dashed) */}
                <rect
                  x={defX}
                  y={defY}
                  width={defW}
                  height={defH}
                  fill="none"
                  stroke="#94a3b8"
                  strokeWidth={1}
                  strokeDasharray="4 3"
                />

                {/* Scaled content frame */}
                <rect
                  x={tgtX}
                  y={tgtY}
                  width={tgtW}
                  height={tgtH}
                  fill="#faf3f1"
                  fillOpacity={0.85}
                  stroke="#1f2937"
                  strokeWidth={1.25}
                />

                {/* Center label inside content frame */}
                <text
                  x={tgtX + tgtW / 2}
                  y={tgtY + tgtH / 2 - 4}
                  textAnchor="middle"
                  fontSize="12"
                  fill="#4b5563"
                >
                  版心
                </text>
                <text
                  x={tgtX + tgtW / 2}
                  y={tgtY + tgtH / 2 + 13}
                  textAnchor="middle"
                  fontSize="10.5"
                  fill="#6b7280"
                  data-testid="custom-margin-frame-size-label"
                >
                  {frameSizeLabel}
                </text>

                {/* Top margin callout */}
                <line
                  x1={paperX + drawPaperW / 2}
                  y1={paperY}
                  x2={paperX + drawPaperW / 2}
                  y2={tgtY}
                  stroke={calloutColor}
                  strokeWidth={1}
                />
                <text
                  x={paperX + drawPaperW / 2 + 6}
                  y={Math.max(paperY + 11, (paperY + tgtY) / 2 + 4)}
                  fontSize="10.5"
                  fill={calloutColor}
                >
                  天头 {formatMmValue(activeMargins.topMm)}
                </text>

                {/* Bottom margin callout */}
                <line
                  x1={paperX + drawPaperW / 2}
                  y1={tgtY + tgtH}
                  x2={paperX + drawPaperW / 2}
                  y2={paperY + drawPaperH}
                  stroke={calloutColor}
                  strokeWidth={1}
                />
                <text
                  x={paperX + drawPaperW / 2 + 6}
                  y={Math.min(
                    paperY + drawPaperH - 4,
                    (tgtY + tgtH + paperY + drawPaperH) / 2 + 4,
                  )}
                  fontSize="10.5"
                  fill={calloutColor}
                >
                  地脚 {formatMmValue(activeMargins.bottomMm)}
                </text>

                {/* Left margin callout */}
                <line
                  x1={paperX}
                  y1={paperY + drawPaperH / 2}
                  x2={tgtX}
                  y2={paperY + drawPaperH / 2}
                  stroke={calloutColor}
                  strokeWidth={1}
                />
                <text
                  x={paperX - 6}
                  y={paperY + drawPaperH / 2 + 3.5}
                  textAnchor="end"
                  fontSize="10.5"
                  fill={calloutColor}
                >
                  左 {formatMmValue(activeMargins.leftMm)}
                </text>

                {/* Right margin callout */}
                <line
                  x1={tgtX + tgtW}
                  y1={paperY + drawPaperH / 2}
                  x2={paperX + drawPaperW}
                  y2={paperY + drawPaperH / 2}
                  stroke={calloutColor}
                  strokeWidth={1}
                />
                <text
                  x={paperX + drawPaperW + 6}
                  y={paperY + drawPaperH / 2 + 3.5}
                  textAnchor="start"
                  fontSize="10.5"
                  fill={calloutColor}
                >
                  右 {formatMmValue(activeMargins.rightMm)}
                </text>
              </svg>
            </div>
            <p className="text-[11px] text-muted-foreground">
              灰色虚线为默认版心；图示为单页（奇数页），偶数页左右自动镜像；单位 mm。
            </p>
          </div>
        </div>

        <DialogFooter className="px-6 py-3.5 border-t border-border/70 flex flex-row items-center justify-between sm:justify-between gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={handleReset}
            data-testid="custom-margin-reset"
          >
            恢复默认（不启用）
          </Button>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              data-testid="custom-margin-confirm"
              className="bg-[#8c1814] hover:bg-[#72120f] text-white"
            >
              确定
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

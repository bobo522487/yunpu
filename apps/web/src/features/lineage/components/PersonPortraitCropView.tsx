import React, { useMemo } from 'react';
import { RotateCcw, Trash2, Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalFooter } from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import {
  computeCircleMaskInRect,
  type PortraitCropHandle,
  type PortraitRect,
  type PortraitSize,
} from '../utils/portraitCropMath';

const CORNER_HANDLES: ReadonlyArray<{
  handle: PortraitCropHandle;
  label: string;
  cursorClass: string;
  getPosition: (rect: PortraitRect) => { left: number; top: number };
}> = [
  {
    handle: 'nw',
    label: '调整左上角裁剪框',
    cursorClass: 'cursor-nwse-resize',
    getPosition: (r) => ({ left: r.x, top: r.y }),
  },
  {
    handle: 'ne',
    label: '调整右上角裁剪框',
    cursorClass: 'cursor-nesw-resize',
    getPosition: (r) => ({ left: r.x + r.width, top: r.y }),
  },
  {
    handle: 'sw',
    label: '调整左下角裁剪框',
    cursorClass: 'cursor-nesw-resize',
    getPosition: (r) => ({ left: r.x, top: r.y + r.height }),
  },
  {
    handle: 'se',
    label: '调整右下角裁剪框',
    cursorClass: 'cursor-nwse-resize',
    getPosition: (r) => ({ left: r.x + r.width, top: r.y + r.height }),
  },
];

export interface PersonPortraitCropViewProps {
  sourceUrl: string;
  displaySize: PortraitSize;
  cropRect: PortraitRect;
  hasActiveAvatar: boolean;
  isLoadingImage: boolean;
  isSavingPortrait: boolean;
  isDragOverFile: boolean;
  errorText: string | null;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  onStartMove: (event: React.PointerEvent<HTMLDivElement>) => void;
  onStartResize: (
    handle: PortraitCropHandle,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => void;
  onPointerMove: (event: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLDivElement>) => void;
  onKeyDownCropBox: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onDropFile: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragOverFile: (event: React.DragEvent<HTMLDivElement>) => void;
  onDragLeaveFile: (event: React.DragEvent<HTMLDivElement>) => void;
  onResetCrop: () => void;
  onPickFile: () => void;
  onRemoveAvatar: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export const PersonPortraitCropView: React.FC<PersonPortraitCropViewProps> = ({
  sourceUrl,
  displaySize,
  cropRect,
  hasActiveAvatar,
  isLoadingImage,
  isSavingPortrait,
  isDragOverFile,
  errorText,
  stageContainerRef,
  onStartMove,
  onStartResize,
  onPointerMove,
  onPointerUp,
  onKeyDownCropBox,
  onDropFile,
  onDragOverFile,
  onDragLeaveFile,
  onResetCrop,
  onPickFile,
  onRemoveAvatar,
  onCancel,
  onSave,
}) => {
  const hasLoadedImage =
    Boolean(sourceUrl) && displaySize.width > 0 && displaySize.height > 0;

  const circleMask = useMemo(
    () => computeCircleMaskInRect(cropRect),
    [cropRect],
  );

  const outerMaskPath = useMemo(() => {
    const w = displaySize.width;
    const h = displaySize.height;
    const { x, y, width, height } = cropRect;
    return `M 0 0 H ${w} V ${h} H 0 Z M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;
  }, [displaySize.width, displaySize.height, cropRect]);

  const printRingMaskPath = useMemo(() => {
    const { x, y, width, height } = cropRect;
    const { cx, cy, radius } = circleMask;
    if (radius <= 0) return '';
    return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z M ${cx - radius} ${cy} a ${radius} ${radius} 0 1 0 ${radius * 2} 0 a ${radius} ${radius} 0 1 0 ${-radius * 2} 0 Z`;
  }, [cropRect, circleMask]);

  return (
    <>
      <ModalBody className="flex flex-col items-center gap-3.5 py-5">
        <div
          ref={stageContainerRef}
          onDragOver={onDragOverFile}
          onDragLeave={onDragLeaveFile}
          onDrop={onDropFile}
          className="w-full flex items-center justify-center"
        >
          {hasLoadedImage ? (
            <div
              data-testid="portrait-crop-stage"
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className={cn(
                'relative w-full min-h-[260px] rounded-[var(--radius-md)] bg-neutral-950/92 border border-border overflow-hidden flex items-center justify-center select-none touch-none transition-colors',
                isDragOverFile && 'ring-2 ring-primary border-primary',
              )}
            >
              <div
                style={{
                  width: `${displaySize.width}px`,
                  height: `${displaySize.height}px`,
                }}
                className="relative shrink-0"
              >
                <img
                  src={sourceUrl}
                  alt="待裁剪头像"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    width: `${displaySize.width}px`,
                    height: `${displaySize.height}px`,
                  }}
                  className="block max-w-none max-h-none pointer-events-none select-none"
                />

                {/* Three-tier SVG mask: outer dim + print-only ring + crisp rect & circle outlines */}
                <svg
                  aria-hidden="true"
                  width={displaySize.width}
                  height={displaySize.height}
                  viewBox={`0 0 ${displaySize.width} ${displaySize.height}`}
                  className="absolute inset-0 pointer-events-none"
                >
                  <path
                    d={outerMaskPath}
                    fill="rgba(0, 0, 0, 0.62)"
                    fillRule="evenodd"
                  />
                  {printRingMaskPath && (
                    <path
                      d={printRingMaskPath}
                      fill="rgba(0, 0, 0, 0.28)"
                      fillRule="evenodd"
                      data-testid="portrait-circle-mask-ring"
                    />
                  )}
                  <rect
                    x={cropRect.x}
                    y={cropRect.y}
                    width={cropRect.width}
                    height={cropRect.height}
                    fill="none"
                    stroke="rgba(255, 255, 255, 0.9)"
                    strokeWidth={1.5}
                  />
                  {circleMask.radius > 0 && (
                    <>
                      <circle
                        cx={circleMask.cx}
                        cy={circleMask.cy}
                        r={circleMask.radius}
                        fill="none"
                        stroke="rgba(0, 0, 0, 0.35)"
                        strokeWidth={2.5}
                      />
                      <circle
                        data-testid="portrait-circle-mask"
                        cx={circleMask.cx}
                        cy={circleMask.cy}
                        r={circleMask.radius}
                        fill="none"
                        stroke="rgba(255, 255, 255, 0.94)"
                        strokeWidth={1.5}
                        strokeDasharray="5 3"
                      />
                    </>
                  )}
                </svg>

                {/* Draggable 5:7 crop box */}
                <div
                  role="application"
                  tabIndex={0}
                  aria-label="头像裁剪框，拖拽或按方向键移动，按加减号缩放"
                  data-testid="portrait-crop-box"
                  onPointerDown={onStartMove}
                  onKeyDown={onKeyDownCropBox}
                  style={{
                    left: `${cropRect.x}px`,
                    top: `${cropRect.y}px`,
                    width: `${cropRect.width}px`,
                    height: `${cropRect.height}px`,
                  }}
                  className="absolute cursor-move focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                />

                {/* 4 square corner resize handles */}
                {CORNER_HANDLES.map(({ handle, label, cursorClass, getPosition }) => {
                  const pos = getPosition(cropRect);
                  return (
                    <button
                      key={handle}
                      type="button"
                      tabIndex={-1}
                      aria-label={label}
                      data-testid={`portrait-crop-handle-${handle}`}
                      onPointerDown={(event) => onStartResize(handle, event)}
                      style={{
                        left: `${pos.left}px`,
                        top: `${pos.top}px`,
                      }}
                      className={cn(
                        'absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 flex items-center justify-center bg-transparent border-0 p-0 focus-visible:outline-none',
                        cursorClass,
                      )}
                    >
                      <span className="w-2.5 h-2.5 bg-white border border-black/45 rounded-[1.5px] shadow-xs pointer-events-none" />
                    </button>
                  );
                })}
              </div>

              {isLoadingImage && (
                <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-white text-[13px] font-medium">
                  正在载入图片…
                </div>
              )}
            </div>
          ) : (
            <div
              data-testid="portrait-upload-dropzone"
              className={cn(
                'w-full min-h-[280px] rounded-[var(--radius-md)] border-2 border-dashed px-6 py-10 flex flex-col items-center justify-center text-center transition-colors',
                isDragOverFile
                  ? 'border-primary bg-primary/[0.06]'
                  : 'border-border bg-[var(--surface-subtle)]/60 hover:border-primary/50 hover:bg-[var(--surface-subtle)]',
              )}
            >
              <div className="w-12 h-12 rounded-xl border border-border bg-card text-primary flex items-center justify-center shadow-xs">
                <Upload size={22} aria-hidden="true" />
              </div>
              <p className="mt-3.5 text-[14px] font-medium text-foreground">
                {isLoadingImage
                  ? '正在载入图片…'
                  : isDragOverFile
                    ? '松开鼠标开始裁剪'
                    : '点击选择或拖拽照片至此'}
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                支持 JPG、PNG、WebP · 标准一寸比例（25×35mm）
              </p>
              <Button
                type="button"
                size="sm"
                data-testid="portrait-pick-file-button"
                disabled={isLoadingImage}
                onClick={onPickFile}
                className="mt-4 gap-1.5"
              >
                <Upload size={14} aria-hidden="true" />
                <span>选择相片</span>
              </Button>
            </div>
          )}
        </div>

        <p
          data-testid="portrait-crop-caption"
          className="text-[12.5px] text-muted-foreground text-center leading-relaxed"
        >
          圆形头像用于网站，长方形头像用于谱书印刷
        </p>

        {errorText && (
          <div
            role="alert"
            className="w-full rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
          >
            {errorText}
          </div>
        )}
      </ModalBody>

      <ModalFooter className="justify-between">
        <div className="flex items-center gap-1">
          {hasLoadedImage && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="portrait-replace-button"
                disabled={isSavingPortrait}
                onClick={onPickFile}
                className="gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <Upload size={14} aria-hidden="true" />
                <span>更换相片</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                data-testid="portrait-reset-button"
                disabled={isSavingPortrait}
                onClick={onResetCrop}
                className="gap-1.5 text-muted-foreground hover:text-foreground"
              >
                <RotateCcw size={13} aria-hidden="true" />
                <span>重置</span>
              </Button>
            </>
          )}
          {hasActiveAvatar && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="portrait-remove-button"
              disabled={isSavingPortrait}
              onClick={onRemoveAvatar}
              className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>移除头像</span>
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSavingPortrait}
            onClick={onCancel}
          >
            取消
          </Button>
          <Button
            type="button"
            size="sm"
            data-testid="portrait-save-button"
            disabled={!hasLoadedImage || isLoadingImage || isSavingPortrait}
            onClick={onSave}
          >
            {isSavingPortrait ? '保存中…' : '保存头像'}
          </Button>
        </div>
      </ModalFooter>
    </>
  );
};

import React from 'react';
import {
  Maximize2,
  Minimize2,
  RotateCcw,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalFooter } from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import {
  PORTRAIT_CROP_DIAMETER,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
  PORTRAIT_STAGE_SIZE,
  resolvePortraitFillColor,
  type PortraitFillMode,
} from '../utils/portraitCropMath';
import { FILL_MODE_OPTIONS } from './portraitImageUtils';

export interface PersonPortraitCropViewProps {
  sourceUrl: string;
  naturalSize: { width: number; height: number } | null;
  zoom: number;
  dispW: number;
  dispH: number;
  clampedOffset: { x: number; y: number };
  fillMode: PortraitFillMode;
  autoFillColor: string;
  effectiveFillColor: string;
  isDragging: boolean;
  isLoadingImage: boolean;
  isSavingPortrait: boolean;
  canToggleCover: boolean;
  isCoverFitted: boolean;
  errorText: string | null;
  onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  onWheelZoom: (e: React.WheelEvent<HTMLDivElement>) => void;
  onToggleFitMode: () => void;
  onZoomChange: (nextZoom: number) => void;
  onFillModeChange: (nextMode: PortraitFillMode) => void;
  onResetCrop: () => void;
  onPickFile: () => void;
  onCancel: () => void;
  onSave: () => void;
}

export const PersonPortraitCropView: React.FC<PersonPortraitCropViewProps> = ({
  sourceUrl,
  naturalSize,
  zoom,
  dispW,
  dispH,
  clampedOffset,
  fillMode,
  autoFillColor,
  effectiveFillColor,
  isDragging,
  isLoadingImage,
  isSavingPortrait,
  canToggleCover,
  isCoverFitted,
  errorText,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onWheelZoom,
  onToggleFitMode,
  onZoomChange,
  onFillModeChange,
  onResetCrop,
  onPickFile,
  onCancel,
  onSave,
}) => (
  <>
    <ModalBody className="flex flex-col items-center gap-4">
      {/* Interactive Square Crop Stage */}
      <div
        data-testid="portrait-crop-stage"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheelZoom}
        onDoubleClick={onToggleFitMode}
        style={{
          width: PORTRAIT_STAGE_SIZE,
          height: PORTRAIT_STAGE_SIZE,
          backgroundColor: effectiveFillColor,
        }}
        className={cn(
          'relative rounded-lg overflow-hidden border border-border select-none touch-none shrink-0',
          naturalSize && !isLoadingImage
            ? isDragging
              ? 'cursor-grabbing'
              : 'cursor-grab'
            : 'cursor-default'
        )}
      >
        {naturalSize && sourceUrl && (
          <img
            src={sourceUrl}
            alt="待裁剪肖像"
            draggable={false}
            referrerPolicy="no-referrer"
            style={{
              width: `${dispW}px`,
              height: `${dispH}px`,
              left: '50%',
              top: '50%',
              transform: `translate(calc(-50% + ${clampedOffset.x}px), calc(-50% + ${clampedOffset.y}px))`,
            }}
            className="absolute max-w-none max-h-none pointer-events-none select-none"
          />
        )}

        {/* Circular Crop Cutout Mask */}
        <div
          aria-hidden="true"
          style={{
            width: PORTRAIT_CROP_DIAMETER,
            height: PORTRAIT_CROP_DIAMETER,
          }}
          className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/90 ring-1 ring-black/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)] pointer-events-none"
        >
          {isDragging && (
            <>
              <div className="absolute inset-x-0 top-1/2 h-px bg-black/25 shadow-[0_0_0_1px_rgba(255,255,255,0.4)]" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-black/25 shadow-[0_0_0_1px_rgba(255,255,255,0.4)]" />
            </>
          )}
        </div>

        {isLoadingImage && (
          <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[13px] font-medium">
            正在载入图片...
          </div>
        )}
      </div>

      {/* Drag / Zoom Guidance + Slider & Fill Controls */}
      <div className="w-full max-w-[380px] space-y-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            aria-label="缩小"
            title="缩小"
            disabled={!naturalSize || zoom <= PORTRAIT_MIN_ZOOM}
            onClick={() => onZoomChange(zoom - 0.15)}
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            <ZoomOut size={16} aria-hidden="true" />
          </button>

          <input
            type="range"
            aria-label="肖像缩放比例"
            min={PORTRAIT_MIN_ZOOM}
            max={PORTRAIT_MAX_ZOOM}
            step={0.02}
            value={zoom}
            disabled={!naturalSize}
            onChange={(e) => onZoomChange(parseFloat(e.target.value))}
            className="flex-1 h-1.5 accent-primary cursor-pointer"
          />

          <button
            type="button"
            aria-label="放大"
            title="放大"
            disabled={!naturalSize || zoom >= PORTRAIT_MAX_ZOOM}
            onClick={() => onZoomChange(zoom + 0.15)}
            className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
          >
            <ZoomIn size={16} aria-hidden="true" />
          </button>

          <span className="w-12 text-right text-[12px] font-medium text-muted-foreground font-mono tabular-nums shrink-0">
            {Math.round(zoom * 100)}%
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
          <div
            role="group"
            aria-label="缩小补边底色"
            className="inline-flex items-center gap-1"
          >
            <span className="text-muted-foreground mr-0.5">补边</span>
            {FILL_MODE_OPTIONS.map((opt) => {
              const active = fillMode === opt.mode;
              const swatchColor = resolvePortraitFillColor(
                opt.mode,
                autoFillColor,
              );
              return (
                <button
                  key={opt.mode}
                  type="button"
                  aria-pressed={active}
                  disabled={!naturalSize}
                  onClick={() => onFillModeChange(opt.mode)}
                  className={cn(
                    'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                    active
                      ? 'border-primary bg-[var(--surface-active)] text-primary font-medium'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]',
                  )}
                >
                  <span
                    aria-hidden="true"
                    style={{ backgroundColor: swatchColor }}
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                  />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-3">
            {canToggleCover && (
              <button
                type="button"
                disabled={!naturalSize}
                onClick={onToggleFitMode}
                className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
              >
                {isCoverFitted ? (
                  <>
                    <Minimize2 size={12} aria-hidden="true" />
                    <span>适应全图</span>
                  </>
                ) : (
                  <>
                    <Maximize2 size={12} aria-hidden="true" />
                    <span>铺满圆框</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              disabled={!naturalSize}
              onClick={onResetCrop}
              className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>重置</span>
            </button>
          </div>
        </div>

        <p className="text-[12px] text-muted-foreground text-center">
          拖动照片自由调整位置，滚轮或滑块缩放（50%–300%），双击切换适应/铺满
        </p>

        {errorText && (
          <div
            role="alert"
            className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
          >
            {errorText}
          </div>
        )}
      </div>
    </ModalBody>

    <ModalFooter className="justify-between">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={onPickFile}
        className="gap-1.5 text-muted-foreground hover:text-foreground"
      >
        <Upload size={14} aria-hidden="true" />
        <span>更换照片</span>
      </Button>

      <div className="flex items-center gap-2.5">
        <Button
          type="button"
          variant="outline"
          disabled={isSavingPortrait}
          onClick={onCancel}
        >
          取消
        </Button>
        <Button
          type="button"
          disabled={!naturalSize || isLoadingImage || isSavingPortrait}
          onClick={onSave}
        >
          {isSavingPortrait ? '保存中...' : '保存肖像'}
        </Button>
      </div>
    </ModalFooter>
  </>
);

import React, { useEffect, useId, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Home,
  Loader2,
  LocateFixed,
  Maximize2,
  Minus,
  Network,
  Plus,
  Printer,
} from 'lucide-react';
import { computeZoomControlState } from '@yunpu/genealogy-core';
import { cn } from '../../../../lib/utils';
import type { PersonDto } from '../../api';
import { SubgraphSearchInput } from './SubgraphSearchInput';

export type LineageViewDirection = 'vertical' | 'horizontal';

export interface LineageViewOption {
  value: LineageViewDirection;
  label: string;
}

export const LINEAGE_VIEW_OPTIONS: readonly LineageViewOption[] = [
  { value: 'vertical', label: '竖向谱系图' },
  { value: 'horizontal', label: '横向谱系图' },
];

export interface CanvasToolbarProps {
  zoom: number;
  minZoom?: number;
  maxZoom?: number;
  viewDirection?: LineageViewDirection;
  onExpandAll?: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomReset?: () => void;
  onResetView: () => void;
  onLocateMe?: () => void;
  onPreviewTypeset?: () => void;
  onDownloadPdf?: () => void;
  pdfExporting?: boolean;
  onPrint?: () => void;
  onSearchPersons?: (query: string) => PersonDto[];
  onAsyncSearchPersons?: (query: string) => Promise<PersonDto[]>;
  onSelectSearchResult?: (person: PersonDto) => void;
  onChangeViewDirection?: (direction: LineageViewDirection) => void;
}

const SURFACE_CLASS =
  'bg-card/95 backdrop-blur-md border border-border rounded-lg shadow-[var(--shadow-card-hover)] text-foreground';

const ICON_BUTTON_BASE =
  'flex items-center justify-center text-foreground/85 hover:text-foreground hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] disabled:opacity-40 disabled:pointer-events-none transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset';

export const CanvasToolbar: React.FC<CanvasToolbarProps> = ({
  zoom,
  minZoom = 0.2,
  maxZoom = 2.8,
  viewDirection = 'horizontal',
  onExpandAll,
  onZoomIn,
  onZoomOut,
  onZoomReset,
  onResetView,
  onLocateMe,
  onPreviewTypeset,
  onDownloadPdf,
  pdfExporting = false,
  onPrint,
  onSearchPersons,
  onAsyncSearchPersons,
  onSelectSearchResult,
  onChangeViewDirection,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!menuOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  const activeOption =
    LINEAGE_VIEW_OPTIONS.find((opt) => opt.value === viewDirection) ??
    LINEAGE_VIEW_OPTIONS[0];

  const { canZoomIn, canZoomOut, zoomPercent } = computeZoomControlState(zoom, minZoom, maxZoom);

  return (
    <div
      data-no-print="true"
      role="toolbar"
      aria-label="谱系画布工具栏"
      className="flex items-center gap-2 select-none"
    >
      {/* 1. 缩放组合卡（- | 100% | +），外层 h-10 与其余单元严格等高 40px */}
      <div
        role="group"
        aria-label="缩放控制"
        className={cn(
          SURFACE_CLASS,
          'h-10 inline-flex items-center overflow-hidden'
        )}
      >
        <button
          type="button"
          onClick={onZoomOut}
          disabled={!canZoomOut}
          title="缩小"
          aria-label="缩小"
          className={cn(ICON_BUTTON_BASE, 'h-full w-9 rounded-l-lg')}
        >
          <Minus size={15} strokeWidth={2} aria-hidden="true" />
        </button>
        <span aria-hidden="true" className="h-5 w-px bg-border/80 shrink-0" />
        <button
          type="button"
          data-testid="zoom-percentage-button"
          onClick={onZoomReset}
          title="恢复 100% 缩放"
          aria-label={`当前缩放 ${zoomPercent}%，点击恢复 100%`}
          className={cn(
            ICON_BUTTON_BASE,
            'h-full min-w-[54px] px-2 text-[12px] font-medium tabular-nums text-foreground/90'
          )}
        >
          {zoomPercent}%
        </button>
        <span aria-hidden="true" className="h-5 w-px bg-border/80 shrink-0" />
        <button
          type="button"
          onClick={onZoomIn}
          disabled={!canZoomIn}
          title="放大"
          aria-label="放大"
          className={cn(ICON_BUTTON_BASE, 'h-full w-9 rounded-r-lg')}
        >
          <Plus size={15} strokeWidth={2} aria-hidden="true" />
        </button>
      </div>

      {/* 2. 重置视图（恢复初始折叠预设与 100% 缩放，ADR-0093） */}
      <button
        type="button"
        data-testid="reset-lineage-view-button"
        onClick={onResetView}
        title="重置视图（恢复初始预设与 100% 缩放）"
        aria-label="重置视图"
        className={cn(SURFACE_CLASS, ICON_BUTTON_BASE, 'h-10 w-10')}
      >
        <Home size={16} strokeWidth={2} aria-hidden="true" />
      </button>

      {/* 3. 定位到我（仅当前谱系包含已绑定本人时展示，与其余图标按钮严格等高统一） */}
      {onLocateMe && (
        <button
          type="button"
          data-testid="locate-me-button"
          onClick={onLocateMe}
          title="定位到我"
          aria-label="定位到我"
          className={cn(SURFACE_CLASS, ICON_BUTTON_BASE, 'h-10 w-10')}
        >
          <LocateFixed size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      )}

      {/* 4. 统一排印预览与 PDF 下载（ADR-0135） */}
      {onPreviewTypeset && (
        <button
          type="button"
          data-testid="lineage-slice-preview-btn"
          onClick={onPreviewTypeset}
          title="套用谱书版式在线预览"
          aria-label="预览"
          className={cn(
            SURFACE_CLASS,
            ICON_BUTTON_BASE,
            'h-10 px-3 gap-1.5 text-[13px] font-medium whitespace-nowrap',
          )}
        >
          <BookOpen size={15} strokeWidth={2} aria-hidden="true" />
          <span>预览</span>
        </button>
      )}

      {onDownloadPdf && (
        <button
          type="button"
          data-testid="lineage-slice-pdf-btn"
          disabled={pdfExporting}
          onClick={onDownloadPdf}
          title="套用当前谱书版式下载 PDF"
          aria-label="下载 PDF"
          className={cn(
            SURFACE_CLASS,
            ICON_BUTTON_BASE,
            'h-10 px-3 gap-1.5 text-[13px] font-medium whitespace-nowrap',
          )}
        >
          {pdfExporting ? (
            <Loader2 size={15} strokeWidth={2} className="animate-spin" aria-hidden="true" />
          ) : (
            <Download size={15} strokeWidth={2} aria-hidden="true" />
          )}
          <span>{pdfExporting ? '导出中…' : '下载 PDF'}</span>
        </button>
      )}

      {!onDownloadPdf && onPrint && (
        <button
          type="button"
          data-testid="print-lineage-button"
          onClick={onPrint}
          title="打印"
          aria-label="打印"
          className={cn(SURFACE_CLASS, ICON_BUTTON_BASE, 'h-10 w-10')}
        >
          <Printer size={16} strokeWidth={2} aria-hidden="true" />
        </button>
      )}

      {/* 5. 搜索族人（本地/全谱检索族人并定位，ADR-0084） */}
      {onSearchPersons && onSelectSearchResult && (
        <SubgraphSearchInput
          onSearch={onSearchPersons}
          onAsyncSearch={onAsyncSearchPersons}
          onSelectResult={onSelectSearchResult}
          buttonClassName={cn(SURFACE_CLASS, ICON_BUTTON_BASE)}
        />
      )}

      {/* 6. 谱系视图切换菜单（竖向谱系图 / 横向谱系图） */}
      <div ref={menuContainerRef} className="relative">
        <button
          ref={triggerRef}
          type="button"
          data-testid="lineage-view-menu-button"
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen((prev) => !prev)}
          className={cn(
            SURFACE_CLASS,
            'h-10 px-3 inline-flex items-center gap-2 text-[13px] font-medium text-foreground hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset'
          )}
        >
          <Network
            size={15}
            strokeWidth={2}
            className="text-foreground/80 shrink-0"
            aria-hidden="true"
          />
          <span>{activeOption.label}</span>
          <ChevronDown
            size={14}
            strokeWidth={2}
            aria-hidden="true"
            className={cn(
              'text-muted-foreground shrink-0 transition-transform duration-[var(--motion-fast)]',
              menuOpen ? 'rotate-180' : ''
            )}
          />
        </button>

        {menuOpen && (
          <div
            id={menuId}
            role="menu"
            aria-label="切换谱系图视图"
            className={cn(
              SURFACE_CLASS,
              'absolute bottom-full left-0 mb-2 min-w-[168px] p-1 z-40'
            )}
          >
            {LINEAGE_VIEW_OPTIONS.map((option) => {
              const isSelected = option.value === viewDirection;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isSelected}
                  onClick={() => {
                    onChangeViewDirection?.(option.value);
                    setMenuOpen(false);
                  }}
                  className={cn(
                    'w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-[13px] text-left transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    isSelected
                      ? 'bg-[var(--surface-active)] text-primary font-medium'
                      : 'text-foreground hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <span className="truncate">{option.label}</span>
                  {isSelected && (
                    <Check
                      size={14}
                      strokeWidth={2.25}
                      className="text-primary shrink-0"
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
            {onExpandAll && (
              <>
                <div
                  role="separator"
                  className="my-1 h-px bg-border/80"
                />
                <button
                  type="button"
                  role="menuitem"
                  data-testid="expand-all-lineage-button"
                  onClick={() => {
                    onExpandAll();
                    setMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-md text-[13px] text-left text-foreground hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="truncate">展开全谱</span>
                  <Maximize2
                    size={13}
                    strokeWidth={2}
                    className="text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

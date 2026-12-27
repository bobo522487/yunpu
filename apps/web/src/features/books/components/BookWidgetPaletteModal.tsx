import React, { useState } from 'react';
import {
  BarChart3,
  Clock,
  FileText,
  GitFork,
  Heading,
  LayoutGrid,
  QrCode,
  ScrollText,
  Stamp,
  Users,
  X,
} from 'lucide-react';
import {
  BOOK_CANVAS_PAGE_TEMPLATES,
  BOOK_WIDGET_DEFINITIONS,
  type BookCanvasPageTemplate,
} from '../domain/bookWidgetRegistry';
import type { BookWidgetType } from '../types';

const WIDGET_ICON: Record<BookWidgetType, React.ReactNode> = {
  heading_plaque: <Heading size={16} aria-hidden="true" />,
  rich_text: <FileText size={16} aria-hidden="true" />,
  family_stats: <BarChart3 size={16} aria-hidden="true" />,
  timeline: <Clock size={16} aria-hidden="true" />,
  qr_card: <QrCode size={16} aria-hidden="true" />,
  seal_divider: <Stamp size={16} aria-hidden="true" />,
  lineage_excerpt: <GitFork size={16} aria-hidden="true" />,
  person_roster: <Users size={16} aria-hidden="true" />,
  generation_poem: <ScrollText size={16} aria-hidden="true" />,
};

export interface BookWidgetPaletteModalProps {
  open: boolean;
  mode: 'template' | 'widget';
  onClose: () => void;
  onSelectTemplate?: (
    templateId: BookCanvasPageTemplate['id'],
    customTitle?: string,
  ) => void;
  onSelectWidget?: (type: BookWidgetType) => void;
}

/**
 * 组件库与组件页模板选择弹窗（ADR-0202）：
 * - mode="template"：新建组件页（空白页 / 家族概况页 / 修谱大事记页）；
 * - mode="widget"：向当前组件页插入 6 类内置宗谱组件。
 */
export const BookWidgetPaletteModal: React.FC<BookWidgetPaletteModalProps> = ({
  open,
  mode,
  onClose,
  onSelectTemplate,
  onSelectWidget,
}) => {
  const [customTitle, setCustomTitle] = useState('');

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={mode === 'template' ? '新建组件页' : '添加画布组件'}
      data-testid="book-widget-palette-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[1px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-[520px] rounded-xl border border-border bg-card shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <LayoutGrid size={16} className="text-primary" aria-hidden="true" />
            <h2 className="text-[14px] font-semibold text-foreground">
              {mode === 'template' ? '新建组件页（自由拼装）' : '添加画布组件'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="yp-touch-target inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-[background-color,color] duration-150 hover:bg-accent hover:text-foreground"
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {mode === 'template' ? (
            <>
              <div>
                <label className="mb-1.5 block text-[12px] font-medium text-muted-foreground">
                  页面标题（留空则使用模板默认名）
                </label>
                <input
                  type="text"
                  data-testid="canvas-page-title-input"
                  value={customTitle}
                  onChange={(e) => setCustomTitle(e.target.value)}
                  placeholder="例如：家族概况、修谱大事记、卷首题词"
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-[13px] text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>

              <div className="grid grid-cols-1 gap-2">
                {BOOK_CANVAS_PAGE_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    type="button"
                    data-testid={`canvas-template-${tpl.id}`}
                    onClick={() => {
                      onSelectTemplate?.(tpl.id, customTitle.trim() || undefined);
                      setCustomTitle('');
                      onClose();
                    }}
                    className="yp-touch-target flex cursor-pointer flex-col items-start rounded-lg border border-border bg-background px-3.5 py-3 text-left transition-[border-color,background-color] duration-150 hover:border-primary/50 hover:bg-primary/5"
                  >
                    <span className="text-[13px] font-semibold text-foreground">
                      {tpl.label}
                    </span>
                    <span className="mt-0.5 text-[12px] text-muted-foreground">
                      {tpl.description}
                    </span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {BOOK_WIDGET_DEFINITIONS.map((def) => (
                <button
                  key={def.type}
                  type="button"
                  data-testid={`widget-palette-item-${def.type}`}
                  onClick={() => {
                    onSelectWidget?.(def.type);
                    onClose();
                  }}
                  className="yp-touch-target flex cursor-pointer flex-col items-start rounded-lg border border-border bg-background p-3 text-left transition-[border-color,background-color] duration-150 hover:border-primary/50 hover:bg-primary/5"
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-primary/10 text-primary">
                      {WIDGET_ICON[def.type]}
                    </span>
                    {def.isDataBound && (
                      <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[12px] font-medium text-primary">
                        动态数据
                      </span>
                    )}
                  </div>
                  <span className="mt-2 text-[13px] font-semibold text-foreground">
                    {def.label}
                  </span>
                  <span className="mt-0.5 text-[12px] leading-snug text-muted-foreground">
                    {def.description}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

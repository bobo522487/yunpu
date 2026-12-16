import { isImeComposingEvent } from '@/lib/ime';
import React, { useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Check,
  Pencil,
  Trash2,
} from 'lucide-react';
import { formatBanxinPageNumber } from '../bookFormat';
import {
  BOOK_TEMPLATE_GROUP_LABELS,
  BUILTIN_BOOK_TEMPLATES,
  type BookTemplateGroup,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import type { BookLayoutConfig, CompiledPage } from '../types';

export type BookRightTab = 'pages' | 'templates';

export interface BookRightPanelProps {
  bookName: string;
  volumeNo: string;
  hallName: string;
  layoutConfig: BookLayoutConfig;
  pages: CompiledPage[];
  activePageIndex: number;
  customTemplates: BookTemplatePreset[];
  hideTemplates?: boolean;
  onSelectPage: (index: number) => void;
  onApplyTemplate: (template: BookTemplatePreset) => void;
  onSaveCurrentAsTemplate: (name: string) => void;
  onRenameCustomTemplate: (id: string, name: string) => void;
  onDeleteCustomTemplate: (id: string) => void;
  className?: string;
}

const PAGE_TYPE_LABELS: Record<CompiledPage['type'], string> = {
  cover: '封面',
  toc: '总目',
  article: '谱文',
  lineage_index: '检索',
  lineage_tree: '吊线',
  lineage_table: '谱表',
};

const GROUP_ORDER: BookTemplateGroup[] = ['custom', 'cover', 'prose', 'lineage'];

export const BookRightPanel: React.FC<BookRightPanelProps> = ({
  bookName,
  volumeNo,
  hallName,
  layoutConfig,
  pages,
  activePageIndex,
  customTemplates,
  hideTemplates = false,
  onSelectPage,
  onApplyTemplate,
  onSaveCurrentAsTemplate,
  onRenameCustomTemplate,
  onDeleteCustomTemplate,
  className = 'flex',
}) => {
  const [activeTab, setActiveTab] = useState<BookRightTab>('pages');
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const isImeComposingRef = useRef(false);

  const groupedTemplates = useMemo(() => {
    const all = [...customTemplates, ...BUILTIN_BOOK_TEMPLATES];
    return GROUP_ORDER.map((group) => ({
      group,
      label: BOOK_TEMPLATE_GROUP_LABELS[group],
      items: all.filter((item) => item.group === group),
    })).filter((section) => section.group !== 'custom' || section.items.length > 0);
  }, [customTemplates]);

  const isThread = layoutConfig.bindingStyle === 'thread';

  const handleConfirmSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTemplateName.trim();
    if (!trimmed) return;
    onSaveCurrentAsTemplate(trimmed);
    setNewTemplateName('');
    setSavingTemplate(false);
  };

  const handleConfirmRename = (id: string) => {
    const trimmed = renamingValue.trim();
    if (trimmed) {
      onRenameCustomTemplate(id, trimmed);
    }
    setRenamingId(null);
    setRenamingValue('');
  };

  return (
    <aside
      aria-label="谱书页面与模板"
      className={`w-[248px] shrink-0 border-l border-border bg-background flex-col min-h-0 select-none ${className}`}
    >
      {/* Zongyuan-style crisp 2-Tab Header (版式步骤中模板入口已移至左侧预设面板) */}
      {hideTemplates ? (
        <div className="px-3.5 py-2.5 border-b border-border text-[12px] font-semibold text-foreground shrink-0">
          页面 ({pages.length})
        </div>
      ) : (
      <div className="flex border-b border-border shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('pages')}
          aria-pressed={activeTab === 'pages'}
          className={`flex-1 py-3 text-[12px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'pages'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          页面 ({pages.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('templates')}
          aria-pressed={activeTab === 'templates'}
          className={`flex-1 py-3 text-[12px] font-semibold border-b-2 transition-colors cursor-pointer ${
            activeTab === 'templates'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          模板
        </button>
      </div>
      )}

      {/* Tab 1: Live Page Thumbnails */}
      {(hideTemplates || activeTab === 'pages') && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3.5">
          {pages.map((page, index) => {
            const isActive = index === activePageIndex;
            const pageCode =
              layoutConfig.pageNumberStyle === 'arabic'
                ? String(page.pageNo).padStart(3, '0')
                : formatBanxinPageNumber(page.pageNo);
            return (
              <button
                key={`${page.type}-${page.pageNo}-${index}`}
                type="button"
                onClick={() => onSelectPage(index)}
                className={`w-full text-left rounded-lg p-2 border transition-all cursor-pointer group ${
                  isActive
                    ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                    : 'border-border/80 bg-[var(--surface-subtle)]/40 hover:border-[var(--border-strong)] hover:bg-muted/40'
                }`}
              >
                <div className="flex items-center justify-between mb-1.5 px-0.5">
                  <span
                    className={`text-[12px] font-semibold tabular-nums ${
                      isActive ? 'text-primary' : 'text-foreground/80'
                    }`}
                  >
                    {page.pageNo}
                  </span>
                  <span className="text-[12px] text-muted-foreground">
                    {PAGE_TYPE_LABELS[page.type]} · {pageCode}
                  </span>
                </div>

                {/* Miniature Book Page */}
                <div className="w-full aspect-[185/260] rounded-[3px] bg-[#fffdf8] dark:bg-card border border-border shadow-[0_1px_4px_rgba(0,0,0,0.06)] p-2 flex overflow-hidden text-[#1f1a14] dark:text-foreground">
                  {page.type === 'cover' ? (
                    <div className="flex-1 border border-double border-current/45 flex flex-col items-center justify-between py-3 px-1.5 text-center">
                      <span className="text-[7px] tracking-widest opacity-65 truncate max-w-full">
                        {hallName || '家族正谱'} · {volumeNo || '卷一'}
                      </span>
                      <span
                        className="text-[12px] font-bold tracking-[0.25em] leading-snug"
                        style={{
                          writingMode: isThread ? 'vertical-rl' : 'horizontal-tb',
                        }}
                      >
                        {bookName}
                      </span>
                      <span className="text-[6px] opacity-50">家谱封面</span>
                    </div>
                  ) : (
                    <div className="flex-1 border border-current/35 flex min-w-0">
                      <div className="flex-1 p-1.5 min-w-0 flex flex-col gap-1 overflow-hidden">
                        <div className="text-[8px] font-bold truncate border-b border-current/20 pb-0.5">
                          {page.title || page.eyebrowTitle || PAGE_TYPE_LABELS[page.type]}
                        </div>
                        <div className="space-y-1 opacity-55">
                          <div className="h-[3px] w-full bg-current/30 rounded-full" />
                          <div className="h-[3px] w-11/12 bg-current/25 rounded-full" />
                          <div className="h-[3px] w-4/5 bg-current/25 rounded-full" />
                          <div className="h-[3px] w-full bg-current/20 rounded-full" />
                          <div className="h-[3px] w-3/4 bg-current/20 rounded-full" />
                        </div>
                      </div>
                      {isThread && (
                        <div className="w-3.5 border-l border-current/35 flex flex-col items-center justify-between py-1 text-[6px] leading-none opacity-75 shrink-0">
                          <span style={{ writingMode: 'vertical-rl' }}>
                            {(bookName || '').slice(0, 4)}
                          </span>
                          <span style={{ writingMode: 'vertical-rl' }}>
                            {pageCode}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* Tab 2: Grouped Visual Book Template Library */}
      {!hideTemplates && activeTab === 'templates' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="p-3 border-b border-border shrink-0 space-y-2">
            <p className="text-[12px] text-muted-foreground leading-relaxed">
              收藏的谱书版式可在所有家族项目中复用。
            </p>
            {savingTemplate ? (
              <form onSubmit={handleConfirmSaveTemplate} className="flex gap-1.5">
                <input
                  type="text"
                  value={newTemplateName}
                  onChange={(e) => setNewTemplateName(e.target.value)}
                  placeholder="输入模板名称…"
                  autoFocus
                  maxLength={24}
                  className="flex-1 h-7 px-2 text-[12px] rounded-md border border-border bg-background focus:outline-none focus:border-primary"
                />
                <button
                  type="submit"
                  className="h-7 px-2 rounded-md bg-primary text-primary-foreground text-[12px] font-medium cursor-pointer shrink-0"
                >
                  保存
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewTemplateName(`${hallName || bookName}版式`);
                  setSavingTemplate(true);
                }}
                className="yp-touch-target w-full h-8 rounded-md border border-dashed border-primary/50 text-primary hover:bg-primary/[0.05] text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <BookmarkPlus size={13} />
                <span>收藏当前版式为模板</span>
              </button>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-5">
            {groupedTemplates.map((section) => (
              <div key={section.group} className="space-y-2.5">
                <div className="flex items-center justify-between border-b border-border/70 pb-1">
                  <span className="text-[12px] font-semibold text-muted-foreground">
                    {section.label}
                  </span>
                  <span className="text-[12px] text-muted-foreground tabular-nums">
                    {section.items.length}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {section.items.map((tpl) => (
                    <div
                      key={tpl.id}
                      className="group relative rounded-lg border border-border bg-card p-2 hover:border-primary/70 transition-all"
                    >
                      {/* Miniature Vertical/Horizontal Template Visual */}
                      <div className="aspect-[210/250] rounded bg-[#fffdf8] dark:bg-[var(--surface-subtle)] border border-border/70 mb-2 relative overflow-hidden flex items-center justify-center p-3 text-[#1f1a14] dark:text-foreground">
                        {tpl.isVerticalPreview ? (
                          <div className="w-full h-full border border-double border-current/40 flex flex-row-reverse justify-between p-2.5">
                            <div
                              className="text-[12px] font-bold tracking-[0.2em]"
                              style={{ writingMode: 'vertical-rl' }}
                            >
                              {tpl.name.slice(0, 6)}
                            </div>
                            <div
                              className="text-[9px] opacity-65 tracking-[0.12em]"
                              style={{ writingMode: 'vertical-rl' }}
                            >
                              {tpl.previewBadge}
                            </div>
                          </div>
                        ) : (
                          <div className="w-full h-full border border-current/30 flex flex-col justify-between p-2.5">
                            <div className="text-[12px] font-bold truncate border-b border-current/20 pb-1">
                              {tpl.name}
                            </div>
                            <div className="space-y-1.5 opacity-45">
                              <div className="h-[3px] w-full bg-current/40 rounded-full" />
                              <div className="h-[3px] w-5/6 bg-current/35 rounded-full" />
                              <div className="h-[3px] w-2/3 bg-current/30 rounded-full" />
                            </div>
                            <div className="text-[9px] opacity-65">
                              {tpl.previewBadge}
                            </div>
                          </div>
                        )}

                        {/* Hover Action Overlay */}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex flex-col items-center justify-center gap-2">
                          <button
                            type="button"
                            onClick={() => onApplyTemplate(tpl)}
                            className="yp-touch-target bg-primary text-primary-foreground text-[12px] font-medium py-1 px-3.5 rounded-full transition-opacity cursor-pointer shadow-sm"
                          >
                            应用模板
                          </button>
                          {tpl.isCustom && (
                            <div className="flex items-center gap-2 text-white text-[12px] opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => {
                                  setRenamingId(tpl.id);
                                  setRenamingValue(tpl.name);
                                }}
                                className="hover:underline flex items-center gap-0.5 cursor-pointer"
                              >
                                <Pencil size={10} /> 重命名
                              </button>
                              <span className="opacity-40">|</span>
                              <button
                                type="button"
                                onClick={() => onDeleteCustomTemplate(tpl.id)}
                                className="hover:text-red-300 flex items-center gap-0.5 cursor-pointer"
                              >
                                <Trash2 size={10} /> 删除
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {renamingId === tpl.id ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={renamingValue}
                            onChange={(e) => setRenamingValue(e.target.value)}
                            onCompositionStart={() => {
                              isImeComposingRef.current = true;
                            }}
                            onCompositionEnd={() => {
                              isImeComposingRef.current = false;
                            }}
                            onKeyDown={(e) => {
                              if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                              if (e.key === 'Enter') handleConfirmRename(tpl.id);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                            autoFocus
                            className="flex-1 h-6 px-1.5 text-[12px] rounded border border-primary bg-background focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => handleConfirmRename(tpl.id)}
                            aria-label="确认重命名"
                            className="h-6 w-6 rounded bg-primary text-primary-foreground flex items-center justify-center cursor-pointer"
                          >
                            <Check size={11} />
                          </button>
                        </div>
                      ) : (
                        <div className="text-[12px] font-medium text-foreground text-center truncate">
                          {tpl.name}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};

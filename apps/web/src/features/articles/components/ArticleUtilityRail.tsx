import { isImeComposingEvent } from '@/lib/ime';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronRight,
  PanelRightOpen,
  Pencil,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  ARTICLE_TEMPLATE_CATEGORIES,
  resolveTemplateHtml,
  useArticleTemplateStore,
  type ArticleTemplateCategory,
  type StoredArticleTemplate,
} from '../../../store/useArticleTemplateStore';
import type { ProjectArticleSeedContext } from '../types';

export interface ArticleUtilityRailProps {
  isPreview: boolean;
  seedContext: ProjectArticleSeedContext;
  onApplyTemplateHtml: (templateName: string, html: string) => void;
  getCurrentHtml: () => string;
  currentArticleTitle: string;
}

const CATEGORY_OPTIONS = ARTICLE_TEMPLATE_CATEGORIES.map((cat) => ({
  label: cat,
  value: cat,
}));

export const ArticleUtilityRail: React.FC<ArticleUtilityRailProps> = ({
  isPreview,
  seedContext,
  onApplyTemplateHtml,
  getCurrentHtml,
  currentArticleTitle,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(true);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const isImeComposingRef = useRef(false);
  const [pendingDelete, setPendingDelete] = useState<StoredArticleTemplate | null>(
    null,
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<{
    id: string;
    name: string;
    category: ArticleTemplateCategory;
    description: string;
    html: string;
  } | null>(null);

  const templates = useArticleTemplateStore((s) => s.templates);
  const hasCustomized = useArticleTemplateStore((s) => s.hasCustomized);
  const renameTemplate = useArticleTemplateStore((s) => s.renameTemplate);
  const updateTemplate = useArticleTemplateStore((s) => s.updateTemplate);
  const deleteTemplate = useArticleTemplateStore((s) => s.deleteTemplate);
  const addTemplate = useArticleTemplateStore((s) => s.addTemplate);
  const resetDefaults = useArticleTemplateStore((s) => s.resetDefaults);

  useEffect(() => {
    if (!editingTemplate) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditingTemplate(null);
    };
    document.addEventListener('keydown', handleEsc);
    return () => document.removeEventListener('keydown', handleEsc);
  }, [editingTemplate]);

  const groupedTemplates = useMemo(() => {
    return ARTICLE_TEMPLATE_CATEGORIES.map((category) => ({
      category,
      items: templates.filter((t) => t.category === category),
    })).filter((group) => group.items.length > 0);
  }, [templates]);

  const startRename = (tpl: StoredArticleTemplate, e: React.MouseEvent) => {
    e.stopPropagation();
    setRenamingId(tpl.id);
    setRenameDraft(tpl.name);
  };

  const commitRename = (id: string) => {
    if (renameDraft.trim()) {
      renameTemplate(id, renameDraft);
    }
    setRenamingId(null);
  };

  const startEdit = (tpl: StoredArticleTemplate, e: React.MouseEvent) => {
    e.stopPropagation();
    setEditingTemplate({
      id: tpl.id,
      name: tpl.name,
      category: tpl.category,
      description: tpl.description,
      html: resolveTemplateHtml(tpl, seedContext),
    });
  };

  const handleSaveCurrentAsTemplate = () => {
    const html = getCurrentHtml();
    const created = addTemplate({
      name: currentArticleTitle.trim() || '自定义谱文模板',
      category: '传记附录',
      description: '由当前谱文保存的自定义模板',
      customHtml: html,
    });
    setRenamingId(created.id);
    setRenameDraft(created.name);
  };

  if (!drawerOpen) {
    return (
      <button
        type="button"
        data-no-print="true"
        onClick={() => setDrawerOpen(true)}
        title="展开模板库"
        aria-label="展开模板库"
        className="w-8 shrink-0 border-l border-border bg-card hover:bg-muted/60 flex flex-col items-center justify-center gap-2 text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer select-none"
      >
        <PanelRightOpen size={14} />
        <span style={{ writingMode: 'vertical-rl', letterSpacing: '0.2em' }}>
          模板
        </span>
      </button>
    );
  }

  return (
    <>
      <aside
        data-no-print="true"
        aria-label="谱文模板库"
        className="w-[244px] shrink-0 border-l border-border bg-background flex flex-col min-h-0 select-none"
      >
        {/* Clean Single-Title Header */}
        <div className="h-11 px-3.5 border-b border-border flex items-center justify-between shrink-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-foreground">
              模板
            </span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              ({templates.length})
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            title="收起模板面板"
            aria-label="收起模板面板"
            className="w-7 h-7 rounded hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
          >
            <ChevronRight size={14} />
          </button>
        </div>

        {/* Grouped A4 Paper Thumbnail Gallery */}
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-5">
          {groupedTemplates.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <p className="text-[12px] text-muted-foreground">暂无可用模板</p>
              <button
                type="button"
                onClick={resetDefaults}
                className="text-[12px] text-primary hover:underline cursor-pointer"
              >
                恢复默认模板
              </button>
            </div>
          ) : (
            groupedTemplates.map(({ category, items }) => (
              <div key={category} className="space-y-3">
                <div className="flex items-center justify-between border-b border-border/70 pb-1">
                  <span className="text-xs font-bold text-muted-foreground">
                    {category}
                  </span>
                  <span className="text-[10px] text-muted-foreground/75 tabular-nums">
                    {items.length}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4">
                  {items.map((tpl) => {
                    const isRenaming = renamingId === tpl.id;
                    return (
                      <div
                        key={tpl.id}
                        className="group relative bg-card border border-border rounded-lg p-2 hover:border-primary transition-all"
                      >
                        <div className="template-card-thumb aspect-[210/297] bg-muted/40 rounded overflow-hidden mb-2 relative flex items-center justify-center">
                          {/* Miniature Traditional Vertical Paper Preview */}
                          <div
                            className="w-full h-full bg-white shadow-sm flex flex-row-reverse justify-start items-start p-4 gap-3.5 border border-black/10"
                            style={{
                              fontFamily:
                                "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
                            }}
                          >
                            <div
                              className="text-black text-[17px] font-bold tracking-[0.2em] leading-none shrink-0"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'upright',
                              }}
                            >
                              {tpl.name}
                            </div>
                            <div
                              className="text-black/75 text-[12px] tracking-[0.1em] leading-relaxed overflow-hidden max-h-full"
                              style={{
                                writingMode: 'vertical-rl',
                                textOrientation: 'upright',
                              }}
                            >
                              {tpl.description}
                            </div>
                          </div>

                          {/* Hover Action Overlay */}
                          <div className="absolute inset-0 bg-black/0 group-hover:bg-black/45 transition-colors flex flex-col items-center justify-center gap-2.5 px-2">
                            <button
                              type="button"
                              disabled={isPreview}
                              onClick={() =>
                                onApplyTemplateHtml(
                                  tpl.name,
                                  resolveTemplateHtml(tpl, seedContext),
                                )
                              }
                              className="bg-primary hover:bg-primary/90 disabled:opacity-50 text-primary-foreground text-[11px] font-medium py-1.5 px-4 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer disabled:cursor-not-allowed shadow-sm"
                            >
                              应用模板
                            </button>
                            <div className="flex items-center gap-1.5 text-white text-[10px] opacity-0 group-hover:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={(e) => startEdit(tpl, e)}
                                className="hover:underline cursor-pointer"
                              >
                                编辑模板
                              </button>
                              <span className="opacity-35">|</span>
                              <button
                                type="button"
                                onClick={(e) => startRename(tpl, e)}
                                className="hover:underline cursor-pointer"
                              >
                                重命名
                              </button>
                              <span className="opacity-35">|</span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setPendingDelete(tpl);
                                }}
                                className="hover:text-destructive-foreground hover:underline cursor-pointer"
                              >
                                删除模板
                              </button>
                            </div>
                          </div>
                        </div>

                        {/* Card Name / Inline Rename */}
                        {isRenaming ? (
                          <input
                            type="text"
                            autoFocus
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onCompositionStart={() => {
                              isImeComposingRef.current = true;
                            }}
                            onCompositionEnd={() => {
                              isImeComposingRef.current = false;
                            }}
                            onBlur={() => {
                              if (isImeComposingRef.current) return;
                              commitRename(tpl.id);
                            }}
                            onKeyDown={(e) => {
                              if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRename(tpl.id);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                            aria-label="重命名模板"
                            className="w-full text-[11px] font-medium text-foreground text-center bg-background border border-primary rounded px-1.5 py-0.5 focus:outline-none focus:ring-1 focus:ring-primary/30"
                          />
                        ) : (
                          <div
                            title={tpl.name}
                            onDoubleClick={(e) => startRename(tpl, e)}
                            className="text-[11px] font-medium text-foreground/85 text-center truncate px-1"
                          >
                            {tpl.name}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Compact Footer: Save Current as Template + Reset Defaults */}
        {!isPreview && (
          <div className="p-2.5 border-t border-border flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleSaveCurrentAsTemplate}
              className="flex-1 h-7 rounded-md border border-border bg-card hover:bg-muted text-foreground text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer"
            >
              <Plus size={12} />
              <span>存为模板</span>
            </button>
            {hasCustomized && (
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                title="恢复默认模板"
                aria-label="恢复默认模板"
                className="h-7 px-2 rounded-md border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw size={12} />
              </button>
            )}
          </div>
        )}
      </aside>

      {/* Unified Theme Edit Template Modal (matching ArticleMetaModal) */}
      {editingTemplate &&
        createPortal(
          <div
            data-no-print="true"
            className="fixed inset-0 z-[95] flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="editTemplateModalTitle"
          >
            <div
              className="fixed inset-0 bg-black/45 backdrop-blur-xs"
              onClick={() => setEditingTemplate(null)}
            />
            <div className="relative z-10 w-full max-w-lg rounded-xl border border-border bg-card shadow-xl overflow-hidden flex flex-col">
              <div className="px-5 py-4 border-b border-border flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <Pencil size={15} />
                  </div>
                  <h2
                    id="editTemplateModalTitle"
                    className="text-[15px] font-semibold text-foreground"
                  >
                    编辑模板
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingTemplate(null)}
                  aria-label="关闭弹窗"
                  className="w-7 h-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateTemplate(editingTemplate.id, {
                    name: editingTemplate.name,
                    category: editingTemplate.category,
                    description: editingTemplate.description,
                    customHtml: editingTemplate.html,
                  });
                  setEditingTemplate(null);
                }}
                className="p-5 space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="tplNameInput" className="text-[13px]">
                      模板名称
                    </Label>
                    <Input
                      id="tplNameInput"
                      value={editingTemplate.name}
                      onChange={(e) =>
                        setEditingTemplate({
                          ...editingTemplate,
                          name: e.target.value,
                        })
                      }
                      maxLength={60}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[13px]">所属分组</Label>
                    <FormSelect
                      value={editingTemplate.category}
                      onValueChange={(val) =>
                        setEditingTemplate({
                          ...editingTemplate,
                          category: val as ArticleTemplateCategory,
                        })
                      }
                      options={CATEGORY_OPTIONS}
                      aria-label="所属分组"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tplDescInput" className="text-[13px]">
                    模板简介（显示于缩略图）
                  </Label>
                  <Input
                    id="tplDescInput"
                    value={editingTemplate.description}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        description: e.target.value,
                      })
                    }
                    maxLength={120}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="tplHtmlInput" className="text-[13px]">
                    模板正文内容（HTML）
                  </Label>
                  <Textarea
                    id="tplHtmlInput"
                    rows={8}
                    value={editingTemplate.html}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        html: e.target.value,
                      })
                    }
                    className="font-mono text-[12px] leading-relaxed resize-y"
                  />
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEditingTemplate(null)}
                  >
                    取消
                  </Button>
                  <Button type="submit" size="sm">
                    保存修改
                  </Button>
                </div>
              </form>
            </div>
          </div>,
          document.body,
        )}

      {/* Unified Confirm Dialogs */}
      <ConfirmDialog
        open={Boolean(pendingDelete)}
        onOpenChange={(open) => {
          if (!open) setPendingDelete(null);
        }}
        title="删除模板"
        desc={`确定删除模板「${pendingDelete?.name ?? ''}」吗？`}
        cancelBtnText="取消"
        confirmText="删除"
        destructive
        handleConfirm={() => {
          if (pendingDelete) {
            deleteTemplate(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />

      <ConfirmDialog
        open={confirmResetOpen}
        onOpenChange={setConfirmResetOpen}
        title="恢复默认模板"
        desc="确定恢复系统默认模板吗？当前自定义修改与新增模板将被重置。"
        cancelBtnText="取消"
        confirmText="恢复默认"
        destructive
        handleConfirm={() => {
          resetDefaults();
          setConfirmResetOpen(false);
        }}
      />
    </>
  );
};

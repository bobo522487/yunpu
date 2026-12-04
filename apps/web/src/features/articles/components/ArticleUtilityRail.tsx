import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  PanelRightOpen,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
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

  const handleDelete = (tpl: StoredArticleTemplate, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`确定删除模板「${tpl.name}」吗？`)) return;
    deleteTemplate(tpl.id);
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
                className="text-[12px] text-[#8B0000] hover:underline cursor-pointer"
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
                        className="group relative bg-card border border-border rounded-lg p-2 hover:border-[#8B0000] transition-all"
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
                              className="bg-[#8B0000] hover:bg-[#700000] disabled:opacity-50 text-white text-[11px] font-medium py-1.5 px-4 rounded-full opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer disabled:cursor-not-allowed shadow-sm"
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
                                onClick={(e) => handleDelete(tpl, e)}
                                className="hover:text-red-300 cursor-pointer"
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
                            onBlur={() => commitRename(tpl.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                commitRename(tpl.id);
                              } else if (e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                            aria-label="重命名模板"
                            className="w-full text-[11px] font-medium text-foreground text-center bg-background border border-[#8B0000] rounded px-1.5 py-0.5 focus:outline-none"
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
                onClick={() => {
                  if (window.confirm('确定恢复系统默认模板吗？')) {
                    resetDefaults();
                  }
                }}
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

      {/* Edit Template Modal */}
      {editingTemplate && (
        <div
          data-no-print="true"
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setEditingTemplate(null)}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-border bg-background shadow-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-foreground">
                编辑模板
              </h3>
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                aria-label="关闭"
                className="w-7 h-7 rounded hover:bg-muted text-muted-foreground flex items-center justify-center cursor-pointer"
              >
                <X size={15} />
              </button>
            </div>
            <div className="p-4 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-muted-foreground font-medium">模板名称</span>
                  <input
                    type="text"
                    value={editingTemplate.name}
                    onChange={(e) =>
                      setEditingTemplate({ ...editingTemplate, name: e.target.value })
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-border bg-card text-foreground focus:outline-none focus:border-primary"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-muted-foreground font-medium">所属分组</span>
                  <select
                    value={editingTemplate.category}
                    onChange={(e) =>
                      setEditingTemplate({
                        ...editingTemplate,
                        category: e.target.value as ArticleTemplateCategory,
                      })
                    }
                    className="w-full h-8 px-2.5 rounded-md border border-border bg-card text-foreground focus:outline-none focus:border-primary"
                  >
                    {ARTICLE_TEMPLATE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="space-y-1 block">
                <span className="text-muted-foreground font-medium">模板简介（显示于缩略图）</span>
                <input
                  type="text"
                  value={editingTemplate.description}
                  onChange={(e) =>
                    setEditingTemplate({
                      ...editingTemplate,
                      description: e.target.value,
                    })
                  }
                  className="w-full h-8 px-2.5 rounded-md border border-border bg-card text-foreground focus:outline-none focus:border-primary"
                />
              </label>
              <label className="space-y-1 block">
                <span className="text-muted-foreground font-medium">模板正文内容（HTML）</span>
                <textarea
                  rows={8}
                  value={editingTemplate.html}
                  onChange={(e) =>
                    setEditingTemplate({ ...editingTemplate, html: e.target.value })
                  }
                  className="w-full p-2.5 rounded-md border border-border bg-card text-foreground font-mono text-[11px] leading-relaxed focus:outline-none focus:border-primary resize-y"
                />
              </label>
            </div>
            <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingTemplate(null)}
                className="h-8 px-3 rounded-md border border-border bg-card hover:bg-muted text-[12px] text-foreground cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  updateTemplate(editingTemplate.id, {
                    name: editingTemplate.name,
                    category: editingTemplate.category,
                    description: editingTemplate.description,
                    customHtml: editingTemplate.html,
                  });
                  setEditingTemplate(null);
                }}
                className="h-8 px-4 rounded-md bg-[#8B0000] hover:bg-[#700000] text-[12px] font-medium text-white cursor-pointer"
              >
                保存修改
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

import React, { useMemo, useState } from 'react';
import { ChevronRight, FilePlus2, PanelRightOpen } from 'lucide-react';
import {
  ARTICLE_TEMPLATES,
  type ArticleTemplate,
} from '../domain/articleTemplates';
import type { ArticlePageSummary } from '../domain/articlePagination';

export type UtilityRailTab = 'pages' | 'templates';

export interface ArticleUtilityRailProps {
  articleTitle: string;
  pages: ArticlePageSummary[];
  activePage: number;
  isPreview: boolean;
  onSelectPage: (page: ArticlePageSummary) => void;
  onInsertPageBreak: () => void;
  onApplyTemplate: (template: ArticleTemplate) => void;
}

export const ArticleUtilityRail: React.FC<ArticleUtilityRailProps> = ({
  articleTitle,
  pages,
  activePage,
  isPreview,
  onSelectPage,
  onInsertPageBreak,
  onApplyTemplate,
}) => {
  const [activeTab, setActiveTab] = useState<UtilityRailTab>('pages');
  const [drawerOpen, setDrawerOpen] = useState(true);

  const templates = useMemo(
    () => ARTICLE_TEMPLATES.filter((t) => t.id !== 'blank'),
    [],
  );

  if (!drawerOpen) {
    return (
      <button
        type="button"
        data-no-print="true"
        onClick={() => setDrawerOpen(true)}
        title="展开页面与模板"
        aria-label="展开页面与模板"
        className="w-8 shrink-0 border-l border-border bg-card hover:bg-muted/60 flex flex-col items-center justify-center gap-2 text-[11px] font-medium text-muted-foreground hover:text-primary transition-colors cursor-pointer select-none"
      >
        <PanelRightOpen size={14} />
        <span style={{ writingMode: 'vertical-rl', letterSpacing: '0.2em' }}>
          页面与模板
        </span>
      </button>
    );
  }

  return (
    <aside
      data-no-print="true"
      aria-label="谱文功能坞"
      className="w-[244px] shrink-0 border-l border-border bg-background flex flex-col min-h-0 select-none"
    >
      {/* Zongyuan-style crisp 2-Tab Header (Unified with BookRightPanel) */}
      <div className="flex items-center border-b border-border shrink-0">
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
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          title="收起面板"
          aria-label="收起面板"
          className="w-7 h-7 mr-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <ChevronRight size={14} />
        </button>
      </div>

      {/* Tab 1: Pages */}
      {activeTab === 'pages' && (
        <div className="flex-1 min-h-0 flex flex-col">
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            {pages.map((page) => {
              const isActive = page.pageNumber === activePage;
              return (
                <button
                  key={page.pageNumber}
                  type="button"
                  onClick={() => onSelectPage(page)}
                  className={`w-full text-left group cursor-pointer rounded-lg p-2 transition-all border ${
                    isActive
                      ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/20'
                      : 'border-border/80 bg-[var(--surface-subtle)]/50 hover:border-[var(--border-strong)] hover:bg-muted/50'
                  }`}
                >
                  <div className="flex items-center justify-between mb-1.5 px-0.5">
                    <span
                      className={`text-[11px] font-semibold tabular-nums ${
                        isActive ? 'text-primary' : 'text-foreground/80'
                      }`}
                    >
                      第 {page.pageNumber} 页
                    </span>
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {page.startsWithExplicitBreak
                        ? '手动分页'
                        : `${page.charCount} 字`}
                    </span>
                  </div>

                  {/* Mini A4 Page Thumbnail */}
                  <div className="w-full aspect-[210/270] rounded-[3px] bg-card border border-border/80 shadow-[0_1px_3px_rgba(0,0,0,0.06)] p-2.5 overflow-hidden flex flex-col">
                    {page.pageNumber === 1 && (
                      <div className="text-[9px] font-bold text-foreground/85 text-center truncate pb-1 mb-1 border-b border-border/50">
                        {articleTitle || '无标题谱文'}
                      </div>
                    )}
                    {page.previewLines.length > 0 ? (
                      <div className="space-y-1 text-[8px] leading-[1.45] text-muted-foreground/90 overflow-hidden">
                        {page.previewLines.map((line, i) => (
                          <p key={i} className="truncate">
                            {line}
                          </p>
                        ))}
                      </div>
                    ) : (
                      <div className="flex-1 flex items-center justify-center text-[9px] text-muted-foreground/45">
                        空白页
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {!isPreview && (
            <div className="p-2.5 border-t border-border shrink-0">
              <button
                type="button"
                onClick={onInsertPageBreak}
                className="w-full h-8 rounded-md border border-dashed border-primary/50 text-primary hover:bg-primary/[0.05] text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <FilePlus2 size={13} />
                <span>插入分页符</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Tab 2: Templates */}
      {activeTab === 'templates' && (
        <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2.5">
          <p className="text-[11px] text-muted-foreground leading-relaxed px-0.5 pb-1">
            点击一键套用传统谱文范文框架，自动填入当前正文。
          </p>
          {templates.map((tpl) => (
            <button
              key={tpl.id}
              type="button"
              disabled={isPreview}
              onClick={() => onApplyTemplate(tpl)}
              className="w-full text-left rounded-lg border border-border bg-card hover:border-primary/60 hover:bg-primary/[0.03] disabled:opacity-50 disabled:cursor-not-allowed p-2.5 transition-all cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] font-semibold text-foreground group-hover:text-primary transition-colors truncate">
                  {tpl.name}
                </span>
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground shrink-0">
                  套用
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2 leading-relaxed">
                {tpl.description}
              </p>
            </button>
          ))}
        </div>
      )}
    </aside>
  );
};

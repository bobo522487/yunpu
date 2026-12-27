import React from 'react';
import {
  BookMarked,
  BookOpen,
  FilePlus,
  GitFork,
  LayoutGrid,
  ListOrdered,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  ALL_FIXED_BOOK_PAGE_KEYS,
  FIXED_BOOK_PAGE_META,
} from '../domain/bookCatalog';
import type { FixedBookPageKey } from '../types';

export interface BookCanvasEmptyStageProps {
  bookName: string;
  enabledFixedPages: readonly FixedBookPageKey[];
  canWrite: boolean;
  familyAssetCounts: {
    articleCount: number;
    chartCount: number;
    totalCount: number;
  };
  /** 若非空容器而是某个已启用页面尚无排版内容（如无世系时的检索表），展示页内空提示 */
  pageEmptyHint?: {
    title: string;
    description: string;
  } | null;
  onAddFixedPage: (pageKey: FixedBookPageKey) => void;
  onAddArticle: () => void;
  onAddLineage: () => void;
  onAddCanvasPage?: () => void;
  onAutoAssemble?: () => void;
}

const FIXED_ICONS: Record<FixedBookPageKey, React.ReactNode> = {
  cover: <BookOpen size={14} aria-hidden="true" />,
  title_page: <BookMarked size={14} aria-hidden="true" />,
  toc: <ListOrdered size={14} aria-hidden="true" />,
  index: <Search size={14} aria-hidden="true" />,
  back_cover: <BookOpen size={14} aria-hidden="true" />,
};

/**
 * 空谱书容器 / 无内容页面的中央编辑画布引导舞台（ADR-0204）。
 */
export const BookCanvasEmptyStage: React.FC<BookCanvasEmptyStageProps> = ({
  bookName,
  enabledFixedPages,
  canWrite,
  familyAssetCounts,
  pageEmptyHint,
  onAddFixedPage,
  onAddArticle,
  onAddLineage,
  onAddCanvasPage,
  onAutoAssemble,
}) => {
  const enabledSet = new Set(enabledFixedPages);

  if (pageEmptyHint) {
    return (
      <div
        data-testid="book-canvas-page-empty-hint"
        className="flex-1 flex items-center justify-center p-6 bg-[var(--surface-canvas,var(--muted))]/40"
      >
        <div className="w-full max-w-md rounded-xl border border-dashed border-border bg-background/95 p-6 text-center shadow-xs space-y-3">
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <BookOpen size={18} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-[15px] font-semibold text-foreground">
              {pageEmptyHint.title}
            </h3>
            <p className="text-[13px] text-muted-foreground leading-relaxed">
              {pageEmptyHint.description}
            </p>
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onAddArticle}
                className="gap-1.5 text-[12px]"
              >
                <FilePlus size={13} />
                <span>选择谱文页</span>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onAddLineage}
                className="gap-1.5 text-[12px]"
              >
                <GitFork size={13} />
                <span>选择世系页</span>
              </Button>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="book-canvas-empty-stage"
      className="flex-1 flex items-center justify-center p-6 overflow-y-auto bg-[var(--surface-canvas,var(--muted))]/40"
    >
      <div className="w-full max-w-xl rounded-2xl border border-border/80 bg-background p-7 shadow-sm space-y-6">
        <div className="space-y-1.5 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <BookOpen size={20} aria-hidden="true" />
          </div>
          <h2 className="text-[17px] font-semibold text-foreground">
            「{bookName}」还是空白谱书容器
          </h2>
          <p className="text-[13px] text-muted-foreground leading-relaxed">
            像低代码搭建页面一样，先加入封面、扉页等固定页，再选择要收录的谱文与世系，右侧可随时调整页面与组件属性。
          </p>
        </div>

        {canWrite ? (
          <>
            {/* 固定页快捷区 */}
            <div className="space-y-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                1. 添加固定页（系统页）
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {ALL_FIXED_BOOK_PAGE_KEYS.map((key) => {
                  const meta = FIXED_BOOK_PAGE_META[key];
                  const added = enabledSet.has(key);
                  return (
                    <button
                      key={key}
                      type="button"
                      disabled={added}
                      data-testid={`book-empty-add-fixed-${key}`}
                      onClick={() => onAddFixedPage(key)}
                      className={`yp-touch-target flex flex-col items-center justify-center gap-1.5 rounded-lg border px-2.5 py-3 text-center transition-colors ${
                        added
                          ? 'border-border/50 bg-muted/40 text-muted-foreground cursor-not-allowed'
                          : key === 'cover'
                            ? 'border-primary/45 bg-primary/[0.06] text-primary hover:bg-primary/12 cursor-pointer font-medium'
                            : 'border-border/80 bg-background text-foreground hover:border-primary/45 hover:bg-primary/[0.04] cursor-pointer'
                      }`}
                    >
                      <span className="flex items-center gap-1 text-[12.5px]">
                        {FIXED_ICONS[key]}
                        <span>{meta.label}</span>
                      </span>
                      <span className="text-[11px] text-muted-foreground">
                        {added ? '已添加' : '+ 添加'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 内容页快捷区 */}
            <div className="space-y-2">
              <div className="text-[11.5px] font-semibold uppercase tracking-wide text-muted-foreground">
                2. 加入内容页面
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  data-testid="book-empty-add-article-btn"
                  onClick={onAddArticle}
                  className="yp-touch-target flex items-center gap-2.5 rounded-lg border border-border/80 bg-background px-3.5 py-3 text-left hover:border-primary/45 hover:bg-primary/[0.04] transition-colors cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <FilePlus size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-foreground">
                      选择谱文页
                    </span>
                    <span className="block text-[11.5px] text-muted-foreground">
                      {familyAssetCounts.articleCount > 0
                        ? `谱文库已有 ${familyAssetCounts.articleCount} 篇`
                        : '从谱文库勾选加入'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  data-testid="book-empty-add-lineage-btn"
                  onClick={onAddLineage}
                  className="yp-touch-target flex items-center gap-2.5 rounded-lg border border-border/80 bg-background px-3.5 py-3 text-left hover:border-primary/45 hover:bg-primary/[0.04] transition-colors cursor-pointer"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <GitFork size={15} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13px] font-medium text-foreground">
                      选择世系页
                    </span>
                    <span className="block text-[11.5px] text-muted-foreground">
                      {familyAssetCounts.chartCount > 0
                        ? `已有 ${familyAssetCounts.chartCount} 个世系`
                        : '从世系库勾选加入'}
                    </span>
                  </span>
                </button>

                {onAddCanvasPage && (
                  <button
                    type="button"
                    data-testid="book-empty-add-canvas-page-btn"
                    onClick={onAddCanvasPage}
                    className="yp-touch-target flex items-center gap-2.5 rounded-lg border border-border/80 bg-background px-3.5 py-3 text-left hover:border-primary/45 hover:bg-primary/[0.04] transition-colors cursor-pointer"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                      <LayoutGrid size={15} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[13px] font-medium text-foreground">
                        新建组件页
                      </span>
                      <span className="block text-[11.5px] text-muted-foreground">
                        自由拼装图文与数据块
                      </span>
                    </span>
                  </button>
                )}
              </div>
            </div>

            {onAutoAssemble && familyAssetCounts.totalCount > 0 && (
              <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-3 flex-wrap">
                <span className="text-[12px] text-muted-foreground">
                  想省事？可一次性装入全套固定页及当前家族全部 {familyAssetCounts.articleCount} 篇谱文、{familyAssetCounts.chartCount} 个世系。
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="book-empty-stage-auto-assemble-btn"
                  onClick={onAutoAssemble}
                  className="gap-1.5 text-[12px] shrink-0"
                >
                  <Sparkles size={13} />
                  <span>一键自动成书</span>
                </Button>
              </div>
            )}
          </>
        ) : (
          <p className="text-center text-[13px] text-muted-foreground">
            当前谱书尚未添加任何页面。
          </p>
        )}
      </div>
    </div>
  );
};

export const BookAddPageFloatingHint: React.FC<{
  onClick: () => void;
}> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-[12px] text-foreground hover:bg-muted"
  >
    <Plus size={12} />
    <span>添加页面</span>
  </button>
);

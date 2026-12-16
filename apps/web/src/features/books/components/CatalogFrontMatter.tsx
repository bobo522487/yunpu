import React from 'react';
import { BookMarked, Pencil } from 'lucide-react';
import type { BookRecord } from '../types';

export interface CatalogFrontMatterProps {
  book: BookRecord;
  onEditBookMeta?: () => void;
  onToggleTitlePage?: (enabled: boolean) => void;
}

export const CatalogFrontMatter: React.FC<CatalogFrontMatterProps> = ({
  book,
  onEditBookMeta,
  onToggleTitlePage,
}) => {
  const pub = book.layoutConfig.publishingMeta;
  const showCoverPage = pub?.showCoverPage !== false;
  const showTitlePage = pub?.showTitlePage !== false;

  const coverSummary = [
    book.bookName,
    pub?.junwang || '',
    book.hallName || '',
    book.volumeNo || '',
  ]
    .filter(Boolean)
    .join(' · ');

  const titlePageParts = [
    pub?.ancestorLine ? `支系题：${pub.ancestorLine}` : '',
    pub?.publisher ? `编纂：${pub.publisher}` : '',
    book.editor ? `主编：${book.editor}` : '',
    pub?.editorialBoard ? '已填编委会' : '',
    pub?.archiveCode ? `存档：${pub.archiveCode}` : '',
  ].filter(Boolean);

  return (
    <section className="rounded-xl border border-border/80 bg-card">
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border/60">
        <div className="flex items-baseline gap-2 min-w-0 flex-wrap">
          <h2 className="text-[14px] font-semibold tracking-tight text-foreground inline-flex items-center gap-1.5">
            <BookMarked size={14} className="text-primary shrink-0" />
            <span>封面与扉页</span>
          </h2>
          <span className="text-[12px] text-muted-foreground truncate">
            （不入总目录 · 单列前页与封底）
          </span>
        </div>
        {onEditBookMeta && (
          <button
            type="button"
            onClick={onEditBookMeta}
            className="yp-touch-target inline-flex items-center gap-1 px-2.5 h-6 rounded-md border border-border/80 bg-background text-[12px] font-medium text-muted-foreground hover:text-primary hover:border-primary/45 transition-colors cursor-pointer shrink-0"
          >
            <Pencil size={11} />
            <span>编辑信息</span>
          </button>
        )}
      </div>

      <div className="p-3.5 space-y-2">
        {/* 封面与封底行 */}
        <div
          className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-3 transition-colors ${
            showCoverPage
              ? 'border-border/75 bg-[var(--surface-subtle)]/65'
              : 'border-dashed border-border/70 bg-background/40 opacity-70'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[13px] font-medium text-foreground shrink-0">
                封面与封底
              </span>
              <span className="text-[12px] text-muted-foreground truncate">
                {coverSummary}
              </span>
            </div>
          </div>
          <span className="px-1.5 py-0.5 rounded bg-muted/80 text-[12px] font-mono text-muted-foreground tabular-nums shrink-0">
            {showCoverPage ? 'P.01 / 封底' : '已隐藏'}
          </span>
        </div>

        {/* 扉页与版权信息行 */}
        <div
          className={`rounded-lg border px-3 py-2 flex items-center justify-between gap-3 transition-colors ${
            showTitlePage
              ? 'border-border/75 bg-[var(--surface-subtle)]/65'
              : 'border-dashed border-border/70 bg-background/40 opacity-70'
          }`}
        >
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 min-w-0 flex-wrap">
              <span className="text-[13px] font-medium text-foreground shrink-0">
                扉页与版权页
              </span>
              <span className="text-[12px] text-muted-foreground truncate">
                {titlePageParts.length > 0
                  ? titlePageParts.join(' · ')
                  : '点击右上角「编辑信息」前往第一步补充郡望、编委会与版权信息'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {showTitlePage && (
              <span className="px-1.5 py-0.5 rounded bg-muted/80 text-[12px] font-mono text-muted-foreground tabular-nums shrink-0">
                {showCoverPage ? 'P.02–03' : 'P.01–02'}
              </span>
            )}
            {onToggleTitlePage && (
              <button
                type="button"
                onClick={() => onToggleTitlePage(!showTitlePage)}
                aria-pressed={showTitlePage}
                className={`yp-touch-target px-2 h-6 rounded text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  showTitlePage
                    ? 'bg-primary/10 text-primary hover:bg-primary/15'
                    : 'bg-muted text-muted-foreground hover:text-foreground'
                }`}
              >
                {showTitlePage ? '已启用' : '已隐藏'}
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};

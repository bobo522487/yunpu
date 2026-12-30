import { resolveProjectCapabilities } from '@yunpu/shared';
import { Info, Settings } from 'lucide-react';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import type { ProjectRecord } from '../api';
import { formatFamilyProgressStats } from '../domain/familyProgress';
import { buildFamilyCoverPreview } from './familyCoverPreview';

export type FamilyCardSubPath =
  | '/lineage'
  | '/articles'
  | '/books'
  | '/info'
  | '/settings';

const ROLE_LABELS: Record<string, string> = {
  owner: '所有者',
  admin: '管理者',
  editor: '编辑者',
  viewer: '查看者',
};

export interface FamilyCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
}

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

export const FamilyCard: React.FC<FamilyCardProps> = ({
  project,
  isCurrent,
  onNavigate,
}) => {
  const personCount = project.personCount ?? 0;
  const lineageCount = project.lineageCount ?? 0;
  const articleCount = project.articleCount ?? 0;
  const bookCount = project.bookCount ?? 0;
  const canAccessSettings = resolveProjectCapabilities(
    project.myRole,
  ).canAccessSettings;

  const progressSummary = useMemo(
    () =>
      formatFamilyProgressStats({
        personCount,
        lineageCount,
        articleCount,
        bookCount,
      }),
    [personCount, lineageCount, articleCount, bookCount],
  );

  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.46);

  useLayoutEffect(() => {
    const el = coverBoxRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) {
        const next = Math.round((width / COVER_BASE_WIDTH) * 10000) / 10000;
        setScale((prev) => (prev === next ? prev : next));
      }
    };
    update();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const { book, coverPage } = useMemo(
    () => buildFamilyCoverPreview(project),
    [project],
  );

  return (
    <article
      data-family-id={project.id}
      data-family-name={project.name}
      data-person-count={personCount}
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className={`family-card group relative flex flex-col overflow-hidden rounded-[6px] bg-card shadow-[0_6px_18px_-4px_rgba(0,0,0,0.22),0_2px_6px_-1px_rgba(0,0,0,0.12)] transition-shadow duration-200 hover:shadow-[0_12px_24px_-6px_rgba(0,0,0,0.3),0_4px_10px_-2px_rgba(0,0,0,0.16)] motion-reduce:transition-none ${
        isCurrent ? 'ring-2 ring-primary/60' : 'ring-1 ring-border/70'
      }`}
    >
      {/* 100% 纯净谱书封面（零位移不抖动，不含卷号），点击直达家族世系（ADR-0221） */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」`}
        aria-label={`进入「${project.name}」`}
        className="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div
          ref={coverBoxRef}
          className="relative w-full overflow-hidden"
          style={{ aspectRatio: `${COVER_BASE_WIDTH} / ${COVER_BASE_HEIGHT}` }}
        >
          <div
            className="pointer-events-none absolute top-0 left-0 flex will-change-transform"
            style={{
              width: `${COVER_BASE_WIDTH}px`,
              height: `${COVER_BASE_HEIGHT}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <FrontMatterPage
              page={coverPage}
              book={book}
              resolvedHall={project.hallName?.trim() || ''}
            />
          </div>
        </div>

        {/* 轻量底部进度条（不遮挡封面，一目了然看到当前人数与谱书数） */}
        <div
          data-testid="family-card-progress-footer"
          className="flex items-center justify-between gap-2 border-t border-border/70 bg-card px-3 py-2"
        >
          <span className="truncate text-xs text-muted-foreground">
            {progressSummary}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {project.myRole && ROLE_LABELS[project.myRole] && (
              <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                {ROLE_LABELS[project.myRole]}
              </span>
            )}
            {isCurrent && (
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
                当前
              </span>
            )}
          </div>
        </div>
      </button>

      {/* 右上角浮动「家族信息 / 家族设置」双图标按钮（按角色权限显隐，ADR-0156 / ADR-0170） */}
      {canAccessSettings && (
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5 transition-opacity duration-150 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 motion-reduce:transition-none">
          <button
            type="button"
            data-testid="family-card-info-btn"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(project, '/info');
            }}
            title="家族信息"
            aria-label={`修改「${project.name}」家族信息`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/80 bg-white/85 text-neutral-800 shadow-[0_2px_8px_rgba(0,0,0,0.18)] ring-1 ring-black/[0.06] backdrop-blur-md transition-[transform,background-color,border-color] duration-150 hover:scale-105 hover:border-white hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/80 motion-reduce:transition-none"
          >
            <Info className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="family-card-settings-btn"
            onClick={(e) => {
              e.stopPropagation();
              onNavigate(project, '/settings');
            }}
            title="家族设置"
            aria-label={`进入「${project.name}」家族设置`}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-white/80 bg-white/85 text-neutral-800 shadow-[0_2px_8px_rgba(0,0,0,0.18)] ring-1 ring-black/[0.06] backdrop-blur-md transition-[transform,background-color,border-color] duration-150 hover:scale-105 hover:border-white hover:bg-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/80 motion-reduce:transition-none"
          >
            <Settings className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </article>
  );
};

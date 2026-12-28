import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Info, Settings, UserPlus } from 'lucide-react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import { buildFrontMatterPages } from '@/features/books/domain/bookFrontMatter';
import type { BookLayoutConfig, BookRecord } from '@/features/books/types';
import { cn } from '@/lib/utils';
import type { ProjectRecord } from '../api';
import { buildFamilyCoverPreview, pickLatestBook } from './familyCoverPreview';

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

export interface FamilyBookShowcaseProps {
  project: ProjectRecord;
  books: readonly BookRecord[];
  activeFamilyLayoutConfig?: BookLayoutConfig | null;
  canWrite: boolean;
  canAccessSettings: boolean;
  canManageMembers: boolean;
  creatingInvite: boolean;
  onOpenBook: (bookId?: string) => void;
  onOpenInfo: () => void;
  onQuickInvite: () => void;
}

/**
 * 首页左侧平面谱书封面（ADR-0212）：
 * - 还原纯净平面封面模式，仅展示当前家族最新一本谱书（0 本时回退至家族默认封面）；
 * - 静止态封面 100% 干净无遮挡，仅在悬停或键盘聚焦时于底部浮现磨砂快捷图标胶囊（家族信息 / 邀请族人 / 家族设置）。
 */
export const FamilyBookShowcase: React.FC<FamilyBookShowcaseProps> = ({
  project,
  books,
  activeFamilyLayoutConfig,
  canWrite,
  canAccessSettings,
  canManageMembers,
  creatingInvite,
  onOpenBook,
  onOpenInfo,
  onQuickInvite,
}) => {
  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(212 / COVER_BASE_WIDTH);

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

  const latestBook = useMemo(() => pickLatestBook(books), [books]);
  const resolvedHall = project.hallName?.trim() || '';

  const previewModel = useMemo(() => {
    if (latestBook) {
      const built = buildFrontMatterPages(latestBook, { resolvedHall });
      return {
        book: latestBook,
        coverPage: built.coverSpread[0],
      };
    }
    const mergedProject = activeFamilyLayoutConfig
      ? { ...project, defaultLayoutConfig: activeFamilyLayoutConfig }
      : project;
    const built = buildFamilyCoverPreview(mergedProject);
    return {
      book: built.book,
      coverPage: built.coverPage,
    };
  }, [latestBook, resolvedHall, project, activeFamilyLayoutConfig]);

  const coverAriaLabel = latestBook
    ? `打开谱书「${latestBook.bookName}」`
    : canWrite
      ? `为「${project.name}」创建第一本谱书`
      : `查看「${project.name}」谱书`;

  return (
    <div
      data-testid="family-book-showcase"
      className="group/cover relative mx-auto w-[212px] shrink-0"
    >
      <button
        type="button"
        data-testid="family-home-book-cover"
        aria-label={coverAriaLabel}
        onClick={() => onOpenBook(latestBook?.id)}
        className="block w-full cursor-pointer rounded-[6px] text-left transition-[transform,box-shadow] duration-200 ease-out hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      >
        <div
          ref={coverBoxRef}
          className="relative h-[298px] w-[212px] overflow-hidden rounded-[6px] border border-border/80 bg-card shadow-sm transition-shadow duration-200 group-hover/cover:shadow-md"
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
              page={previewModel.coverPage}
              book={previewModel.book}
              resolvedHall={resolvedHall}
            />
          </div>
        </div>
      </button>

      {(canAccessSettings || canManageMembers) && (
        <div
          data-testid="family-home-action-dock"
          role="toolbar"
          aria-label="家族快捷操作"
          className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center opacity-0 translate-y-1 transition-[opacity,transform] duration-150 ease-out group-hover/cover:pointer-events-auto group-hover/cover:translate-y-0 group-hover/cover:opacity-100 group-focus-within/cover:pointer-events-auto group-focus-within/cover:translate-y-0 group-focus-within/cover:opacity-100 motion-reduce:transition-none"
        >
          <div className="inline-flex items-center gap-0.5 rounded-full border border-border/75 bg-background/88 px-1.5 py-1 shadow-md backdrop-blur-md">
            {canAccessSettings && (
              <button
                type="button"
                data-testid="family-home-info-btn"
                aria-label="家族信息"
                title="家族信息"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenInfo();
                }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
            {canManageMembers && (
              <button
                type="button"
                disabled={creatingInvite}
                data-testid="family-home-invite-btn"
                aria-label="邀请族人"
                title={creatingInvite ? '生成邀请链接中…' : '邀请族人'}
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickInvite();
                }}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <UserPlus
                  className={cn('h-3.5 w-3.5', creatingInvite && 'animate-pulse')}
                  aria-hidden="true"
                />
              </button>
            )}
            {canAccessSettings && (
              <Link
                to="/projects/$projectId/settings"
                params={{ projectId: project.id }}
                search={{ section: 'settings' }}
                data-testid="family-home-settings-btn"
                aria-label="家族设置"
                title="家族设置"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Settings className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default FamilyBookShowcase;

import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, Info, Settings, UserPlus } from 'lucide-react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import { buildFrontMatterPages } from '@/features/books/domain/bookFrontMatter';
import type { BookLayoutConfig, BookRecord } from '@/features/books/types';
import { cn } from '@/lib/utils';
import type { ProjectRecord } from '../api';
import { buildFamilyCoverPreview } from './familyCoverPreview';

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;
const MAX_DOTS = 6;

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
 * 首页左侧「案头古籍展台」（ADR-0212）：
 * - 有真实谱书时展示当前家族谱书封面，多本时提供极简左右切书与圆点指示器；
 * - 0 本谱书时以家族默认封面呈现实体预演态，点击直达建书；
 * - 书封 100% 无遮挡，通过书脊折痕光影与右侧分层纸页厚边营造实体古籍质感；
 * - 底部极简家族铭牌行承载家族名/堂号及「家族信息 / 邀请族人 / 家族设置」轻量图标按钮。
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
  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(224 / COVER_BASE_WIDTH);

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

  const activeIndex = useMemo(() => {
    if (books.length === 0) return -1;
    if (!selectedBookId) return 0;
    const idx = books.findIndex((b) => b.id === selectedBookId);
    return idx >= 0 ? idx : 0;
  }, [books, selectedBookId]);

  const activeRealBook = activeIndex >= 0 ? books[activeIndex] : null;
  const resolvedHall = project.hallName?.trim() || '';

  const previewModel = useMemo(() => {
    if (activeRealBook) {
      const built = buildFrontMatterPages(activeRealBook, { resolvedHall });
      return {
        book: activeRealBook,
        coverPage: built.coverSpread[0],
        isPreviewOnly: false,
      };
    }
    const mergedProject = activeFamilyLayoutConfig
      ? { ...project, defaultLayoutConfig: activeFamilyLayoutConfig }
      : project;
    const built = buildFamilyCoverPreview(mergedProject);
    return {
      book: built.book,
      coverPage: built.coverPage,
      isPreviewOnly: true,
    };
  }, [activeRealBook, resolvedHall, project, activeFamilyLayoutConfig]);

  const handlePrevBook = () => {
    if (books.length <= 1) return;
    const nextIdx = (activeIndex - 1 + books.length) % books.length;
    setSelectedBookId(books[nextIdx].id);
  };

  const handleNextBook = () => {
    if (books.length <= 1) return;
    const nextIdx = (activeIndex + 1) % books.length;
    setSelectedBookId(books[nextIdx].id);
  };

  const subIdentity = [project.hallName?.trim(), project.junwang?.trim()]
    .filter(Boolean)
    .join(' · ');

  const coverAriaLabel = activeRealBook
    ? `打开谱书「${activeRealBook.bookName}」`
    : canWrite
      ? `为「${project.name}」创建第一本谱书`
      : `查看「${project.name}」谱书`;

  return (
    <div
      data-testid="family-book-showcase"
      className="relative flex h-full flex-col justify-between rounded-2xl bg-muted/35 px-6 pt-7 pb-5 dark:bg-muted/20"
    >
      {/* 柔和暖墨环境光晕 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-6 h-56 rounded-full bg-primary/[0.06] blur-3xl"
      />

      {/* 中央实体谱书舞台 */}
      <div className="relative flex flex-1 flex-col items-center justify-center">
        <button
          type="button"
          data-testid="family-home-book-cover"
          aria-label={coverAriaLabel}
          onClick={() => onOpenBook(activeRealBook?.id)}
          className="group relative cursor-pointer rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-4 focus-visible:ring-offset-background"
        >
          {/* 实体书封主体（3D 纸页厚边 + 书脊折痕光影 + 暖墨投影） */}
          <div className="relative transition-[transform,box-shadow] duration-200 ease-out group-hover:-translate-y-1 motion-reduce:transition-none motion-reduce:group-hover:translate-y-0">
            {/* 右侧分层纸页厚边 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[5px] -right-[7px] w-[7px] rounded-r-[3px] border-y border-r border-stone-300/90 bg-gradient-to-r from-[#e6dfd1] via-[#f4efe4] to-[#dfd7c6] dark:border-stone-600/80 dark:from-stone-700 dark:via-stone-600 dark:to-stone-700"
              style={{
                backgroundImage:
                  'repeating-linear-gradient(to right, rgba(0,0,0,0.06) 0px, rgba(0,0,0,0.06) 1px, transparent 1px, transparent 2.5px)',
              }}
            />
            {/* 封底边缘细衬 */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-[8px] -right-[9px] w-[2px] rounded-r-[2px] bg-stone-400/50 dark:bg-stone-500/50"
            />

            {/* 封面画布容器 */}
            <div
              ref={coverBoxRef}
              className="relative h-[304px] w-[216px] overflow-hidden rounded-[6px] rounded-l-[3px] bg-card ring-1 ring-black/10 shadow-[0_22px_40px_-16px_rgba(15,23,42,0.34),0_8px_18px_-8px_rgba(15,23,42,0.2)] transition-shadow duration-200 group-hover:shadow-[0_28px_48px_-16px_rgba(15,23,42,0.42),0_10px_22px_-8px_rgba(15,23,42,0.24)] sm:h-[320px] sm:w-[228px] dark:ring-white/10"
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

              {/* 左侧书脊折痕与微光 */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/22 via-white/12 to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-[11px] w-px bg-black/10"
              />
            </div>
          </div>
        </button>

        {/* 书封下方：多本切书控件 或 单本/预演轻提示 */}
        <div className="mt-4 flex min-h-7 w-full items-center justify-center">
          {books.length > 1 ? (
            <div
              data-testid="family-book-switcher"
              className="inline-flex max-w-full items-center gap-2"
            >
              <button
                type="button"
                aria-label="上一本谱书"
                title="上一本谱书"
                onClick={handlePrevBook}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>

              <div className="flex min-w-0 flex-col items-center gap-1">
                <span className="max-w-[180px] truncate text-xs font-medium text-foreground/85">
                  {activeRealBook?.bookName}
                </span>
                {books.length <= MAX_DOTS ? (
                  <div
                    data-testid="family-book-dots"
                    className="flex items-center gap-1.5"
                    role="tablist"
                    aria-label="切换谱书"
                  >
                    {books.map((bookItem, idx) => {
                      const active = idx === activeIndex;
                      return (
                        <button
                          key={bookItem.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          aria-label={`查看谱书 ${bookItem.bookName}`}
                          onClick={() => setSelectedBookId(bookItem.id)}
                          className={cn(
                            'h-1.5 cursor-pointer rounded-full transition-[width,background-color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                            active
                              ? 'w-4 bg-primary'
                              : 'w-1.5 bg-muted-foreground/30 hover:bg-muted-foreground/55',
                          )}
                        />
                      );
                    })}
                  </div>
                ) : (
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {activeIndex + 1} / {books.length}
                  </span>
                )}
              </div>

              <button
                type="button"
                aria-label="下一本谱书"
                title="下一本谱书"
                onClick={handleNextBook}
                className="inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          ) : activeRealBook ? (
            <span className="max-w-[220px] truncate text-xs font-medium text-muted-foreground">
              {activeRealBook.bookName}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">
              {canWrite ? '待成书预演 · 点击封面开始建书' : '暂无已编撰谱书'}
            </span>
          )}
        </div>
      </div>

      {/* 底部极简家族铭牌行 + 快捷操作图标组（不遮挡书封） */}
      <div
        data-testid="family-home-nameplate"
        className="relative mt-4 flex items-center justify-between gap-3 border-t border-border/60 pt-3.5"
      >
        <div className="min-w-0">
          <h1 className="truncate text-[15px] font-semibold tracking-tight text-foreground">
            {project.name}
          </h1>
          {subIdentity && (
            <p className="truncate text-xs text-muted-foreground">
              {subIdentity}
            </p>
          )}
        </div>

        {(canAccessSettings || canManageMembers) && (
          <div
            data-testid="family-home-action-dock"
            role="toolbar"
            aria-label="家族快捷操作"
            className="flex shrink-0 items-center gap-0.5"
          >
            {canAccessSettings && (
              <button
                type="button"
                data-testid="family-home-info-btn"
                aria-label="家族信息"
                title="家族信息"
                onClick={onOpenInfo}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Info className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            {canManageMembers && (
              <button
                type="button"
                disabled={creatingInvite}
                data-testid="family-home-invite-btn"
                aria-label="邀请族人"
                title={creatingInvite ? '生成邀请链接中…' : '邀请族人'}
                onClick={onQuickInvite}
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <UserPlus
                  className={cn('h-4 w-4', creatingInvite && 'animate-pulse')}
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
                className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Settings className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default FamilyBookShowcase;

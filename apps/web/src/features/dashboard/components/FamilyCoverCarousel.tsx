import React, { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import type { BookLayoutConfig } from '@/features/books/types';
import { cn } from '@/lib/utils';
import type { ProjectRecord } from '../api';
import { buildFamilyCoverPreview } from './familyCoverPreview';

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;
const CARD_WIDTH = 212;
const CARD_HEIGHT = Math.round((CARD_WIDTH * COVER_BASE_HEIGHT) / COVER_BASE_WIDTH);
const SLIDE_GAP = 24;
const SLIDE_STEP = CARD_WIDTH + SLIDE_GAP;

export interface FamilyCoverCarouselProps {
  projects: readonly ProjectRecord[];
  currentProjectId: string;
  activeFamilyLayoutConfig?: BookLayoutConfig | null;
  /** 仅渲染在当前居中书封底部的浮动图标操作组（桌面端悬停/聚焦显现，触控端常显） */
  activeCoverActions?: React.ReactNode;
  onSelectProject: (project: ProjectRecord) => void;
  onOpenActiveCover: () => void;
  onCreateFamily: () => void;
}

interface CoverSlideArtworkProps {
  project: ProjectRecord;
  activeFamilyLayoutConfig?: BookLayoutConfig | null;
  isCurrent: boolean;
}

const CoverSlideArtwork: React.FC<CoverSlideArtworkProps> = ({
  project,
  activeFamilyLayoutConfig,
  isCurrent,
}) => {
  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(CARD_WIDTH / COVER_BASE_WIDTH);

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

  const mergedProject = useMemo(() => {
    if (!isCurrent || !activeFamilyLayoutConfig) return project;
    return {
      ...project,
      defaultLayoutConfig: activeFamilyLayoutConfig,
    };
  }, [project, isCurrent, activeFamilyLayoutConfig]);

  const { book, coverPage } = useMemo(
    () => buildFamilyCoverPreview(mergedProject),
    [mergedProject],
  );

  return (
    <div
      ref={coverBoxRef}
      className="relative h-full w-full overflow-hidden rounded-[6px]"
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
          resolvedHall={mergedProject.hallName?.trim() || ''}
        />
      </div>
    </div>
  );
};

/**
 * 首页家族书封画廊轮播（对齐小程序 pages/family/index + 手机 OS 主题切换范式）：
 * - 序列为 [+ 新建家族, 家族1, 家族2, ...]，打开默认居中聚焦当前家族；
 * - 居中当前书封 100% 展示并配极淡环境柔光，底部支持浮层图标操作组（桌面悬停/聚焦显现，触控常显）；
 * - 左右侧书封 86% 缩放露头，点击即切换；底部提供「+ 新建」轻点与胶囊/圆点指示条。
 */
export const FamilyCoverCarousel: React.FC<FamilyCoverCarouselProps> = ({
  projects,
  currentProjectId,
  activeFamilyLayoutConfig,
  activeCoverActions,
  onSelectProject,
  onOpenActiveCover,
  onCreateFamily,
}) => {
  const touchStartXRef = useRef<number | null>(null);

  const sortedProjects = useMemo(() => {
    return [...projects].sort((a, b) => {
      const cmp = b.createdAt.localeCompare(a.createdAt);
      return cmp !== 0 ? cmp : a.id.localeCompare(b.id);
    });
  }, [projects]);

  const activeProjectIndex = useMemo(() => {
    const idx = sortedProjects.findIndex((p) => p.id === currentProjectId);
    return idx >= 0 ? idx : 0;
  }, [sortedProjects, currentProjectId]);

  // Slide index 0 is the "+ 新建家族" slot; real families start at index 1.
  const activeSlideIndex = sortedProjects.length > 0 ? activeProjectIndex + 1 : 0;
  const canGoPrevFamily = activeProjectIndex > 0;
  const canGoNextFamily = activeProjectIndex < sortedProjects.length - 1;

  const handleStep = useCallback(
    (delta: -1 | 1) => {
      const nextIdx = activeProjectIndex + delta;
      const target = sortedProjects[nextIdx];
      if (target) {
        onSelectProject(target);
      }
    },
    [activeProjectIndex, sortedProjects, onSelectProject],
  );

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      if (canGoPrevFamily) {
        e.preventDefault();
        handleStep(-1);
      }
    } else if (e.key === 'ArrowRight') {
      if (canGoNextFamily) {
        e.preventDefault();
        handleStep(1);
      }
    }
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const diff = endX - startX;
    if (diff > 44 && canGoPrevFamily) {
      handleStep(-1);
    } else if (diff < -44 && canGoNextFamily) {
      handleStep(1);
    }
  };

  return (
    <div
      data-testid="family-cover-carousel"
      role="region"
      aria-roledescription="carousel"
      aria-label="家族书封切换画廊"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className="relative w-full select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:rounded-2xl"
    >
      {/* 横向画廊舞台 */}
      <div className="relative w-full overflow-hidden py-5">
        {/* 左切换按钮（仅多家族时启用） */}
        {sortedProjects.length > 1 && (
          <button
            type="button"
            disabled={!canGoPrevFamily}
            onClick={() => handleStep(-1)}
            aria-label="切换到上一个家族"
            data-testid="family-carousel-prev-btn"
            className={cn(
              'hidden sm:flex absolute left-2 md:left-6 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-card/90 backdrop-blur-xs shadow-sm transition-[opacity,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              canGoPrevFamily
                ? 'cursor-pointer text-foreground/80 hover:bg-card hover:text-foreground hover:scale-105'
                : 'cursor-not-allowed opacity-30 text-muted-foreground',
            )}
          >
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {/* 右切换按钮（仅多家族时启用） */}
        {sortedProjects.length > 1 && (
          <button
            type="button"
            disabled={!canGoNextFamily}
            onClick={() => handleStep(1)}
            aria-label="切换到下一个家族"
            data-testid="family-carousel-next-btn"
            className={cn(
              'hidden sm:flex absolute right-2 md:right-6 top-1/2 -translate-y-1/2 z-20 h-10 w-10 items-center justify-center rounded-full border border-border/80 bg-card/90 backdrop-blur-xs shadow-sm transition-[opacity,background-color,transform] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              canGoNextFamily
                ? 'cursor-pointer text-foreground/80 hover:bg-card hover:text-foreground hover:scale-105'
                : 'cursor-not-allowed opacity-30 text-muted-foreground',
            )}
          >
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        )}

        {/* 居中基准锚点（与单张书封等宽，轨道通过 translateX 精确对齐中心） */}
        <div
          className="relative mx-auto overflow-visible"
          style={{ width: `${CARD_WIDTH}px`, height: `${CARD_HEIGHT}px` }}
        >
          {/* 手机 OS 主题页风格：当前书封背后的柔和环境光晕 */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-6 rounded-3xl bg-primary/[0.08] blur-2xl transition-opacity duration-300 motion-reduce:transition-none"
          />

          <div
            className="relative z-10 flex items-center transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
            style={{
              gap: `${SLIDE_GAP}px`,
              transform: `translateX(${-activeSlideIndex * SLIDE_STEP}px)`,
            }}
          >
            {/* 最左侧槽位：+ 新建家族（素面虚线书封，与真书封等比） */}
            <div
              className="shrink-0"
              style={{ width: `${CARD_WIDTH}px`, height: `${CARD_HEIGHT}px` }}
            >
              <button
                type="button"
                data-testid="family-carousel-create-card"
                aria-label="新建家族"
                onClick={onCreateFamily}
                className={cn(
                  'group relative flex h-full w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-[6px] border-2 border-dashed border-border/90 bg-card/70 text-muted-foreground transition-[transform,opacity,border-color,background-color,color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] hover:border-primary/60 hover:bg-primary/[0.04] hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background motion-reduce:transition-none',
                  activeSlideIndex === 0
                    ? 'scale-100 opacity-100'
                    : 'scale-[0.86] opacity-60 hover:opacity-90',
                )}
              >
                {/* 轻量书脊线呼应古籍装订比例 */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-3 w-px border-l border-dashed border-border/60"
                />
                <span className="flex h-11 w-11 items-center justify-center rounded-full border border-border/80 bg-background/90 text-muted-foreground shadow-xs transition-colors group-hover:border-primary/40 group-hover:bg-primary/10 group-hover:text-primary">
                  <Plus className="h-5 w-5" strokeWidth={2} aria-hidden="true" />
                </span>
                <span className="text-sm font-semibold tracking-wide">
                  新建家族
                </span>
                <span className="text-xs text-muted-foreground/80">
                  开启一本新族谱
                </span>
              </button>
            </div>

            {/* 真实家族书封卡片 */}
            {sortedProjects.map((item, idx) => {
              const isCurrent = item.id === currentProjectId;
              const slideIdx = idx + 1;
              const distance = Math.abs(slideIdx - activeSlideIndex);
              return (
                <div
                  key={item.id}
                  className="shrink-0"
                  style={{ width: `${CARD_WIDTH}px`, height: `${CARD_HEIGHT}px` }}
                >
                  <div
                    className={cn(
                      'group relative h-full w-full rounded-[6px] bg-card transition-[transform,opacity,box-shadow] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none',
                      isCurrent
                        ? 'scale-100 opacity-100 shadow-[0_22px_48px_-14px_rgba(0,0,0,0.28),0_8px_18px_-6px_rgba(0,0,0,0.14)] hover:scale-[1.015]'
                        : distance === 1
                          ? 'scale-[0.86] opacity-55 shadow-[0_10px_24px_-8px_rgba(0,0,0,0.18)] hover:opacity-80'
                          : 'scale-[0.82] opacity-30 shadow-sm hover:opacity-60',
                    )}
                  >
                    <button
                      type="button"
                      data-testid={`family-carousel-item-${item.id}`}
                      aria-current={isCurrent ? 'true' : undefined}
                      aria-label={
                        isCurrent
                          ? `当前家族：${item.name}，点击进入推荐下一步`
                          : `切换到「${item.name}」家族`
                      }
                      title={item.name}
                      onClick={() => {
                        if (isCurrent) {
                          onOpenActiveCover();
                        } else {
                          onSelectProject(item);
                        }
                      }}
                      className="block h-full w-full cursor-pointer rounded-[6px] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                    >
                      <CoverSlideArtwork
                        project={item}
                        activeFamilyLayoutConfig={activeFamilyLayoutConfig}
                        isCurrent={isCurrent}
                      />
                    </button>

                    {/* 当前书封底部浮动图标操作组：桌面悬停/聚焦显现，触控端常显，避开右上书签与左装订线 */}
                    {isCurrent && activeCoverActions && (
                      <div
                        data-testid="family-carousel-active-overlay"
                        className="pointer-events-none absolute inset-x-0 bottom-2.5 z-20 flex justify-center px-2 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none [@media(hover:hover)]:translate-y-1 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:translate-y-0 [@media(hover:hover)]:group-focus-within:opacity-100"
                      >
                        <div className="pointer-events-auto [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:group-hover:pointer-events-auto [@media(hover:hover)]:group-focus-within:pointer-events-auto">
                          {activeCoverActions}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* 底部极简指示条：左侧「+」轻点 + 家族圆点/当前主色胶囊 */}
      <div
        data-testid="family-carousel-dots"
        className="flex items-center justify-center gap-1.5 pt-0.5"
      >
        <button
          type="button"
          onClick={onCreateFamily}
          title="新建家族"
          aria-label="新建家族"
          data-testid="family-carousel-dot-create"
          className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <span className="flex h-4 w-4 items-center justify-center rounded-full border border-dashed border-current">
            <Plus className="h-2.5 w-2.5" strokeWidth={2.5} aria-hidden="true" />
          </span>
        </button>

        {sortedProjects.map((item) => {
          const isCurrent = item.id === currentProjectId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                if (!isCurrent) onSelectProject(item);
              }}
              aria-label={`切换到「${item.name}」`}
              aria-current={isCurrent ? 'true' : undefined}
              className="inline-flex h-6 cursor-pointer items-center justify-center px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:rounded-full"
            >
              <span
                className={cn(
                  'h-1.5 rounded-full transition-[width,background-color] duration-250 ease-out motion-reduce:transition-none',
                  isCurrent
                    ? 'w-6 bg-primary'
                    : 'w-1.5 bg-border hover:bg-muted-foreground/50',
                )}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
};

export default FamilyCoverCarousel;

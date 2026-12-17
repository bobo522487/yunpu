import { BookOpen, FileText, GitBranch } from 'lucide-react';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import type { ProjectRecord } from '../api';
import { buildFamilyCoverPreview } from './familyCoverPreview';

export type FamilyCardSubPath = '/lineage' | '/articles' | '/books' | '/settings';

export interface FamilyCardProps {
  project: ProjectRecord;
  isCurrent: boolean;
  onNavigate: (project: ProjectRecord, subPath: FamilyCardSubPath) => void;
}

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

const SHORTCUTS: ReadonlyArray<{
  label: string;
  subPath: FamilyCardSubPath;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { label: '谱系', subPath: '/lineage', icon: GitBranch },
  { label: '谱文', subPath: '/articles', icon: FileText },
  { label: '谱书', subPath: '/books', icon: BookOpen },
];

export const FamilyCard: React.FC<FamilyCardProps> = ({
  project,
  isCurrent,
  onNavigate,
}) => {
  const lineageCount = project.lineageCount ?? 0;
  const articleCount = project.articleCount ?? 0;
  const bookCount = project.bookCount ?? 0;

  const coverBoxRef = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState<number>(0.46);

  useEffect(() => {
    const el = coverBoxRef.current;
    if (!el) return;
    const update = () => {
      const width = el.clientWidth;
      if (width > 0) {
        setScale(width / COVER_BASE_WIDTH);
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
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className="family-card group relative overflow-hidden rounded-[3px] shadow-[0_6px_18px_-4px_rgba(0,0,0,0.22),0_2px_6px_-1px_rgba(0,0,0,0.12)] transition-[transform,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-1 hover:shadow-[0_14px_28px_-6px_rgba(0,0,0,0.32),0_4px_10px_-2px_rgba(0,0,0,0.16)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
    >
      {/* 100% 纯净谱书封面（等比缩放，不含卷号），点击直达谱系 */}
      <button
        type="button"
        onClick={() => onNavigate(project, '/lineage')}
        title={`进入「${project.name}」谱系`}
        aria-label={`进入「${project.name}」谱系`}
        className="relative block w-full cursor-pointer overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        <div
          ref={coverBoxRef}
          className="relative w-full overflow-hidden"
          style={{ aspectRatio: `${COVER_BASE_WIDTH} / ${COVER_BASE_HEIGHT}` }}
        >
          <div
            className="pointer-events-none absolute top-0 left-0 flex"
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
      </button>

      {/* 底部暗幕渐变：仅落在底部 34% 纯布面留白区，绝不遮挡上方题签 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[34%] bg-gradient-to-t from-black/72 via-black/28 to-transparent opacity-0 transition-opacity duration-150 ease-in group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-hover:duration-[220ms] [@media(hover:hover)]:group-hover:ease-out motion-reduce:transition-none"
      />

      {/* 悬停 / 键盘聚焦浮现的毛玻璃三入口胶囊（触屏移动端保持纯书封零遮挡） */}
      <div className="pointer-events-none absolute inset-x-2.5 bottom-2.5 z-10 translate-y-2 opacity-0 transition-[transform,opacity] duration-150 ease-in group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:pointer-events-auto [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-hover:duration-[220ms] [@media(hover:hover)]:group-hover:ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:translate-y-0 motion-reduce:transition-none">
        <div className="grid grid-cols-3 gap-0.5 rounded-lg border border-white/18 bg-black/58 p-1 shadow-[0_6px_16px_rgba(0,0,0,0.32)] backdrop-blur-md">
          {SHORTCUTS.map(({ label, subPath, icon: Icon }) => (
            <button
              key={subPath}
              type="button"
              onClick={() => onNavigate(project, subPath)}
              aria-label={`进入「${project.name}」${label}`}
              className="inline-flex h-8 cursor-pointer items-center justify-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-white/92 transition-[background-color,color,transform] duration-150 hover:bg-white/18 hover:text-white active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 motion-reduce:transition-none"
            >
              <Icon className="h-3 w-3 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>
    </article>
  );
};

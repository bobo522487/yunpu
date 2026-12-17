import { BookOpen, FileText, GitBranch } from 'lucide-react';
import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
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
      data-lineage-count={lineageCount}
      data-document-count={articleCount}
      data-book-count={bookCount}
      data-is-current={String(isCurrent)}
      className="family-card group relative overflow-hidden rounded-[3px] shadow-[0_6px_18px_-4px_rgba(0,0,0,0.22),0_2px_6px_-1px_rgba(0,0,0,0.12)] transition-shadow duration-200 hover:shadow-[0_12px_24px_-6px_rgba(0,0,0,0.3),0_4px_10px_-2px_rgba(0,0,0,0.16)] motion-reduce:transition-none"
    >
      {/* 100% 纯净谱书封面（零位移不抖动，不含卷号），点击直达谱系 */}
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
      </button>

      {/* 3 个独立分离的浅色半透明毛玻璃按钮（右移避开左侧 8.5% 装订线） */}
      <div className="pointer-events-none absolute right-2.5 bottom-3 left-[12.5%] z-10 flex items-center justify-center gap-1.5 opacity-0 translate-y-1.5 transition-[transform,opacity] duration-150 ease-in group-focus-within:pointer-events-auto group-focus-within:translate-y-0 group-focus-within:opacity-100 [@media(hover:hover)]:group-hover:pointer-events-auto [@media(hover:hover)]:group-hover:translate-y-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-hover:duration-200 [@media(hover:hover)]:group-hover:ease-out motion-reduce:translate-y-0 motion-reduce:transition-none">
        {SHORTCUTS.map(({ label, subPath, icon: Icon }) => (
          <button
            key={subPath}
            type="button"
            onClick={() => onNavigate(project, subPath)}
            aria-label={`进入「${project.name}」${label}`}
            className="inline-flex h-7 flex-1 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md border border-white/75 bg-white/80 px-1.5 text-[11px] font-medium text-neutral-800 shadow-[0_2px_8px_rgba(0,0,0,0.14)] ring-1 ring-black/[0.06] backdrop-blur-md transition-[background-color,border-color,transform] duration-150 hover:border-white hover:bg-white/95 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/80 motion-reduce:transition-none"
          >
            <Icon className="h-3 w-3 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </article>
  );
};

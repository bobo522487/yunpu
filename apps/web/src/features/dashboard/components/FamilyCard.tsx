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
      className="family-card group flex flex-col overflow-hidden rounded-sm border border-border/75 bg-card shadow-[var(--shadow-card)] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[var(--shadow-card-hover)]"
    >
      {/* 上部：100% 复刻谱书真实封面（等比缩放，不含卷号），点击直达谱系 */}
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

      {/* 底部：谱系 / 谱文 / 谱书 极简三入口快捷条 */}
      <div className="grid grid-cols-3 divide-x divide-border/70 border-t border-border/70 bg-card">
        {SHORTCUTS.map(({ label, subPath, icon: Icon }) => (
          <button
            key={subPath}
            type="button"
            onClick={() => onNavigate(project, subPath)}
            className="inline-flex h-9 cursor-pointer items-center justify-center gap-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent/55 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
          </button>
        ))}
      </div>
    </article>
  );
};

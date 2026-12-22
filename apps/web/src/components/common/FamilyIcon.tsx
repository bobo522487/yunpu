import { useMemo } from 'react';
import { FrontMatterPage } from '@/features/books/components/FrontMatterPage';
import { buildFamilyCoverPreview } from '@/features/dashboard/components/familyCoverPreview';
import { cn } from '@/lib/utils';
import {
  hasFamilyCoverThumbnail,
  resolveFamilySealChar,
  type FamilyIconProject,
} from './familyIconUtils';

export type FamilyIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type { FamilyIconProject };

type FamilyIconProps = {
  project?: FamilyIconProject | null;
  size?: FamilyIconSize;
  className?: string;
};

const COVER_BASE_WIDTH = 518;
const COVER_BASE_HEIGHT = 728;

const SIZE_CLASSES: Record<
  FamilyIconSize,
  {
    box: string;
    inset: string;
    text: string;
    coverWidth: number;
    coverHeight: number;
    coverRadius: string;
  }
> = {
  xs: {
    box: 'h-[18px] w-[18px] rounded-[5px]',
    inset: 'inset-[1.5px] rounded-[3.5px]',
    text: 'text-[10px]',
    coverWidth: 13,
    coverHeight: 18,
    coverRadius: 'rounded-[1.5px]',
  },
  sm: {
    box: 'h-[22px] w-[22px] rounded-[6px]',
    inset: 'inset-[1.5px] rounded-[4.5px]',
    text: 'text-[11px]',
    coverWidth: 16,
    coverHeight: 22,
    coverRadius: 'rounded-[2px]',
  },
  md: {
    box: 'h-[34px] w-[34px] rounded-[9px]',
    inset: 'inset-[2.5px] rounded-[6.5px]',
    text: 'text-[16px]',
    coverWidth: 24,
    coverHeight: 34,
    coverRadius: 'rounded-[2.5px]',
  },
  lg: {
    box: 'h-12 w-12 rounded-xl',
    inset: 'inset-[3px] rounded-[9px]',
    text: 'text-[22px]',
    coverWidth: 34,
    coverHeight: 48,
    coverRadius: 'rounded-[3px]',
  },
  xl: {
    box: 'h-14 w-14 rounded-[14px]',
    inset: 'inset-[3.5px] rounded-[10.5px]',
    text: 'text-[26px]',
    coverWidth: 40,
    coverHeight: 56,
    coverRadius: 'rounded-[3.5px]',
  },
};

export function FamilyIcon({
  project,
  size = 'md',
  className,
}: FamilyIconProps) {
  const styles = SIZE_CLASSES[size];
  const showCover = hasFamilyCoverThumbnail(project);

  const coverPreview = useMemo(() => {
    if (!showCover || !project) return null;
    return buildFamilyCoverPreview({
      id: project.id?.trim() || 'preview',
      name: project.name?.trim() || '未命名家族',
      hallName: project.hallName ?? null,
      junwang: project.junwang ?? null,
      ancestor: project.ancestor ?? null,
      defaultLayoutConfig: project.defaultLayoutConfig ?? null,
      latestBookCover: project.latestBookCover ?? null,
    });
  }, [showCover, project]);

  if (showCover && coverPreview) {
    const scale = styles.coverWidth / COVER_BASE_WIDTH;
    return (
      <span
        data-testid="family-icon"
        data-icon-kind="cover"
        aria-hidden="true"
        className={cn(
          'relative inline-flex shrink-0 items-center justify-center bg-transparent select-none',
          styles.box,
          className,
        )}
      >
        <span
          className={cn(
            'relative block overflow-hidden shadow-[0_1px_4px_rgba(0,0,0,0.26)] ring-1 ring-black/15',
            styles.coverRadius,
          )}
          style={{
            width: `${styles.coverWidth}px`,
            height: `${styles.coverHeight}px`,
          }}
        >
          <span
            className="pointer-events-none absolute top-0 left-0 flex"
            style={{
              width: `${COVER_BASE_WIDTH}px`,
              height: `${COVER_BASE_HEIGHT}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            <FrontMatterPage
              page={coverPreview.coverPage}
              book={coverPreview.book}
              resolvedHall={project?.hallName?.trim() || ''}
            />
          </span>
        </span>
      </span>
    );
  }

  const sealChar = resolveFamilySealChar(project);

  return (
    <span
      data-testid="family-icon"
      data-icon-kind="seal"
      aria-hidden="true"
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden bg-primary text-primary-foreground select-none',
        styles.box,
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute border border-primary-foreground/28',
          styles.inset,
        )}
      />
      <span
        className={cn(
          'relative font-serif font-bold leading-none text-primary-foreground',
          styles.text,
        )}
      >
        {sealChar}
      </span>
    </span>
  );
}

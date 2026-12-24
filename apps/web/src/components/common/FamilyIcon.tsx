import { VermilionSeal } from '@/features/books/components/FrontMatterArtwork';
import { cn } from '@/lib/utils';
import {
  resolveFamilySealText,
  type FamilyIconProject,
} from './familyIconUtils';

export type FamilyIconSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';
export type { FamilyIconProject };

type FamilyIconProps = {
  project?: FamilyIconProject | null;
  size?: FamilyIconSize;
  className?: string;
};

const SEAL_SIZES: Record<FamilyIconSize, number> = {
  xs: 18,
  sm: 22,
  md: 34,
  lg: 48,
  xl: 56,
};

export function FamilyIcon({
  project,
  size = 'md',
  className,
}: FamilyIconProps) {
  const sealSize = SEAL_SIZES[size];
  const sealText = resolveFamilySealText(project);

  return (
    <span
      data-testid="family-icon"
      data-icon-kind="seal"
      data-seal-text={sealText}
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center select-none',
        className,
      )}
    >
      <VermilionSeal sealText={sealText} size={sealSize} />
    </span>
  );
}

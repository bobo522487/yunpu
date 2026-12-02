import React, { useState } from 'react';
import { User } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type {
  FamilyMemberDisplayItem,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
  getGenderFocusBgClass,
} from '../utils/lineageTheme';

const DEFAULT_VISIBLE_CHILDREN = 4;

export interface PersonFamilySectionProps {
  model: PersonFamilyModel;
  isWide?: boolean;
  onSelectPerson?: (personId: string) => void;
}

const MemberAvatar: React.FC<{
  avatarUrl?: string;
  displayName: string;
  gender: 'male' | 'female' | 'unknown';
}> = ({ avatarUrl, displayName, gender }) => {
  const toneClass = getGenderAvatarToneClass(gender);

  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-7 h-7 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[12px] font-semibold select-none',
        toneClass,
      )}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : displayName ? (
        <span>{displayName.slice(0, 1)}</span>
      ) : (
        <User size={13} />
      )}
    </div>
  );
};

interface FamilyMemberRowProps {
  item: FamilyMemberDisplayItem;
  onSelect?: (personId: string) => void;
}

const FamilyMemberRow: React.FC<FamilyMemberRowProps> = ({
  item,
  onSelect,
}) => {
  const canNavigate = Boolean(onSelect && !item.isFocus);
  const genderBarClass = getGenderBarClass(item.gender);
  const focusBgClass = getGenderFocusBgClass(item.gender);

  const rowContent = (
    <div className="flex items-stretch min-w-0 w-full">
      <div
        aria-hidden="true"
        className={cn('w-[3px] shrink-0', genderBarClass)}
      />
      <div className="flex items-center gap-2 min-w-0 flex-1 px-2.5 py-1.5">
        <MemberAvatar
          avatarUrl={item.avatarUrl}
          displayName={item.displayName}
          gender={item.gender}
        />
        <div className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={cn(
                'text-[14px] font-medium truncate leading-snug',
                canNavigate
                  ? 'text-foreground group-hover:text-primary'
                  : 'text-foreground',
              )}
            >
              {item.displayName}
            </span>
            <span className="sr-only">{item.genderLabel}</span>
            {item.badges.map((badge) => (
              <span
                key={badge}
                className="inline-flex items-center px-1 py-0.5 rounded bg-muted/70 text-[12px] font-medium text-muted-foreground leading-none shrink-0"
              >
                {badge}
              </span>
            ))}
          </div>
          {item.lifespan && (
            <div className="text-[12px] text-muted-foreground tabular-nums leading-snug truncate mt-0.5">
              {item.lifespan}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  if (canNavigate) {
    return (
      <button
        type="button"
        data-testid={`family-member-${item.personId}`}
        onClick={() => onSelect?.(item.personId)}
        className="group w-full flex text-left hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      >
        {rowContent}
      </button>
    );
  }

  return (
    <div
      data-testid={item.isFocus ? 'focusPersonHighlight' : 'family-member'}
      className={cn('w-full flex', item.isFocus ? focusBgClass : 'bg-transparent')}
    >
      {rowContent}
    </div>
  );
};

interface FamilyUnitCardProps {
  unitLabel?: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  childrenItems: FamilyMemberDisplayItem[];
  showAllChildren: boolean;
  onToggleShowAllChildren: () => void;
  onSelectPerson?: (personId: string) => void;
}

const FamilyUnitCard: React.FC<FamilyUnitCardProps> = ({
  unitLabel,
  topItem,
  bottomItem,
  childrenItems,
  showAllChildren,
  onToggleShowAllChildren,
  onSelectPerson,
}) => {
  const hasOverflow = childrenItems.length > DEFAULT_VISIBLE_CHILDREN;
  const visibleChildren =
    hasOverflow && !showAllChildren
      ? childrenItems.slice(0, DEFAULT_VISIBLE_CHILDREN)
      : childrenItems;
  const hiddenCount = childrenItems.length - visibleChildren.length;

  return (
    <div
      data-testid="family-unit-card"
      className="rounded-lg overflow-hidden bg-card border border-border"
    >
      {unitLabel && (
        <div
          data-testid="family-unit-label"
          className="px-2.5 py-1 bg-[var(--surface-subtle)] border-b border-border/60 text-[12px] font-medium text-muted-foreground"
        >
          {unitLabel}
        </div>
      )}

      {/* 上代：父母 / 夫妻层（全宽） */}
      <ul data-testid="couple-persons" className="divide-y divide-border/50">
        <li>
          <FamilyMemberRow item={topItem} onSelect={onSelectPerson} />
        </li>
        {bottomItem && (
          <li>
            <FamilyMemberRow item={bottomItem} onSelect={onSelectPerson} />
          </li>
        )}
      </ul>

      {/* 下代：子女层（左侧缩进 + 细竖向导引线 + 浅底色，去除「子女（N）」文字行） */}
      {childrenItems.length > 0 && (
        <div
          data-testid="children-indent-block"
          className="border-t border-border/60 bg-[var(--surface-subtle)]/45 pl-[18px]"
        >
          <ol
            data-testid="children-person-list"
            className="border-l border-border/80 divide-y divide-border/45"
          >
            {visibleChildren.map((child) => (
              <li key={child.key} data-testid="child-person">
                <FamilyMemberRow item={child} onSelect={onSelectPerson} />
              </li>
            ))}
          </ol>

          {hasOverflow && (
            <button
              type="button"
              data-testid="children-overflow-button"
              aria-expanded={showAllChildren}
              onClick={onToggleShowAllChildren}
              className="w-full text-left border-l border-border/80 border-t border-border/45 px-2.5 py-1.5 text-[12px] font-medium text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              {showAllChildren ? '收起' : `展开其余 ${hiddenCount} 人`}
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  isWide = false,
  onSelectPerson,
}) => {
  const [expandedOverflowUnits, setExpandedOverflowUnits] = useState<
    Record<string, boolean>
  >({});

  if (!model.hasAnyFamily) {
    return null;
  }

  const toggleShowAllChildren = (unitKey: string) => {
    setExpandedOverflowUnits((prev) => ({
      ...prev,
      [unitKey]: !prev[unitKey],
    }));
  };

  const showTwoColumns =
    isWide && model.hasSpouseOrChildren && model.hasParentsOrSiblings;

  return (
    <div
      data-testid="person-family-grid"
      className={cn(
        'grid gap-3.5',
        showTwoColumns ? 'grid-cols-2 items-start' : 'grid-cols-1',
      )}
    >
      {model.hasSpouseOrChildren && (
        <div
          data-testid="family-group-spouses-children"
          className="min-w-0 space-y-2"
        >
          <div className="text-[13px] font-medium text-muted-foreground">
            配偶与子女
          </div>
          <div className="space-y-2.5">
            {model.coupleUnits.map((unit) => (
              <FamilyUnitCard
                key={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                showAllChildren={Boolean(expandedOverflowUnits[unit.key])}
                onToggleShowAllChildren={() => toggleShowAllChildren(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}

      {model.hasParentsOrSiblings && (
        <div
          data-testid="family-group-parents-siblings"
          className={cn(
            'min-w-0 space-y-2',
            !showTwoColumns && model.hasSpouseOrChildren
              ? 'pt-3 border-t border-border/60'
              : '',
          )}
        >
          <div className="text-[13px] font-medium text-muted-foreground">
            父母与兄弟姐妹
          </div>
          <div className="space-y-2.5">
            {(model.parentUnits.length > 0
              ? model.parentUnits
              : model.parentUnit
                ? [model.parentUnit]
                : []
            ).map((unit) => (
              <FamilyUnitCard
                key={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                showAllChildren={Boolean(expandedOverflowUnits[unit.key])}
                onToggleShowAllChildren={() => toggleShowAllChildren(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

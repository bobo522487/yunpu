import React, { useState } from 'react';
import { User } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type {
  FamilyMemberDisplayItem,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import {
  getGenderAvatarToneClass,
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
        'w-9 h-9 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[13px] font-semibold select-none',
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
        <User size={16} />
      )}
    </div>
  );
};

interface FamilyMemberRowProps {
  item: FamilyMemberDisplayItem;
  onSelect?: (personId: string) => void;
}

/**
 * 人物行：无背景、无行间分割线、无左侧彩条，仅当前焦点人物带极淡圆角高亮底色。
 */
const FamilyMemberRow: React.FC<FamilyMemberRowProps> = ({
  item,
  onSelect,
}) => {
  const canNavigate = Boolean(onSelect && !item.isFocus);
  const focusBgClass = getGenderFocusBgClass(item.gender);

  const rowContent = (
    <div className="flex items-center gap-2.5 min-w-0 w-full">
      <MemberAvatar
        avatarUrl={item.avatarUrl}
        displayName={item.displayName}
        gender={item.gender}
      />
      <div className="min-w-0 flex-1 text-left">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={cn(
              'text-[14px] truncate leading-snug',
              item.isFocus
                ? 'font-semibold text-foreground'
                : 'font-medium text-foreground group-hover:text-primary',
            )}
          >
            {item.displayName}
          </span>
          <span className="sr-only">{item.genderLabel}</span>
          {item.badges.map((badge) => (
            <span
              key={badge}
              className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted/70 text-[12px] font-medium text-muted-foreground leading-none shrink-0"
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
  );

  if (canNavigate) {
    return (
      <button
        type="button"
        data-testid={`family-member-${item.personId}`}
        onClick={() => onSelect?.(item.personId)}
        className="group w-full flex text-left rounded-md px-2 py-1.5 -mx-2 hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {rowContent}
      </button>
    );
  }

  return (
    <div
      data-testid={item.isFocus ? 'focusPersonHighlight' : 'family-member'}
      className={cn(
        'w-full flex rounded-md px-2 py-1.5 -mx-2',
        item.isFocus ? focusBgClass : 'bg-transparent',
      )}
    >
      {rowContent}
    </div>
  );
};

interface FamilyUnitBlockProps {
  unitLabel?: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  childrenItems: FamilyMemberDisplayItem[];
  showAllChildren: boolean;
  onToggleShowAllChildren: () => void;
  onSelectPerson?: (personId: string) => void;
}

const FamilyUnitBlock: React.FC<FamilyUnitBlockProps> = ({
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
    <div data-testid="family-unit-card" className="min-w-0">
      {unitLabel && (
        <div
          data-testid="family-unit-label"
          className="text-[12px] font-medium text-muted-foreground mb-1"
        >
          {unitLabel}
        </div>
      )}

      {/* 上代：父母 / 夫妻 */}
      <ul data-testid="couple-persons" className="space-y-0.5">
        <li>
          <FamilyMemberRow item={topItem} onSelect={onSelectPerson} />
        </li>
        {bottomItem && (
          <li>
            <FamilyMemberRow item={bottomItem} onSelect={onSelectPerson} />
          </li>
        )}
      </ul>

      {/* 下代：子女（纯文字小标题 + 留白，无背景、无分割线） */}
      {childrenItems.length > 0 && (
        <div className="mt-3">
          <div className="flex items-baseline gap-1 mb-1">
            <span className="text-[13px] font-semibold text-foreground">
              子女
            </span>
            <span className="text-[12px] text-muted-foreground tabular-nums">
              ({childrenItems.length})
            </span>
          </div>

          <ol data-testid="children-person-list" className="space-y-0.5">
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
              className="mt-1 rounded px-2 py-1 -mx-2 text-[12px] font-medium text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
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

  const parentUnits =
    model.parentUnits.length > 0
      ? model.parentUnits
      : model.parentUnit
        ? [model.parentUnit]
        : [];

  return (
    <div
      data-testid="person-family-grid"
      className={cn(
        'grid gap-3',
        showTwoColumns ? 'grid-cols-2 items-start' : 'grid-cols-1',
      )}
    >
      {model.hasSpouseOrChildren && (
        <div
          data-testid="family-group-spouses-children"
          className="min-w-0 rounded-lg border border-border bg-card px-4 pt-3 pb-3.5"
        >
          <div className="text-[14px] font-semibold text-foreground mb-2">
            配偶与子女
          </div>
          <div className="space-y-4">
            {model.coupleUnits.map((unit) => (
              <FamilyUnitBlock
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
          className="min-w-0 rounded-lg border border-border bg-card px-4 pt-3 pb-3.5"
        >
          <div className="text-[14px] font-semibold text-foreground mb-2">
            父母与兄弟姐妹
          </div>
          <div className="space-y-4">
            {parentUnits.map((unit) => (
              <FamilyUnitBlock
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

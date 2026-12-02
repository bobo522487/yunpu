import React, { useId, useState } from 'react';
import { ChevronDown, User } from 'lucide-react';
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
                'text-[13px] font-medium truncate leading-tight',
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
                className="inline-flex items-center px-1 py-0.5 rounded bg-muted/70 text-[10.5px] font-medium text-muted-foreground leading-none shrink-0"
              >
                {badge}
              </span>
            ))}
          </div>
          {item.lifespan && (
            <div className="text-[11px] text-muted-foreground tabular-nums leading-tight truncate mt-0.5">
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
  unitKey: string;
  unitLabel?: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  childrenItems: FamilyMemberDisplayItem[];
  expanded: boolean;
  onToggleExpanded: () => void;
  onSelectPerson?: (personId: string) => void;
}

const FamilyUnitCard: React.FC<FamilyUnitCardProps> = ({
  unitKey,
  unitLabel,
  topItem,
  bottomItem,
  childrenItems,
  expanded,
  onToggleExpanded,
  onSelectPerson,
}) => {
  const reactId = useId();
  const childrenListId = `${reactId}-${unitKey}-children`;

  return (
    <div
      data-testid="family-unit-card"
      className="rounded-lg overflow-hidden bg-card border border-border"
    >
      {unitLabel && (
        <div
          data-testid="family-unit-label"
          className="px-2.5 py-1 bg-[var(--surface-subtle)] border-b border-border/60 text-[11px] font-medium text-muted-foreground"
        >
          {unitLabel}
        </div>
      )}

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

      {childrenItems.length > 0 && (
        <div className="border-t border-border/60">
          <button
            type="button"
            data-testid="children-expander-button"
            aria-expanded={expanded}
            aria-controls={childrenListId}
            onClick={onToggleExpanded}
            className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 bg-[var(--surface-subtle)]/60 text-[12px] font-medium text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="tabular-nums">子女（{childrenItems.length}）</span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={cn(
                'text-muted-foreground shrink-0 transition-transform duration-[var(--motion-fast)]',
                expanded ? 'rotate-180' : '',
              )}
            />
          </button>

          <div
            id={childrenListId}
            data-state={expanded ? 'open' : 'closed'}
            className="yp-accordion-grid"
          >
            <div className="yp-accordion-inner">
              <ol
                data-testid="children-person-list"
                className="divide-y divide-border/45 border-t border-border/50"
              >
                {childrenItems.map((child) => (
                  <li key={child.key} data-testid="child-person">
                    <FamilyMemberRow item={child} onSelect={onSelectPerson} />
                  </li>
                ))}
              </ol>
            </div>
          </div>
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
  const [collapsedUnits, setCollapsedUnits] = useState<Record<string, boolean>>(
    {},
  );

  if (!model.hasAnyFamily) {
    return null;
  }

  const isUnitExpanded = (unitKey: string) => collapsedUnits[unitKey] !== true;

  const toggleUnitExpanded = (unitKey: string) => {
    setCollapsedUnits((prev) => ({
      ...prev,
      [unitKey]: prev[unitKey] !== true,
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
          <div className="text-[12px] font-medium text-muted-foreground">
            配偶与子女
          </div>
          <div className="space-y-2.5">
            {model.coupleUnits.map((unit) => (
              <FamilyUnitCard
                key={unit.key}
                unitKey={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                expanded={isUnitExpanded(unit.key)}
                onToggleExpanded={() => toggleUnitExpanded(unit.key)}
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
          <div className="text-[12px] font-medium text-muted-foreground">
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
                unitKey={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                expanded={isUnitExpanded(unit.key)}
                onToggleExpanded={() => toggleUnitExpanded(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

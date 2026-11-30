import React, { useId, useState } from 'react';
import { ChevronDown, User } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type {
  FamilyMemberDisplayItem,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import type {
  CoupleLifecycleEventSummary,
  CoupleLifecycleEvents,
} from '../utils/personMarriageEvents';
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
        'w-10 h-10 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[14px] font-bold select-none',
        toneClass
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
        className={cn('w-[4px] shrink-0', genderBarClass)}
      />
      <div className="flex items-center gap-2.5 min-w-0 flex-1 px-3 py-2.5">
        <MemberAvatar
          avatarUrl={item.avatarUrl}
          displayName={item.displayName}
          gender={item.gender}
        />
        <div className="min-w-0 flex-1 text-left">
          <div
            className={cn(
              'text-[14px] font-semibold truncate leading-snug',
              canNavigate
                ? 'text-foreground group-hover:text-primary group-hover:underline underline-offset-2'
                : 'text-foreground'
            )}
          >
            {item.displayName}
          </div>
          <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
            <span className="sr-only">{item.genderLabel}</span>
            {item.lifespan && (
              <span className="text-[12px] text-muted-foreground tabular-nums leading-snug shrink-0">
                {item.lifespan}
              </span>
            )}
            {item.badges.map((badge) => (
              <span
                key={badge}
                className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted/70 text-[11px] font-medium text-muted-foreground leading-none shrink-0"
              >
                {badge}
              </span>
            ))}
          </div>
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
  lifecycleEvents: CoupleLifecycleEvents;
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
  lifecycleEvents,
  childrenItems,
  expanded,
  onToggleExpanded,
  onSelectPerson,
}) => {
  const reactId = useId();
  const childrenListId = `${reactId}-${unitKey}-children`;

  const eventRows: CoupleLifecycleEventSummary[] = [
    lifecycleEvents.marriage,
    lifecycleEvents.divorce,
  ].filter((ev): ev is CoupleLifecycleEventSummary => Boolean(ev));

  return (
    <div
      data-testid="family-unit-card"
      className="rounded-lg overflow-hidden bg-card border border-border shadow-[var(--shadow-card)]"
    >
      {unitLabel && (
        <div
          data-testid="family-unit-label"
          className="px-3 py-1.5 bg-[var(--surface-subtle)] border-b border-border/60 text-[11px] font-medium text-muted-foreground"
        >
          {unitLabel}
        </div>
      )}
      {/* 夫妻双人区（紧贴排布） */}
      <ul
        data-testid="couple-persons"
        className="divide-y divide-border/50"
      >
        <li>
          <FamilyMemberRow item={topItem} onSelect={onSelectPerson} />
        </li>
        {bottomItem && (
          <li>
            <FamilyMemberRow item={bottomItem} onSelect={onSelectPerson} />
          </li>
        )}
      </ul>

      {/* 夫妻下方只读结婚 / 离婚事件单行展示（无记录时不渲染） */}
      {eventRows.length > 0 && (
        <div
          data-testid="couple-lifecycle-events"
          className="border-t border-border/65 bg-[var(--surface-subtle)] px-3 py-2 space-y-1"
        >
          {eventRows.map((ev) => (
            <div
              key={ev.type}
              data-testid={`couple-event-${ev.type}`}
              className="flex items-baseline gap-2 text-[12px] leading-snug min-w-0"
            >
              <span className="font-medium text-foreground shrink-0">
                {ev.label}
              </span>
              <span className="text-muted-foreground tabular-nums truncate">
                {ev.summaryText}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 子女折叠区（无子女时不渲染，接入 ADR-0029 .yp-accordion-grid） */}
      {childrenItems.length > 0 && (
        <div className="border-t border-border/65">
          <button
            type="button"
            data-testid="children-expander-button"
            aria-expanded={expanded}
            aria-controls={childrenListId}
            onClick={onToggleExpanded}
            className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-[var(--surface-subtle)]/60 text-[13px] font-medium text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <span className="tabular-nums">
              子女（{childrenItems.length}）
            </span>
            <ChevronDown
              size={15}
              aria-hidden="true"
              className={cn(
                'text-muted-foreground shrink-0 transition-transform duration-[var(--motion-fast)]',
                expanded ? 'rotate-180' : ''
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
    {}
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
        'grid gap-5',
        showTwoColumns ? 'grid-cols-2 items-start' : 'grid-cols-1'
      )}
    >
      {/* 分组一：配偶与子女 */}
      {model.hasSpouseOrChildren && (
        <div
          data-testid="family-group-spouses-children"
          className="min-w-0 space-y-2.5"
        >
          <h3 className="text-[13px] font-semibold text-muted-foreground">
            配偶与子女
          </h3>
          <div className="space-y-3.5">
            {model.coupleUnits.map((unit) => (
              <FamilyUnitCard
                key={unit.key}
                unitKey={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                lifecycleEvents={unit.lifecycleEvents}
                childrenItems={unit.children}
                expanded={isUnitExpanded(unit.key)}
                onToggleExpanded={() => toggleUnitExpanded(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}

      {/* 分组二：父母与兄弟姐妹（支持过继双父多卡片） */}
      {model.hasParentsOrSiblings && (
        <div
          data-testid="family-group-parents-siblings"
          className={cn(
            'min-w-0 space-y-2.5',
            !showTwoColumns && model.hasSpouseOrChildren
              ? 'pt-4 border-t border-border/70'
              : ''
          )}
        >
          <h3 className="text-[13px] font-semibold text-muted-foreground">
            父母与兄弟姐妹
          </h3>
          <div className="space-y-3.5">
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
                lifecycleEvents={unit.lifecycleEvents}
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

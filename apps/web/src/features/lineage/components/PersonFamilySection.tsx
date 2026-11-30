import React, { useId, useState } from 'react'
import { ChevronDown, User } from 'lucide-react'
import { cn } from '../../../lib/utils'
import type {
  FamilyMemberDisplayItem,
  PersonFamilyModel,
} from '../domain/personFamilyModel'
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
  getGenderFocusBgClass,
} from '../utils/lineageTheme'
import type {
  CoupleLifecycleEventSummary,
  CoupleLifecycleEvents,
} from '../utils/personMarriageEvents'

export interface PersonFamilySectionProps {
  model: PersonFamilyModel
  isWide?: boolean
  onSelectPerson?: (personId: string) => void
}

const MemberAvatar: React.FC<{
  avatarUrl?: string
  displayName: string
  gender: 'male' | 'female' | 'unknown'
}> = ({ avatarUrl, displayName, gender }) => {
  const toneClass = getGenderAvatarToneClass(gender)

  return (
    <div
      aria-hidden='true'
      className={cn(
        'flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border text-[14px] font-bold select-none',
        toneClass
      )}
    >
      {avatarUrl ? (
        <img
          src={avatarUrl}
          alt=''
          loading='lazy'
          referrerPolicy='no-referrer'
          className='h-full w-full object-cover'
        />
      ) : displayName ? (
        <span>{displayName.slice(0, 1)}</span>
      ) : (
        <User size={16} />
      )}
    </div>
  )
}

interface FamilyMemberRowProps {
  item: FamilyMemberDisplayItem
  onSelect?: (personId: string) => void
}

const FamilyMemberRow: React.FC<FamilyMemberRowProps> = ({
  item,
  onSelect,
}) => {
  const canNavigate = Boolean(onSelect && !item.isFocus)
  const genderBarClass = getGenderBarClass(item.gender)
  const focusBgClass = getGenderFocusBgClass(item.gender)

  const rowContent = (
    <div className='flex w-full min-w-0 items-stretch'>
      <div
        aria-hidden='true'
        className={cn('w-[4px] shrink-0', genderBarClass)}
      />
      <div className='flex min-w-0 flex-1 items-center gap-2.5 px-3 py-2.5'>
        <MemberAvatar
          avatarUrl={item.avatarUrl}
          displayName={item.displayName}
          gender={item.gender}
        />
        <div className='min-w-0 flex-1 text-left'>
          <div
            className={cn(
              'truncate text-[14px] leading-snug font-semibold',
              canNavigate
                ? 'text-foreground underline-offset-2 group-hover:text-primary group-hover:underline'
                : 'text-foreground'
            )}
          >
            {item.displayName}
          </div>
          <div className='mt-0.5 flex flex-wrap items-center gap-1.5'>
            <span className='sr-only'>{item.genderLabel}</span>
            {item.lifespan && (
              <span className='shrink-0 text-[12px] leading-snug text-muted-foreground tabular-nums'>
                {item.lifespan}
              </span>
            )}
            {item.badges.map((badge) => (
              <span
                key={badge}
                className='inline-flex shrink-0 items-center rounded bg-muted/70 px-1.5 py-0.5 text-[11px] leading-none font-medium text-muted-foreground'
              >
                {badge}
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  )

  if (canNavigate) {
    return (
      <button
        type='button'
        data-testid={`family-member-${item.personId}`}
        onClick={() => onSelect?.(item.personId)}
        className='group flex w-full cursor-pointer text-left transition-colors duration-[var(--motion-fast)] hover:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset'
      >
        {rowContent}
      </button>
    )
  }

  return (
    <div
      data-testid={item.isFocus ? 'focusPersonHighlight' : 'family-member'}
      className={cn(
        'flex w-full',
        item.isFocus ? focusBgClass : 'bg-transparent'
      )}
    >
      {rowContent}
    </div>
  )
}

interface FamilyUnitCardProps {
  unitKey: string
  label?: string
  topItem: FamilyMemberDisplayItem
  bottomItem?: FamilyMemberDisplayItem
  lifecycleEvents: CoupleLifecycleEvents
  childrenItems: FamilyMemberDisplayItem[]
  expanded: boolean
  onToggleExpanded: () => void
  onSelectPerson?: (personId: string) => void
}

const FamilyUnitCard: React.FC<FamilyUnitCardProps> = ({
  unitKey,
  label,
  topItem,
  bottomItem,
  lifecycleEvents,
  childrenItems,
  expanded,
  onToggleExpanded,
  onSelectPerson,
}) => {
  const reactId = useId()
  const childrenListId = `${reactId}-${unitKey}-children`

  const eventRows: CoupleLifecycleEventSummary[] = [
    lifecycleEvents.marriage,
    lifecycleEvents.divorce,
  ].filter((ev): ev is CoupleLifecycleEventSummary => Boolean(ev))

  return (
    <div
      data-testid='family-unit-card'
      className='overflow-hidden rounded-lg border border-border bg-card shadow-[var(--shadow-card)]'
    >
      {label && (
        <div
          data-testid='family-unit-label'
          className='border-b border-border/65 bg-[var(--surface-subtle)] px-3 py-1.5 text-[12px] text-muted-foreground'
        >
          {label}
        </div>
      )}
      {/* 夫妻双人区（紧贴排布） */}
      <ul data-testid='couple-persons' className='divide-y divide-border/50'>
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
          data-testid='couple-lifecycle-events'
          className='space-y-1 border-t border-border/65 bg-[var(--surface-subtle)] px-3 py-2'
        >
          {eventRows.map((ev) => (
            <div
              key={ev.type}
              data-testid={`couple-event-${ev.type}`}
              className='flex min-w-0 items-baseline gap-2 text-[12px] leading-snug'
            >
              <span className='shrink-0 font-medium text-foreground'>
                {ev.label}
              </span>
              <span className='truncate text-muted-foreground tabular-nums'>
                {ev.summaryText}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* 子女折叠区（无子女时不渲染，接入 ADR-0029 .yp-accordion-grid） */}
      {childrenItems.length > 0 && (
        <div className='border-t border-border/65'>
          <button
            type='button'
            data-testid='children-expander-button'
            aria-expanded={expanded}
            aria-controls={childrenListId}
            onClick={onToggleExpanded}
            className='flex w-full cursor-pointer items-center justify-between gap-2 bg-[var(--surface-subtle)]/60 px-3 py-2 text-[13px] font-medium text-foreground transition-colors hover:bg-[var(--surface-hover)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset'
          >
            <span className='tabular-nums'>子女（{childrenItems.length}）</span>
            <ChevronDown
              size={15}
              aria-hidden='true'
              className={cn(
                'shrink-0 text-muted-foreground transition-transform duration-[var(--motion-fast)]',
                expanded ? 'rotate-180' : ''
              )}
            />
          </button>

          <div
            id={childrenListId}
            data-state={expanded ? 'open' : 'closed'}
            className='yp-accordion-grid'
          >
            <div className='yp-accordion-inner'>
              <ol
                data-testid='children-person-list'
                className='divide-y divide-border/45 border-t border-border/50'
              >
                {childrenItems.map((child) => (
                  <li key={child.key} data-testid='child-person'>
                    <FamilyMemberRow item={child} onSelect={onSelectPerson} />
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  isWide = false,
  onSelectPerson,
}) => {
  const [collapsedUnits, setCollapsedUnits] = useState<Record<string, boolean>>(
    {}
  )

  if (!model.hasAnyFamily) {
    return null
  }

  const isUnitExpanded = (unitKey: string) => collapsedUnits[unitKey] !== true

  const toggleUnitExpanded = (unitKey: string) => {
    setCollapsedUnits((prev) => ({
      ...prev,
      [unitKey]: prev[unitKey] !== true,
    }))
  }

  const showTwoColumns =
    isWide && model.hasSpouseOrChildren && model.hasParentsOrSiblings

  return (
    <div
      data-testid='person-family-grid'
      className={cn(
        'grid gap-5',
        showTwoColumns ? 'grid-cols-2 items-start' : 'grid-cols-1'
      )}
    >
      {/* 分组一：配偶与子女 */}
      {model.hasSpouseOrChildren && (
        <div
          data-testid='family-group-spouses-children'
          className='min-w-0 space-y-2.5'
        >
          <h3 className='text-[13px] font-semibold text-muted-foreground'>
            配偶与子女
          </h3>
          <div className='space-y-3.5'>
            {model.coupleUnits.map((unit) => (
              <FamilyUnitCard
                key={unit.key}
                unitKey={unit.key}
                label={unit.label}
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

      {/* 分组二：父母与兄弟姐妹 */}
      {model.parentUnit && (
        <div
          data-testid='family-group-parents-siblings'
          className={cn(
            'min-w-0 space-y-2.5',
            !showTwoColumns && model.hasSpouseOrChildren
              ? 'border-t border-border/70 pt-4'
              : ''
          )}
        >
          <h3 className='text-[13px] font-semibold text-muted-foreground'>
            父母与兄弟姐妹
          </h3>
          <FamilyUnitCard
            unitKey={model.parentUnit.key}
            label={model.parentUnit.label}
            topItem={model.parentUnit.topItem}
            bottomItem={model.parentUnit.bottomItem}
            lifecycleEvents={model.parentUnit.lifecycleEvents}
            childrenItems={model.parentUnit.children}
            expanded={isUnitExpanded(model.parentUnit.key)}
            onToggleExpanded={() => toggleUnitExpanded(model.parentUnit!.key)}
            onSelectPerson={onSelectPerson}
          />
        </div>
      )}
    </div>
  )
}

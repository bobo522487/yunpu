import React, { useMemo } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import type {
  CoupleLifecycleEventSummary,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import type { PersonEventType } from '../types';
import { extractGregorianYear } from '../utils/dateRange';
import {
  formatVitalGenderText,
  getPersonDateDisplay,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
} from '../utils/personDisplay';
import {
  getFactComparableDateKey,
  PERSONAL_TYPE_RANK,
  sortUnifiedFacts,
  type PersonalEventItem,
} from '../utils/personEvents';

interface UnifiedFactRow {
  id: string;
  eventType?: PersonEventType;
  yearText: string;
  sortDateKey: number;
  undatedRank: 0 | 1;
  typeRank: number;
  order?: number;
  title: string;
  subLabel?: string;
  dateText?: string;
  placeText?: string;
  detailText?: string;
  ageLabel?: string;
  onClick: () => void;
}

interface PersonFactsSectionProps {
  person: PersonDto;
  personalEvents: PersonalEventItem[];
  familyModel: PersonFamilyModel | null;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onEditBirth: () => void;
  onEditDeath: () => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  onCreateFact: () => void;
  readOnly?: boolean;
}

/** 左侧年份栏已显示公历年且日期文本仅为「XXXX年」时去重，避免视觉重复。 */
function dedupeYearOnlyDate(
  yearText: string,
  dateText?: string,
): string | undefined {
  if (!dateText) return undefined;
  if (yearText !== '—' && (dateText === yearText || dateText === `${yearText}年`)) {
    return undefined;
  }
  return dateText;
}

/**
 * 「基本资料与生卒纪事」段（ADR-0043 / ADR-0085 四段式第 ④ 段）：
 * 顶部为性别 / 字辈 / 排行·称谓等基本资料，其下把生卒、婚离与全部个人生平事件
 * 按时间升序统一呈现；支持平滑折叠展开。
 */
export const PersonFactsSection: React.FC<PersonFactsSectionProps> = ({
  person,
  personalEvents,
  familyModel,
  collapsed,
  onToggleCollapse,
  onEditBirth,
  onEditDeath,
  onEditPersonalEvent,
  onEditCoupleEvent,
  onCreateFact,
  readOnly = false,
}) => {
  const facts = useMemo<UnifiedFactRow[]>(() => {
    const rows: UnifiedFactRow[] = [];
    const birthEv = getPersonVitalEvent(person, 'birth');
    const deathEv = getPersonVitalEvent(person, 'death');
    const birthYear =
      extractGregorianYear(birthEv?.structuredDate) ??
      (typeof person.birthYear === 'number' ? person.birthYear : null);

    // 1. 出生事实
    const birthDateText = getPersonDateDisplay(person, 'birth').trim();
    const birthPlaceText = getPersonPlaceDisplay(person, 'birth').trim();
    const birthSummary = birthEv?.description?.trim() || undefined;
    const birthYearText = birthYear !== null ? String(birthYear) : '—';
    if (birthDateText || birthPlaceText || birthSummary) {
      const birthDateKey = getFactComparableDateKey(birthEv?.structuredDate);
      rows.push({
        id: 'fact-birth',
        eventType: 'birth',
        yearText: birthYearText,
        sortDateKey: birthDateKey ?? 0,
        undatedRank: birthDateKey !== null ? 0 : 1,
        typeRank: PERSONAL_TYPE_RANK.birth,
        title: '出生',
        dateText: dedupeYearOnlyDate(birthYearText, birthDateText),
        placeText: birthPlaceText || undefined,
        detailText: birthSummary,
        onClick: onEditBirth,
      });
    } else {
      rows.push({
        id: 'fact-birth',
        eventType: 'birth',
        yearText: '—',
        sortDateKey: -99999999,
        undatedRank: 0,
        typeRank: PERSONAL_TYPE_RANK.birth,
        title: '出生',
        detailText: '未填写',
        onClick: onEditBirth,
      });
    }

    // 2. 夫妻事实（结婚 / 离婚 / 订婚 / 婚姻无效）
    if (familyModel) {
      for (const unit of familyModel.coupleUnits) {
        const spouseName = unit.topItem.isFocus
          ? (unit.bottomItem?.displayName ?? '')
          : unit.topItem.displayName;
        const evList =
          unit.lifecycleEvents.events && unit.lifecycleEvents.events.length > 0
            ? unit.lifecycleEvents.events
            : [unit.lifecycleEvents.marriage, unit.lifecycleEvents.divorce].filter(
                (ev): ev is CoupleLifecycleEventSummary => Boolean(ev),
              );

        for (const ev of evList) {
          const evYear = extractGregorianYear(ev.structuredDate);
          const evYearText = evYear !== null ? String(evYear) : '—';
          const age =
            birthYear !== null &&
            evYear !== null &&
            evYear - birthYear >= 0 &&
            evYear - birthYear <= 130
              ? `${evYear - birthYear}岁`
              : undefined;
          const evDateKey = getFactComparableDateKey(ev.structuredDate);
          rows.push({
            id: `fact-couple-${ev.id}`,
            eventType: ev.type,
            yearText: evYearText,
            sortDateKey: evDateKey ?? 902000000,
            undatedRank: evDateKey !== null ? 0 : 1,
            typeRank: PERSONAL_TYPE_RANK[ev.type] ?? 30,
            title: ev.label,
            subLabel: spouseName || undefined,
            dateText: dedupeYearOnlyDate(evYearText, ev.dateText || undefined),
            placeText: ev.placeText || undefined,
            detailText: ev.description?.trim() || undefined,
            ageLabel: age,
            onClick: () => onEditCoupleEvent(ev, spouseName),
          });
        }
      }
    }

    // 3. 个人生平事实
    for (const ev of personalEvents) {
      const evYear = extractGregorianYear(ev.structuredDate);
      const evYearText = evYear !== null ? String(evYear) : '—';
      const evDateKey = getFactComparableDateKey(ev.structuredDate);
      rows.push({
        id: ev.id,
        eventType: ev.eventType,
        yearText: evYearText,
        sortDateKey: evDateKey ?? 904000000 + ev.sortOrder,
        undatedRank: evDateKey !== null ? 0 : 1,
        typeRank: PERSONAL_TYPE_RANK[ev.eventType] ?? 50,
        order: ev.sortOrder,
        title: ev.title,
        subLabel: ev.eventType === 'other' ? undefined : (ev.subType ?? undefined),
        dateText: dedupeYearOnlyDate(evYearText, ev.dateText),
        placeText: ev.placeText,
        detailText: ev.detailText,
        ageLabel: ev.ageLabel?.replace(/^年龄\s*/, '')
          ? `${ev.ageLabel.replace(/^年龄\s*/, '')}岁`
          : undefined,
        onClick: () => onEditPersonalEvent(ev),
      });
    }

    // 4. 去世事实（仅已故时呈现）
    if (!person.isLiving) {
      const deathDateText = getPersonDateDisplay(person, 'death').trim();
      const deathPlaceText = getPersonPlaceDisplay(person, 'death').trim();
      const deathSummary = deathEv?.description?.trim() || undefined;
      const deathYear =
        extractGregorianYear(deathEv?.structuredDate) ??
        (typeof person.deathYear === 'number' ? person.deathYear : null);
      const deathYearText = deathYear !== null ? String(deathYear) : '—';
      const age =
        birthYear !== null &&
        deathYear !== null &&
        deathYear - birthYear >= 0 &&
        deathYear - birthYear <= 130
          ? `${deathYear - birthYear}岁`
          : undefined;
      const deathDateKey = getFactComparableDateKey(deathEv?.structuredDate);
      rows.push({
        id: 'fact-death',
        eventType: 'death',
        yearText: deathYearText,
        sortDateKey: deathDateKey ?? 999999999,
        undatedRank: deathDateKey !== null ? 0 : 1,
        typeRank: PERSONAL_TYPE_RANK.death,
        title: '去世',
        dateText: dedupeYearOnlyDate(deathYearText, deathDateText),
        placeText: deathPlaceText || undefined,
        detailText:
          deathSummary ||
          (!deathDateText && !deathPlaceText ? '未填写' : undefined),
        ageLabel: age,
        onClick: onEditDeath,
      });
    }

    return sortUnifiedFacts(rows);
  }, [
    person,
    personalEvents,
    familyModel,
    onEditBirth,
    onEditDeath,
    onEditPersonalEvent,
    onEditCoupleEvent,
  ]);

  return (
    <section
      data-testid="section-card-facts"
      className="px-6 py-4 border-b border-border/60"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={!collapsed}
          onClick={onToggleCollapse}
          className="inline-flex items-center gap-1.5 yp-h3 text-foreground hover:text-primary transition-colors cursor-pointer"
        >
          <ChevronDown
            size={15}
            aria-hidden="true"
            className={cn(
              'text-muted-foreground transition-transform duration-[var(--motion-fast)]',
              collapsed ? '-rotate-90' : '',
            )}
          />
          <span>基本资料与生卒纪事</span>
          {collapsed && (
            <span className="text-[12px] font-mono font-normal text-muted-foreground tabular-nums">
              {facts.length}
            </span>
          )}
        </button>

        {!collapsed && !readOnly && (
          <button
            type="button"
            aria-label="新增事实"
            aria-haspopup="dialog"
            onClick={onCreateFact}
            className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[13px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer"
          >
            <Plus size={13} aria-hidden="true" />
            <span>新增</span>
          </button>
        )}
      </div>

      <div
        data-state={collapsed ? 'closed' : 'open'}
        className="yp-accordion-grid"
      >
        <div className="yp-accordion-inner">
          <dl className="mt-2.5 grid grid-cols-2 gap-x-5 gap-y-1.5 rounded-md bg-[var(--surface-subtle)] px-3 py-2 sm:grid-cols-3">
            <div className="min-w-0">
              <dt className="text-[12px] text-muted-foreground">性别</dt>
              <dd className="text-[13px] text-foreground">
                {formatVitalGenderText(person.sex)}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[12px] text-muted-foreground">字辈</dt>
              <dd className="text-[13px] text-foreground">
                {person.generationWord || '—'}
              </dd>
            </div>
            <div className="min-w-0">
              <dt className="text-[12px] text-muted-foreground">
                排行 / 称谓
              </dt>
              <dd className="text-[13px] text-foreground">
                {person.relationTitle || '—'}
              </dd>
            </div>
          </dl>
          <ol className="relative mt-2.5">
            {facts.map((fact, idx) => {
              const isLast = idx === facts.length - 1;
              const isPlaceholder = fact.detailText === '未填写';
              return (
                <li key={fact.id} className="relative flex items-start gap-3">
                  <div className="w-12 shrink-0 pt-1.5 text-right">
                    <span className="text-[13px] font-mono text-muted-foreground tabular-nums">
                      {fact.yearText}
                    </span>
                  </div>

                  <div
                    aria-hidden="true"
                    className="relative flex flex-col items-center self-stretch pt-2.5"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-border shrink-0 z-10" />
                    {!isLast && (
                      <span className="w-px flex-1 bg-border/70 mt-1" />
                    )}
                  </div>

                  {readOnly ? (
                    <div className="flex-1 min-w-0 text-left rounded-md px-2.5 py-1.5 mb-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[14px] font-medium text-foreground">
                          {fact.title}
                        </span>
                        {fact.subLabel && (
                          <span className="text-[13px] text-muted-foreground">
                            {fact.subLabel}
                          </span>
                        )}
                        {fact.ageLabel && (
                          <span className="text-[12px] text-muted-foreground tabular-nums">
                            {fact.ageLabel}
                          </span>
                        )}
                      </div>

                      {(fact.dateText || fact.placeText) && (
                        <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground tabular-nums mt-0.5">
                          {fact.dateText && <span>{fact.dateText}</span>}
                          {fact.placeText && <span>{fact.placeText}</span>}
                        </div>
                      )}

                      {fact.detailText && (
                        <div
                          className={
                            isPlaceholder
                              ? 'text-[13px] text-placeholder mt-0.5'
                              : 'text-[14px] text-foreground/90 leading-relaxed break-words mt-0.5'
                          }
                        >
                          {fact.detailText}
                        </div>
                      )}
                    </div>
                  ) : (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    onClick={fact.onClick}
                    className="flex-1 min-w-0 text-left rounded-md px-2.5 py-1.5 mb-1 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[14px] font-medium text-foreground">
                        {fact.title}
                      </span>
                      {fact.subLabel && (
                        <span className="text-[13px] text-muted-foreground">
                          {fact.subLabel}
                        </span>
                      )}
                      {fact.ageLabel && (
                        <span className="text-[12px] text-muted-foreground tabular-nums">
                          {fact.ageLabel}
                        </span>
                      )}
                    </div>

                    {(fact.dateText || fact.placeText) && (
                      <div className="flex flex-wrap items-center gap-x-2 text-[13px] text-muted-foreground tabular-nums mt-0.5">
                        {fact.dateText && <span>{fact.dateText}</span>}
                        {fact.placeText && <span>{fact.placeText}</span>}
                      </div>
                    )}

                    {fact.detailText && (
                      <div
                        className={
                          isPlaceholder
                            ? 'text-[13px] text-placeholder mt-0.5'
                            : 'text-[14px] text-foreground/90 leading-relaxed break-words mt-0.5'
                        }
                      >
                        {fact.detailText}
                      </div>
                    )}
                  </button>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
};

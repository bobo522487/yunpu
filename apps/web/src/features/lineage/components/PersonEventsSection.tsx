import React from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { PersonDto } from '../api';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { PersonDetailEventItem } from '../domain/lineageReadModel';
import { extractGregorianYear } from '../utils/dateRange';
import {
  getPersonDateDisplay,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
} from '../utils/personDisplay';
import type { PersonalEventItem } from '../utils/personEvents';
import { InspectorSection } from './PersonInspectorPrimitives';

interface PersonEventsSectionProps {
  person: Pick<PersonDto, 'isLiving' | 'events'>;
  events: ReadonlyArray<PersonDetailEventItem>;
  onCreateEvent: () => void;
  onEditBirth: () => void;
  onEditDeath: () => void;
  onEditBurial: () => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  readOnly?: boolean;
}

interface VitalEventSlot {
  type: 'birth' | 'death' | 'burial';
  title: string;
  hasData: boolean;
  yearText: string;
  dateText?: string;
  placeText?: string;
  detailText?: string;
  sourceText?: string;
  onClick: () => void;
}

function buildVitalEventSlots(
  person: Pick<PersonDto, 'isLiving' | 'events'>,
  handlers: {
    onEditBirth: () => void;
    onEditDeath: () => void;
    onEditBurial: () => void;
  },
): VitalEventSlot[] {
  const specs: Array<{
    type: 'birth' | 'death' | 'burial';
    title: string;
    onClick: () => void;
  }> = [{ type: 'birth', title: '出生', onClick: handlers.onEditBirth }];

  if (!person.isLiving) {
    specs.push(
      { type: 'death', title: '逝世', onClick: handlers.onEditDeath },
      { type: 'burial', title: '安葬', onClick: handlers.onEditBurial },
    );
  }

  return specs.map(({ type, title, onClick }) => {
    const ev = getPersonVitalEvent(person, type);
    const evYear = extractGregorianYear(ev?.structuredDate);
    const yearText = evYear !== null ? String(evYear) : '—';
    const rawDate = getPersonDateDisplay(person, type).trim();
    const dateText =
      rawDate &&
      yearText !== '—' &&
      (rawDate === yearText || rawDate === `${yearText}年`)
        ? undefined
        : rawDate || undefined;
    const placeText = getPersonPlaceDisplay(person, type).trim() || undefined;
    const detailText =
      (type === 'death'
        ? [ev?.cause?.trim(), ev?.description?.trim()]
            .filter(Boolean)
            .join(' · ')
        : ev?.description?.trim()) || undefined;
    const sourceText = ev?.source?.trim() || undefined;
    const hasData = Boolean(
      ev?.structuredDate || placeText || detailText || sourceText,
    );
    return {
      type,
      title,
      hasData,
      yearText,
      dateText,
      placeText,
      detailText,
      sourceText,
      onClick,
    };
  });
}

/**
 * NocoDB 风格「生平事件」扁平分组（ADR-0198 / ADR-0228）：
 * - 置顶展示生卒葬单例槽位（在世仅展示「出生」，已故展示「出生 / 逝世 / 安葬」；未录入留空可点击添加）；
 * - 下方展示其他个人事件（含独立「迁葬」reburial）与夫妻事件，点击原地下钻至事件编辑子视图。
 */
export const PersonEventsSection: React.FC<PersonEventsSectionProps> = ({
  person,
  events,
  onCreateEvent,
  onEditBirth,
  onEditDeath,
  onEditBurial,
  onEditPersonalEvent,
  onEditCoupleEvent,
  readOnly = false,
}) => {
  const rawVitalSlots = buildVitalEventSlots(person, {
    onEditBirth,
    onEditDeath,
    onEditBurial,
  });
  const vitalSlots = readOnly
    ? rawVitalSlots.filter((slot) => slot.hasData)
    : rawVitalSlots;

  if (readOnly && vitalSlots.length === 0 && events.length === 0) {
    return null;
  }

  const addAction = !readOnly ? (
    <button
      type="button"
      data-testid="events-add-trigger"
      aria-label="新增生平事件"
      onClick={onCreateEvent}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] text-[12px] font-medium text-primary hover:bg-primary/8 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus size={13} aria-hidden="true" />
      <span>新增</span>
    </button>
  ) : null;

  return (
    <InspectorSection
      testId="section-events"
      title="生平事件"
      action={addAction}
    >
      {vitalSlots.length === 0 && events.length === 0 ? (
        <p className="text-[12px] text-muted-foreground">暂无生平事件</p>
      ) : (
        <div data-testid="events-list" className="flex flex-col gap-1.5">
          {vitalSlots.map((slot) => {
            const content = (
              <div className="flex items-start justify-between gap-2 min-w-0 w-full">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span className="w-9 shrink-0 pt-0.5 text-[11.5px] font-mono text-[#6A7184] dark:text-muted-foreground tabular-nums">
                    {slot.hasData ? slot.yearText : '—'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span className="text-[13px] font-medium text-[#1F293A] dark:text-foreground">
                        {slot.title}
                      </span>
                      {!slot.hasData && (
                        <span className="text-[12px] text-[#9CA3AF]">
                          点击添加
                        </span>
                      )}
                    </div>
                    {slot.hasData && (slot.dateText || slot.placeText) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#6A7184] tabular-nums break-words">
                        {slot.dateText && <span>{slot.dateText}</span>}
                        {slot.placeText && <span>{slot.placeText}</span>}
                      </div>
                    )}
                    {slot.hasData && slot.detailText && (
                      <div className="mt-0.5 text-[12px] text-[#374151] dark:text-foreground/85 leading-relaxed break-words">
                        {slot.detailText}
                      </div>
                    )}
                    {slot.hasData && slot.sourceText && (
                      <div className="mt-0.5 text-[11px] text-[#6A7184] break-words">
                        出处：{slot.sourceText}
                      </div>
                    )}
                  </div>
                </div>
                {!readOnly &&
                  (slot.hasData ? (
                    <ChevronRight
                      size={14}
                      aria-hidden="true"
                      className="shrink-0 mt-0.5 text-[#9CA3AF] group-hover:text-[#4A5268] transition-colors"
                    />
                  ) : (
                    <Plus
                      size={14}
                      aria-hidden="true"
                      className="shrink-0 mt-0.5 text-[#9CA3AF] group-hover:text-primary transition-colors"
                    />
                  ))}
              </div>
            );

            if (readOnly) {
              return (
                <div
                  key={`vital-${slot.type}`}
                  data-testid={`vital-slot-${slot.type}`}
                  className="rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 py-2"
                >
                  {content}
                </div>
              );
            }

            return (
              <button
                key={`vital-${slot.type}`}
                type="button"
                data-testid={`vital-slot-${slot.type}`}
                aria-label={
                  slot.hasData
                    ? `编辑${slot.title}信息`
                    : `添加${slot.title}信息`
                }
                onClick={slot.onClick}
                className={
                  slot.hasData
                    ? 'group w-full text-left rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 py-2 hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20'
                    : 'group w-full text-left rounded-[8px] border border-dashed border-[#D8DCE3] dark:border-border bg-[#FAFAFB]/60 dark:bg-muted/20 px-2.5 py-2 hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20'
                }
              >
                {content}
              </button>
            );
          })}

          {events.map((ev) => {
            const handleEdit = () => {
              if (ev.kind === 'couple' && ev.coupleEvent) {
                onEditCoupleEvent(
                  ev.coupleEvent.summary,
                  ev.coupleEvent.spouseDisplayName,
                );
              } else if (ev.personalEvent) {
                onEditPersonalEvent(ev.personalEvent);
              }
            };

            const content = (
              <div className="flex items-start justify-between gap-2 min-w-0 w-full">
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span className="w-9 shrink-0 pt-0.5 text-[11.5px] font-mono text-[#6A7184] dark:text-muted-foreground tabular-nums">
                    {ev.yearText}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                      <span className="text-[13px] font-medium text-[#1F293A] dark:text-foreground">
                        {ev.title}
                      </span>
                      {ev.subLabel && (
                        <span className="text-[12px] text-[#6A7184]">
                          {ev.subLabel}
                        </span>
                      )}
                      {ev.ageLabel && (
                        <span className="text-[11.5px] text-[#6A7184] tabular-nums">
                          {ev.ageLabel}
                        </span>
                      )}
                    </div>
                    {(ev.dateText || ev.placeText) && (
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[11.5px] text-[#6A7184] tabular-nums break-words">
                        {ev.dateText && <span>{ev.dateText}</span>}
                        {ev.placeText && <span>{ev.placeText}</span>}
                      </div>
                    )}
                    {ev.detailText && (
                      <div className="mt-0.5 text-[12px] text-[#374151] dark:text-foreground/85 leading-relaxed break-words">
                        {ev.detailText}
                      </div>
                    )}
                    {ev.sourceText && (
                      <div className="mt-0.5 text-[11px] text-[#6A7184] break-words">
                        出处：{ev.sourceText}
                      </div>
                    )}
                  </div>
                </div>
                {!readOnly && (
                  <ChevronRight
                    size={14}
                    aria-hidden="true"
                    className="shrink-0 mt-0.5 text-[#9CA3AF] group-hover:text-[#4A5268] transition-colors"
                  />
                )}
              </div>
            );

            if (readOnly) {
              return (
                <div
                  key={ev.id}
                  data-testid="person-event-item"
                  className="rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 py-2"
                >
                  {content}
                </div>
              );
            }

            return (
              <button
                key={ev.id}
                type="button"
                data-testid="person-event-item"
                aria-label={`编辑生平事件：${ev.title}`}
                onClick={handleEdit}
                className="group w-full text-left rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 py-2 hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20"
              >
                {content}
              </button>
            );
          })}
        </div>
      )}
    </InspectorSection>
  );
};

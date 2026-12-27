import React from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { PersonDetailEventItem } from '../domain/lineageReadModel';
import type { PersonalEventItem } from '../utils/personEvents';
import { InspectorSection } from './PersonInspectorPrimitives';

interface PersonEventsSectionProps {
  events: ReadonlyArray<PersonDetailEventItem>;
  onCreateEvent: () => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  readOnly?: boolean;
}

/**
 * NocoDB 风格「事件」扁平分组（ADR-0198）：
 * 展示非生卒葬个人事件与夫妻事件，点击行内原地面包屑下钻至事件编辑子视图。
 */
export const PersonEventsSection: React.FC<PersonEventsSectionProps> = ({
  events,
  onCreateEvent,
  onEditPersonalEvent,
  onEditCoupleEvent,
  readOnly = false,
}) => {
  if (readOnly && events.length === 0) {
    return null;
  }

  const addAction = !readOnly ? (
    <button
      type="button"
      data-testid="events-add-trigger"
      aria-label="新增事件"
      onClick={onCreateEvent}
      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[6px] text-[12px] font-medium text-primary hover:bg-primary/8 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus size={13} aria-hidden="true" />
      <span>新增</span>
    </button>
  ) : null;

  return (
    <InspectorSection testId="section-events" title="事件" action={addAction}>
      {events.length === 0 ? (
        <button
          type="button"
          data-testid="events-empty-add"
          onClick={onCreateEvent}
          className="h-8 w-full rounded-[8px] border border-dashed border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center justify-center gap-1 text-[12px] font-medium text-[#6A7184] hover:border-primary/60 hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus size={12} aria-hidden="true" />
          <span>添加事件</span>
        </button>
      ) : (
        <div data-testid="events-list" className="flex flex-col gap-1.5">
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
                aria-label={`编辑事件：${ev.title}`}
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

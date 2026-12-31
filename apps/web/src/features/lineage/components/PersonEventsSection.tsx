import React from 'react';
import { ChevronRight, Plus } from 'lucide-react';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { PersonDetailEventItem } from '../domain/lineageReadModel';
import type { PersonalEventItem } from '../utils/personEvents';
import { InspectorSection } from './PersonInspectorPrimitives';

export type LifecycleEventSlotType = 'birth' | 'death' | 'burial';

interface LifecycleSlotSpec {
  type: LifecycleEventSlotType;
  label: string;
  testId: string;
}

const BIRTH_SLOT: LifecycleSlotSpec = {
  type: 'birth',
  label: '出生',
  testId: 'event-slot-birth',
};

const DECEASED_SLOTS: ReadonlyArray<LifecycleSlotSpec> = [
  { type: 'death', label: '去世', testId: 'event-slot-death' },
  { type: 'burial', label: '安葬', testId: 'event-slot-burial' },
];

interface PersonEventsSectionProps {
  events: ReadonlyArray<PersonDetailEventItem>;
  isLiving?: boolean;
  onCreateEvent: () => void;
  onCreateLifecycleEvent?: (type: LifecycleEventSlotType) => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  readOnly?: boolean;
}

/**
 * NocoDB 风格「生平事件」扁平分组（ADR-0198 / ADR-0233）：
 * 统一承载出生、去世、安葬、个人经历与夫妻事件；
 * 非只读模式下对未录入的生/卒/葬展示可点击留空占位行，在世状态隐藏并禁止添加去世与安葬。
 */
export const PersonEventsSection: React.FC<PersonEventsSectionProps> = ({
  events,
  isLiving = false,
  onCreateEvent,
  onCreateLifecycleEvent,
  onEditPersonalEvent,
  onEditCoupleEvent,
  readOnly = false,
}) => {
  if (readOnly && events.length === 0) {
    return null;
  }

  const recordedLifecycleTypes = new Set<string>();
  for (const ev of events) {
    const evType = ev.personalEvent?.eventType;
    if (evType === 'birth' || evType === 'death' || evType === 'burial') {
      recordedLifecycleTypes.add(evType);
    }
  }

  const showBirthSlot = !readOnly && !recordedLifecycleTypes.has('birth');
  const trailingSlots: LifecycleSlotSpec[] =
    !readOnly && !isLiving
      ? DECEASED_SLOTS.filter((slot) => !recordedLifecycleTypes.has(slot.type))
      : [];

  const hasAnyRows =
    showBirthSlot || events.length > 0 || trailingSlots.length > 0;

  const renderEmptySlot = (slot: LifecycleSlotSpec) => (
    <button
      key={slot.type}
      type="button"
      data-testid={slot.testId}
      aria-label={`添加${slot.label}`}
      onClick={() =>
        onCreateLifecycleEvent
          ? onCreateLifecycleEvent(slot.type)
          : onCreateEvent()
      }
      className="group w-full text-left rounded-[8px] border border-dashed border-[#E7E7E9] dark:border-border bg-white/60 dark:bg-card/60 px-2.5 py-2 hover:border-primary/40 hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20"
    >
      <div className="flex items-center justify-between gap-2 min-w-0 w-full">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <span className="w-9 shrink-0 text-[11.5px] font-mono text-[#9CA3AF] tabular-nums">
            --
          </span>
          <span className="text-[13px] font-medium text-[#6A7184] group-hover:text-[#1F293A] dark:group-hover:text-foreground transition-colors">
            {slot.label}
          </span>
        </div>
        <span className="inline-flex items-center gap-0.5 text-[11.5px] text-[#9CA3AF] group-hover:text-primary transition-colors shrink-0">
          <Plus size={12} aria-hidden="true" />
          <span>添加</span>
        </span>
      </div>
    </button>
  );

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
      {!hasAnyRows ? (
        <p className="text-[12px] text-muted-foreground">暂无生平事件</p>
      ) : (
        <div data-testid="events-list" className="flex flex-col gap-1.5">
          {showBirthSlot && renderEmptySlot(BIRTH_SLOT)}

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

          {trailingSlots.map(renderEmptySlot)}
        </div>
      )}
    </InspectorSection>
  );
};

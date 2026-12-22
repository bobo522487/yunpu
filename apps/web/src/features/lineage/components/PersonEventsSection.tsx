import React from 'react';
import { Plus } from 'lucide-react';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { PersonDetailEventItem } from '../domain/lineageReadModel';
import type { PersonalEventItem } from '../utils/personEvents';
import {
  PersonEditableItem,
  PersonInlineAddButton,
} from './PersonEditableItem';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonEventsSectionProps {
  events: ReadonlyArray<PersonDetailEventItem>;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreateEvent: () => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  readOnly?: boolean;
}

/**
 * `[事件]` 独立分区卡片（ADR-0091 第 ③ 卡）：
 * 展示非生卒葬个人事件与夫妻事件（年份 + 标题 + 副标/岁数 + 日期/地点 + 详情）；
 * 标题栏右侧提供单点 `+ 新增` 按钮，只读态空时隐藏整卡。
 */
export const PersonEventsSection: React.FC<PersonEventsSectionProps> = ({
  events,
  collapsed,
  onToggleCollapse,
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
      aria-haspopup="dialog"
      onClick={onCreateEvent}
      className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[12px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <Plus size={13} aria-hidden="true" />
      <span>新增</span>
    </button>
  ) : null;

  return (
    <PersonSectionCard
      testId="section-card-events"
      title="事件"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
      collapsedCount={events.length}
      actions={addAction}
    >
      {events.length === 0 ? (
        <div className="py-1">
          <PersonInlineAddButton
            testId="events-empty-add"
            label="添加事件"
            onClick={onCreateEvent}
          />
        </div>
      ) : (
        <div data-testid="events-list" className="space-y-0.5">
          {events.map((ev) => (
            <PersonEditableItem
              key={ev.id}
              testId="person-event-item"
              readOnly={readOnly}
              onClick={() => {
                if (ev.kind === 'couple' && ev.coupleEvent) {
                  onEditCoupleEvent(
                    ev.coupleEvent.summary,
                    ev.coupleEvent.spouseDisplayName,
                  );
                } else if (ev.personalEvent) {
                  onEditPersonalEvent(ev.personalEvent);
                }
              }}
              ariaLabel={`编辑事件：${ev.title}`}
            >
              <div className="flex items-start gap-2.5 min-w-0">
                <span className="w-10 shrink-0 pt-0.5 text-[12px] font-mono text-muted-foreground tabular-nums">
                  {ev.yearText}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5">
                    <span className="text-[14px] font-medium text-foreground">
                      {ev.title}
                    </span>
                    {ev.subLabel && (
                      <span className="text-[13px] text-muted-foreground">
                        {ev.subLabel}
                      </span>
                    )}
                    {ev.ageLabel && (
                      <span className="text-[12px] text-muted-foreground tabular-nums">
                        {ev.ageLabel}
                      </span>
                    )}
                  </div>
                  {(ev.dateText || ev.placeText) && (
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[12px] text-muted-foreground tabular-nums break-words">
                      {ev.dateText && <span>{ev.dateText}</span>}
                      {ev.placeText && <span>{ev.placeText}</span>}
                    </div>
                  )}
                  {ev.detailText && (
                    <div className="mt-0.5 text-[13px] text-foreground/85 leading-relaxed break-words">
                      {ev.detailText}
                    </div>
                  )}
                  {ev.sourceText && (
                    <div className="mt-0.5 text-[11px] text-muted-foreground break-words">
                      出处：{ev.sourceText}
                    </div>
                  )}
                </div>
              </div>
            </PersonEditableItem>
          ))}
        </div>
      )}
    </PersonSectionCard>
  );
};

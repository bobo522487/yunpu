import React from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus } from 'lucide-react';
import type { PersonTimelineEvent } from '../utils/personTimeline';

interface PersonEventsSectionProps {
  events: PersonTimelineEvent[];
  expanded: boolean;
  onToggleExpand: () => void;
  onCreateEvent: () => void;
  onEditEvent: (event: PersonTimelineEvent) => void;
}

/**
 * 人物详情抽屉「个人事件」区块（ADR-0038）：
 * 紧接基本资料下方，仅展示可重复的个人事件（教育 / 职业 / 迁居 / 其他），
 * 不混入生卒、婚离或子女出生衍生事件。
 */
export const PersonEventsSection: React.FC<PersonEventsSectionProps> = ({
  events,
  expanded,
  onToggleExpand,
  onCreateEvent,
  onEditEvent,
}) => {
  return (
    <section
      data-testid="section-card-personal-events"
      className="px-5 py-4 border-b border-border/70"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={expanded}
          onClick={onToggleExpand}
          className="flex items-center gap-1.5 text-left py-1 rounded text-[14px] font-semibold text-foreground hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span>个人事件</span>
          <span className="text-[12px] font-mono font-medium text-muted-foreground tabular-nums">
            ({events.length})
          </span>
          {expanded ? (
            <ChevronUp
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          ) : (
            <ChevronDown
              size={14}
              className="text-muted-foreground"
              aria-hidden="true"
            />
          )}
        </button>

        <button
          type="button"
          aria-label="新增个人事件"
          aria-haspopup="dialog"
          onClick={onCreateEvent}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[13px] font-semibold text-primary hover:bg-[var(--surface-active)] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus size={14} aria-hidden="true" />
          <span>新增</span>
        </button>
      </div>

      {expanded && (
        <div className="mt-3">
          {events.length === 0 ? (
            <p className="py-1 text-[13px] text-muted-foreground leading-relaxed">
              暂无个人事件，可点击右上角「新增」录入教育、职业、迁居等生平经历。
            </p>
          ) : (
            <ul className="divide-y divide-border/70">
              {events.map((ev) => {
                const editLabel = `编辑${ev.title}事件${ev.dateText ? `（${ev.dateText}）` : ''}`;
                return (
                  <li
                    key={ev.id}
                    data-testid={`personal-event-${ev.sourceId ?? ev.id}`}
                    className="group py-2.5 first:pt-0.5 last:pb-0.5 flex items-start justify-between gap-2.5"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center px-2 py-0.5 rounded bg-muted text-foreground text-[12px] font-medium leading-none">
                          {ev.title}
                        </span>
                        {ev.dateText && (
                          <span className="text-[12px] text-muted-foreground tabular-nums">
                            {ev.dateText}
                          </span>
                        )}
                        {ev.ageLabel && (
                          <span className="text-[12px] text-muted-foreground tabular-nums">
                            {ev.ageLabel}
                          </span>
                        )}
                      </div>

                      {ev.detailText && (
                        <div className="text-[13px] text-foreground leading-relaxed break-words">
                          {ev.detailText}
                        </div>
                      )}

                      {ev.placeText && (
                        <div className="text-[12px] text-muted-foreground">
                          {ev.placeText}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-haspopup="dialog"
                      onClick={() => onEditEvent(ev)}
                      title={editLabel}
                      aria-label={editLabel}
                      className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-muted-foreground opacity-75 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Pencil size={13} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </section>
  );
};

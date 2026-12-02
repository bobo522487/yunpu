import React from 'react';
import { ChevronDown, ChevronUp, Pencil, Plus } from 'lucide-react';
import type { PersonalEventItem } from '../utils/personEvents';
import { VisibilityBadge } from './VisibilityControls';

interface PersonEventsSectionProps {
  events: PersonalEventItem[];
  expanded: boolean;
  onToggleExpand: () => void;
  onCreateEvent: () => void;
  onEditEvent: (event: PersonalEventItem) => void;
}

/**
 * 人物详情抽屉「生平事件」区块（ADR-0042）：
 * 采用左侧年份标尺 + 细竖轴 + 右侧无边框事件行的现代谱牒时间轴排版。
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
          <span>生平事件</span>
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
              暂无生平事件，可点击右上角「新增」记录教育、职业、迁居等经历。
            </p>
          ) : (
            <ol className="relative space-y-0">
              {events.map((ev, index) => {
                const editLabel = `编辑${ev.title}事件${ev.dateText ? `（${ev.dateText}）` : ''}`;
                const hasNumericYear = /^\d{3,4}$/.test(ev.yearLabel);
                const isLast = index === events.length - 1;
                return (
                  <li
                    key={ev.id}
                    data-testid={`personal-event-${ev.sourceId ?? ev.id}`}
                    className="group relative flex items-start gap-3 pb-4 last:pb-0"
                  >
                    {/* 左侧年份标尺 */}
                    <div className="w-11 shrink-0 pt-0.5 text-right">
                      {hasNumericYear ? (
                        <span className="text-[12.5px] font-mono font-semibold text-foreground/80 tabular-nums">
                          {ev.yearLabel}
                        </span>
                      ) : (
                        <span className="text-[11.5px] text-muted-foreground">
                          未详
                        </span>
                      )}
                    </div>

                    {/* 竖向时间轴线与节点圆点 */}
                    <div
                      aria-hidden="true"
                      className="relative flex flex-col items-center self-stretch pt-1.5"
                    >
                      <span className="w-2 h-2 rounded-full border-[1.5px] border-primary/70 bg-card shrink-0 z-10" />
                      {!isLast && (
                        <span className="w-px flex-1 bg-border/80 mt-1" />
                      )}
                    </div>

                    {/* 右侧事件主体 */}
                    <div className="min-w-0 flex-1 flex items-start justify-between gap-2 -mt-0.5 rounded-lg px-2 py-1 -mx-2 group-hover:bg-[var(--surface-hover)] transition-colors">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-foreground text-[12px] font-medium leading-none">
                            {ev.title}
                          </span>
                          {ev.subType && (
                            <span className="text-[12px] text-muted-foreground">
                              {ev.subType}
                            </span>
                          )}
                          <VisibilityBadge visibility={ev.visibility} />
                          {ev.ageLabel && (
                            <span className="text-[11.5px] text-muted-foreground tabular-nums">
                              {ev.ageLabel}
                            </span>
                          )}
                        </div>

                        {ev.detailText && (
                          <div className="text-[13px] text-foreground leading-relaxed break-words">
                            {ev.detailText}
                          </div>
                        )}

                        {(ev.dateText || ev.placeText) && (
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-muted-foreground tabular-nums">
                            {ev.dateText && <span>{ev.dateText}</span>}
                            {ev.placeText && <span>{ev.placeText}</span>}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        aria-haspopup="dialog"
                        onClick={() => onEditEvent(ev)}
                        title={editLabel}
                        aria-label={editLabel}
                        className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center text-muted-foreground opacity-70 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--surface-active)] hover:text-primary transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <Pencil size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </section>
  );
};

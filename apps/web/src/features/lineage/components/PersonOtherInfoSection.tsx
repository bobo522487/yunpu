import React from 'react';
import { Calendar, Plus, Tag, UserCheck } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import type { PersonAttributeDto } from '../api';
import type { CoupleLifecycleEventSummary } from '../domain/personFamilyModel';
import type { OtherInfoGroups } from '../domain/personOtherInfo';
import type { PersonAliasRecord } from '../types';
import type { PersonalEventItem } from '../utils/personEvents';
import { PersonEditableItem } from './PersonEditableItem';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonOtherInfoSectionProps {
  groups: OtherInfoGroups;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onCreateAlias: () => void;
  onEditAlias: (index: number, alias: PersonAliasRecord) => void;
  onCreateEvent: () => void;
  onEditPersonalEvent: (ev: PersonalEventItem) => void;
  onEditCoupleEvent: (
    ev: CoupleLifecycleEventSummary,
    spouseDisplayName: string,
  ) => void;
  onCreateAttribute: () => void;
  onEditAttribute: (attribute: PersonAttributeDto) => void;
  readOnly?: boolean;
}

/**
 * `[其他资料]` 分区卡片（ADR-0089 第 ② 卡）：
 * 聚合「名号 → 事件（不含生卒葬）→ 属性」三组信息，空组隐藏；
 * 标题栏右侧提供单一 `+ 新增` 下拉菜单；只读态下三组皆空时隐藏整卡。
 */
export const PersonOtherInfoSection: React.FC<PersonOtherInfoSectionProps> = ({
  groups,
  collapsed,
  onToggleCollapse,
  onCreateAlias,
  onEditAlias,
  onCreateEvent,
  onEditPersonalEvent,
  onEditCoupleEvent,
  onCreateAttribute,
  onEditAttribute,
  readOnly = false,
}) => {
  if (readOnly && groups.totalCount === 0) {
    return null;
  }

  const addMenu = !readOnly ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="other-info-add-trigger"
          aria-label="新增其他资料"
          className="inline-flex items-center gap-0.5 px-2 py-1 rounded-md text-[12px] font-medium text-primary hover:bg-[var(--surface-active)] transition-colors duration-[var(--motion-fast)] cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Plus size={13} aria-hidden="true" />
          <span>新增</span>
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-36">
        <DropdownMenuItem onSelect={onCreateAlias}>
          <Tag size={14} aria-hidden="true" />
          <span>添加名号</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCreateEvent}>
          <Calendar size={14} aria-hidden="true" />
          <span>添加事件</span>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onCreateAttribute}>
          <UserCheck size={14} aria-hidden="true" />
          <span>添加属性</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  return (
    <PersonSectionCard
      testId="section-card-other"
      title="其他资料"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
      collapsedCount={groups.totalCount}
      actions={addMenu}
    >
      {groups.totalCount === 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 py-1">
          <button
            type="button"
            data-testid="other-empty-add-alias"
            onClick={onCreateAlias}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={12} aria-hidden="true" />
            <span>名号</span>
          </button>
          <button
            type="button"
            data-testid="other-empty-add-event"
            onClick={onCreateEvent}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={12} aria-hidden="true" />
            <span>事件</span>
          </button>
          <button
            type="button"
            data-testid="other-empty-add-attribute"
            onClick={onCreateAttribute}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2.5 py-1 text-[12px] font-medium text-foreground hover:border-primary/50 hover:text-primary hover:bg-[var(--surface-hover)] transition-colors duration-[var(--motion-fast)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={12} aria-hidden="true" />
            <span>属性</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {/* 1. 名号 */}
          {groups.aliases.length > 0 && (
            <div data-testid="other-group-aliases">
              <div className="px-2 pb-1 text-[12px] text-muted-foreground">
                名号
              </div>
              <div className="space-y-0.5">
                {groups.aliases.map((item) => (
                  <PersonEditableItem
                    key={item.id}
                    testId="other-alias-item"
                    readOnly={readOnly}
                    onClick={() => onEditAlias(item.index, item.raw)}
                    ariaLabel={`编辑${item.typeLabel}：${item.displayValue}`}
                  >
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="w-12 shrink-0 text-[12px] text-muted-foreground truncate">
                        {item.typeLabel}
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] font-medium text-foreground break-words">
                        {item.displayValue}
                      </span>
                    </div>
                  </PersonEditableItem>
                ))}
              </div>
            </div>
          )}

          {/* 2. 事件（已过滤 birth / death / burial） */}
          {groups.events.length > 0 && (
            <div data-testid="other-group-events">
              <div className="px-2 pb-1 text-[12px] text-muted-foreground">
                事件
              </div>
              <div className="space-y-0.5">
                {groups.events.map((ev) => (
                  <PersonEditableItem
                    key={ev.id}
                    testId="other-event-item"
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
                      </div>
                    </div>
                  </PersonEditableItem>
                ))}
              </div>
            </div>
          )}

          {/* 3. 属性 */}
          {groups.attributes.length > 0 && (
            <div data-testid="other-group-attributes">
              <div className="px-2 pb-1 text-[12px] text-muted-foreground">
                属性
              </div>
              <div className="space-y-0.5">
                {groups.attributes.map((attr) => (
                  <PersonEditableItem
                    key={attr.id}
                    testId="other-attribute-item"
                    readOnly={readOnly}
                    onClick={() => onEditAttribute(attr.raw)}
                    ariaLabel={`编辑属性：${attr.label}`}
                  >
                    <div className="flex items-baseline gap-2.5 min-w-0">
                      <span className="w-12 shrink-0 text-[12px] text-muted-foreground truncate">
                        {attr.label}
                      </span>
                      <span className="min-w-0 flex-1 text-[14px] text-foreground break-words tabular-nums">
                        {attr.value}
                      </span>
                    </div>
                  </PersonEditableItem>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </PersonSectionCard>
  );
};

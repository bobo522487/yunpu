import React, { memo, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../../../../lib/utils';
import { getPersonDateDisplay } from '../../../date-input';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
} from '../../utils/lineageTheme';
import { resolvePersonCardName } from '../../utils/nameUtils';
import { formatPersonGregorianLifespan } from '../../utils/personTimeline';
import { type HorizontalPersonFlowNode } from '../types';

export const HorizontalPersonNode: React.FC<
  NodeProps<HorizontalPersonFlowNode>
> = memo(({ data, selected }) => {
  const {
    person,
    isAttachedSpouse = false,
    clanSurname = '',
    isFirstAncestor = false,
    rankBadge,
    hasChildren = false,
    isCollapsed = false,
    descendantCount = 0,
    onSelect,
    onToggleCollapse,
  } = data;

  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const isFemale = person.gender === 'female';
  const isUnknownGender = person.gender === 'unknown';
  const isDeceased = person.status === 'deceased';

  const { displayName } = resolvePersonCardName(
    person,
    isAttachedSpouse,
    clanSurname
  );

  const genderBarClass = getGenderBarClass(person.gender);
  const avatarToneClass = getGenderAvatarToneClass(person.gender);
  const genderSrText = isFemale ? '女' : isUnknownGender ? '性别不详' : '男';

  const gregorianLifespan =
    formatPersonGregorianLifespan(person) || (isDeceased ? '歿' : '存');
  const rawBirthText = getPersonDateDisplay(person, 'birth').trim();
  const rawDeathText = getPersonDateDisplay(person, 'death').trim();
  const tooltipLines = [
    displayName,
    rawBirthText ? `生：${rawBirthText}` : '',
    rawDeathText ? `卒：${rawDeathText}` : isDeceased ? '歿' : '存',
  ].filter(Boolean);

  const avatarSrc = person.avatarUrl?.trim();
  const hasAvatar = Boolean(avatarSrc && failedAvatarUrl !== avatarSrc);
  const isActive = Boolean(selected || data.isSelected);

  return (
    <div
      role="group"
      tabIndex={0}
      data-testid={`horizontal-person-${person.id}`}
      aria-label={`${displayName}，${genderSrText}`}
      title={tooltipLines.join('\n')}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(person.id);
      }}
      onKeyDown={(e) => {
        // 避免拦截内部按钮（如折叠/展开按钮）的键盘事件
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(person.id);
        }
      }}
      className={cn(
        'group relative w-[216px] h-[64px] rounded-[var(--radius-md)] bg-card text-card-foreground flex items-stretch select-none outline-none cursor-pointer transition-shadow duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-[var(--shadow-focus-halo),var(--shadow-card-hover)]',
        isActive
          ? 'ring-2 ring-ring shadow-[var(--shadow-focus-halo),var(--shadow-card-hover)]'
          : 'ring-1 ring-border/75 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]'
      )}
    >
      <span className="sr-only">{genderSrText}</span>

      {/* 左侧连接锚点：parent-in（主脉子女接入）与 spouse-in（依附配偶接入） */}
      <Handle
        type="target"
        position={Position.Left}
        id="parent-in"
        className="!w-2 !h-2 !opacity-0 pointer-events-none"
      />
      <Handle
        type="target"
        position={Position.Left}
        id="spouse-in"
        className="!w-2 !h-2 !opacity-0 pointer-events-none"
      />

      {/* 右侧连接锚点：同行配偶水平连线 */}
      <Handle
        type="source"
        position={Position.Right}
        id="spouse-out"
        className="!w-2 !h-2 !opacity-0 pointer-events-none"
      />

      {/* 左下方连接锚点：大纲竖向干线（通往下一代子女） */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="children-out"
        style={{ left: 24 }}
        className="!w-2 !h-2 !opacity-0 pointer-events-none !bottom-0"
      />

      {/* 左缘分支折叠/展开切换按钮 */}
      {hasChildren && !isAttachedSpouse && (
        <button
          type="button"
          data-no-print="true"
          data-testid={`horizontal-collapse-${person.id}`}
          aria-label={isCollapsed ? `展开${displayName}的后代` : `折叠${displayName}的后代`}
          aria-expanded={!isCollapsed}
          title={
            isCollapsed
              ? `展开后代（已折叠 ${descendantCount} 人）`
              : '折叠后代分支'
          }
          onClick={(e) => {
            e.stopPropagation();
            onToggleCollapse?.(person.id);
          }}
          className={cn(
            'nodrag nopan nowheel absolute -left-[11px] top-1/2 -translate-y-1/2 z-20 h-[22px] min-w-[22px] px-1 rounded-full border border-border bg-card text-muted-foreground hover:text-primary hover:border-primary shadow-xs flex items-center justify-center gap-0.5 text-[11px] font-semibold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            isCollapsed ? 'text-primary border-primary/50 bg-[var(--surface-active)]' : ''
          )}
        >
          {isCollapsed ? (
            <>
              <Plus size={11} strokeWidth={2.4} aria-hidden="true" />
              {descendantCount > 0 && <span>{descendantCount}</span>}
            </>
          ) : (
            <Minus size={11} strokeWidth={2.4} aria-hidden="true" />
          )}
        </button>
      )}

      {/* 左侧 4px 性别语义色条 */}
      <div
        aria-hidden="true"
        className={cn(
          'w-[4px] shrink-0 rounded-l-[var(--radius-md)]',
          genderBarClass
        )}
      />

      {/* 卡片主体：40px 圆形头像 + 右侧两行信息 */}
      <div className="flex items-center gap-2.5 min-w-0 flex-1 px-2.5 py-2">
        <div
          aria-hidden="true"
          className={cn(
            'w-10 h-10 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[14px] font-bold',
            avatarToneClass
          )}
        >
          {hasAvatar ? (
            <img
              src={avatarSrc}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setFailedAvatarUrl(avatarSrc ?? null)}
              className="w-full h-full object-cover"
            />
          ) : (
            <span>{displayName.slice(0, 1)}</span>
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-[14px] font-semibold text-foreground leading-snug truncate">
              {displayName}
            </span>
            {rankBadge && (
              <span
                className={cn(
                  'inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-medium leading-none shrink-0',
                  isFirstAncestor
                    ? 'bg-lineage-progenitor-bg text-lineage-progenitor-fg'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {rankBadge}
              </span>
            )}
          </div>
          <div className="mt-0.5 text-[12px] text-muted-foreground tabular-nums leading-snug truncate">
            {gregorianLifespan}
          </div>
        </div>
      </div>
    </div>
  );
});

HorizontalPersonNode.displayName = 'HorizontalPersonNode';

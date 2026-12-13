import React, { memo, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { cn } from '../../../../lib/utils';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
} from '../../utils/lineageTheme';
import { resolvePersonCardName } from '../../utils/nameUtils';
import {
  formatPersonGregorianLifespan,
  getPersonAvatarUrl,
  getPersonDateDisplay,
  getPersonGender,
} from '../../utils/personDisplay';
import { type HorizontalPersonFlowNode } from '../types';
import { useSelfBoundPersonId } from '../SelfBoundPersonContext';

export const HorizontalPersonNode: React.FC<
  NodeProps<HorizontalPersonFlowNode>
> = memo(({ data, selected }) => {
  const {
    person,
    projectId,
    isAttachedSpouse = false,
    clanSurname = '',
    isFirstAncestor = false,
    rankBadge,
    isLineageHighlighted = false,
    isDimmed = false,
    onSelect,
    unexpandedParentCount = 0,
    unexpandedChildCount = 0,
    onExpandBranch,
  } = data;

  const [failedAvatarUrl, setFailedAvatarUrl] = useState<string | null>(null);

  const gender = getPersonGender(person);
  const isFemale = gender === 'female';
  const isUnknownGender = gender === 'unknown';
  const isDeceased = !person.isLiving;

  const { displayName } = resolvePersonCardName(
    person,
    isAttachedSpouse,
    clanSurname
  );

  const genderBarClass = getGenderBarClass(gender);
  const avatarToneClass = getGenderAvatarToneClass(gender);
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

  const avatarSrc = getPersonAvatarUrl(projectId, person);
  const hasAvatar = Boolean(avatarSrc && failedAvatarUrl !== avatarSrc);
  const selfBoundPersonId = useSelfBoundPersonId();
  const isSelfBound = selfBoundPersonId === person.id;
  const isActive = Boolean(selected || data.isSelected);
  const effectiveBadge = isSelfBound ? '我' : rankBadge || (isAttachedSpouse ? '配' : undefined);

  return (
    <div
      role="group"
      tabIndex={0}
      data-testid={`horizontal-person-${person.id}`}
      data-self-bound={isSelfBound ? 'true' : undefined}
      data-highlighted={isLineageHighlighted ? 'true' : undefined}
      data-dimmed={isDimmed ? 'true' : undefined}
      aria-label={`${displayName}，${genderSrText}`}
      title={tooltipLines.join('\n')}
      onClick={(e) => {
        e.stopPropagation();
        onSelect?.(person.id);
      }}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(person.id);
        }
      }}
      className={cn(
        'group relative w-[260px] h-[44px] rounded-[var(--radius-md)] bg-card text-card-foreground flex items-stretch select-none outline-none cursor-pointer transition-[box-shadow,opacity] duration-[var(--motion-fast)] focus-visible:ring-[1.5px] focus-visible:ring-primary focus-visible:shadow-[var(--shadow-field-focus),var(--shadow-card-hover)]',
        isActive
          ? 'ring-[1.5px] ring-primary shadow-[var(--shadow-field-focus),var(--shadow-card-hover)]'
          : isSelfBound
            ? 'ring-2 ring-emerald-500/80 shadow-[var(--shadow-card-hover)]'
            : isLineageHighlighted
            ? 'ring-1 ring-primary/50 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]'
            : 'ring-1 ring-border/75 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]',
        isDimmed && 'opacity-45 hover:opacity-90'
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

      {/* 左下方连接锚点：大纲竖向干线（通往下一代子女与折线折叠节点） */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="children-out"
        style={{ left: 24 }}
        className="!w-2 !h-2 !opacity-0 pointer-events-none !bottom-0"
      />

      {/* 左侧 3px 性别语义色条 */}
      <div
        aria-hidden="true"
        className={cn(
          'w-[3px] shrink-0 rounded-l-[var(--radius-md)]',
          genderBarClass
        )}
      />

      {/* 纤薄单行卡片主体：28px 圆形头像 + 左侧姓名/徽标 + 右对齐生卒年份 */}
      <div className="flex items-center gap-2 min-w-0 flex-1 px-2.5">
        <div
          aria-hidden="true"
          className={cn(
            'w-7 h-7 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[12px] font-semibold',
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

        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <span className="text-[13.5px] font-semibold text-foreground leading-none truncate">
            {displayName}
          </span>
          {effectiveBadge && (
            <span
              className={cn(
                'inline-flex items-center px-1.5 py-0.5 rounded text-[10.5px] font-medium leading-none shrink-0',
                isFirstAncestor
                  ? 'bg-lineage-progenitor-bg text-lineage-progenitor-fg'
                  : 'bg-muted text-muted-foreground'
              )}
            >
              {effectiveBadge}
            </span>
          )}
        </div>

        <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums leading-none">
          {gregorianLifespan}
        </span>
      </div>
      {unexpandedParentCount > 0 && onExpandBranch && (
        <button
          type="button"
          data-no-print="true"
          data-testid={`expand-branch-up-${person.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onExpandBranch(person.id, 'up');
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          title="向上局部展开先辈"
          className="nodrag nopan nowheel absolute -left-[50px] top-1/2 -translate-y-1/2 z-30 h-[20px] px-1.5 rounded-full border border-border bg-card text-foreground text-[10.5px] font-medium shadow-sm hover:bg-accent cursor-pointer whitespace-nowrap print:hidden"
        >
          ← 上溯
        </button>
      )}
      {unexpandedChildCount > 0 && onExpandBranch && (
        <button
          type="button"
          data-no-print="true"
          data-testid={`expand-branch-down-${person.id}`}
          onClick={(e) => {
            e.stopPropagation();
            onExpandBranch(person.id, 'down');
          }}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
          title={`向下局部展开 ${unexpandedChildCount} 位子女`}
          className="nodrag nopan nowheel absolute -bottom-[11px] left-7 z-30 h-[20px] px-2 rounded-full border border-primary/40 bg-card text-primary text-[10.5px] font-medium shadow-sm hover:bg-primary/10 cursor-pointer whitespace-nowrap print:hidden"
        >
          + 展开 {unexpandedChildCount}
        </button>
      )}
    </div>
  );
});

HorizontalPersonNode.displayName = 'HorizontalPersonNode';

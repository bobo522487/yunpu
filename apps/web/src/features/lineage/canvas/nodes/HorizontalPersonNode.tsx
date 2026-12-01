import React, { memo, useEffect, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Minus, Plus } from 'lucide-react';
import { cn } from '../../../../lib/utils';
import { getPersonDateDisplay } from '../../../date-input';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
} from '../../utils/lineageTheme';
import { formatGivenName } from '../../utils/nameUtils';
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

  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [person.avatarUrl]);

  const isFemale = person.gender === 'female';
  const isUnknownGender = person.gender === 'unknown';
  const isDeceased = person.status === 'deceased';

  const effectiveSurname = isAttachedSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname.trim();

  const displayName = isAttachedSpouse
    ? [
        effectiveSurname && !person.name.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        person.name,
      ].join('') || '配偶'
    : (() => {
        const given = formatGivenName(person.name, effectiveSurname);
        if (effectiveSurname && given && !given.startsWith(effectiveSurname)) {
          return `${effectiveSurname}${given}`;
        }
        return given || effectiveSurname || '未命名';
      })();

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
  const hasAvatar = Boolean(avatarSrc && !imgError);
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
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect?.(person.id);
        }
      }}
      className={cn(
        'group relative w-[216px] h-[64px] rounded-lg bg-card text-card-foreground flex items-stretch select-none outline-none cursor-pointer transition-shadow duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:shadow-[var(--shadow-focus-halo),var(--shadow-card-hover)]',
        isActive
          ? 'ring-2 ring-ring shadow-[var(--shadow-focus-halo),var(--shadow-card-hover)]'
          : 'ring-1 ring-border/75 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]'
      )}
    >
      <span className="sr-only">{genderSrText}</span>

      {/* Left Handles: parent-in (for bloodline children) & spouse-in (for attached spouses) */}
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

      {/* Right Handle: horizontal spouse connector */}
      <Handle
        type="source"
        position={Position.Right}
        id="spouse-out"
        className="!w-2 !h-2 !opacity-0 pointer-events-none"
      />

      {/* Bottom-Left Handle: vertical outline stem to children */}
      <Handle
        type="source"
        position={Position.Bottom}
        id="children-out"
        style={{ left: 24 }}
        className="!w-2 !h-2 !opacity-0 pointer-events-none !bottom-0"
      />

      {/* Left-Edge Branch Collapse / Expand Switch */}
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

      {/* Left 4px Gender Stripe */}
      <div
        aria-hidden="true"
        className={cn('w-[4px] shrink-0 rounded-l-lg', genderBarClass)}
      />

      {/* Card Body: 40px Avatar + 2-Line Info */}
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
              onError={() => setImgError(true)}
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

import React, { memo, useEffect, useRef, useState } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { type PersonFlowNode } from '../types';
import { useSelfBoundPersonId } from '../SelfBoundPersonContext';
import { CollapseToggleButton } from './CollapseToggleButton';
import { resolvePersonCardName } from '../../utils/nameUtils';
import {
  formatPersonGregorianLifespan,
  getPersonAvatarUrl,
  getPersonDateDisplay,
  getPersonGender,
} from '../../utils/personDisplay';
import {
  getGenderAvatarToneClass,
  getGenderTopStripeClass,
} from '../../utils/lineageTheme';

const ADD_MENU_ITEM_CLASS =
  'w-full px-4 py-2.5 text-left text-[14px] font-medium leading-[1.35] text-popover-foreground hover:bg-[var(--surface-hover)] active:bg-[var(--surface-active)] focus-visible:outline-none focus-visible:bg-[var(--surface-active)] focus-visible:text-primary whitespace-nowrap cursor-pointer transition-colors';

const FirstAncestorBadgeIcon: React.FC = () => (
  <svg
    viewBox="0 0 20 20"
    className="w-[14px] h-[14px] text-lineage-progenitor-fg"
    fill="currentColor"
    aria-hidden="true"
  >
    {/* Person silhouette + star accent matching FamilySearch first-ancestor badge */}
    <circle cx="8" cy="6" r="2.6" />
    <path d="M3 15.5c0-2.6 2.2-4.3 5-4.3s5 1.7 5 4.3v.7H3v-.7z" />
    <path d="M15.2 4.2l.75 1.55 1.7.25-1.23 1.2.29 1.7-1.51-.8-1.51.8.29-1.7-1.23-1.2 1.7-.25.75-1.55z" />
  </svg>
);

export const PersonNode: React.FC<NodeProps<PersonFlowNode>> = memo(
  ({ data, selected }) => {
    const {
      person,
      projectId,
      isAttachedSpouse = false,
      clanSurname = '',
      isFirstAncestor = false,
      isAddMenuOpen = false,
      isLineageHighlighted = false,
      isDimmed = false,
      hasExpandable = false,
      isCollapsed = false,
      childrenCount = 0,
      onSelect,
      onAddChild,
      onAddSibling,
      onAddSpouse,
      onToggleAddMenu,
      onToggleCollapse,
      unexpandedParentCount = 0,
      unexpandedChildCount = 0,
      onExpandBranch,
    } = data;

    const selfBoundPersonId = useSelfBoundPersonId();
    const isSelfBound = selfBoundPersonId === person.id;
    const menuContainerRef = useRef<HTMLDivElement | null>(null);
    const [imgError, setImgError] = useState(false);
    const avatarSrc = getPersonAvatarUrl(projectId, person);

    useEffect(() => {
      setImgError(false);
    }, [avatarSrc]);

    useEffect(() => {
      if (!isAddMenuOpen) return;
      const handlePointerDown = (e: PointerEvent) => {
        if (
          menuContainerRef.current &&
          !menuContainerRef.current.contains(e.target as Node)
        ) {
          onToggleAddMenu?.(null);
        }
      };
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          onToggleAddMenu?.(null);
        }
      };
      document.addEventListener('pointerdown', handlePointerDown);
      document.addEventListener('keydown', handleKeyDown);
      return () => {
        document.removeEventListener('pointerdown', handlePointerDown);
        document.removeEventListener('keydown', handleKeyDown);
      };
    }, [isAddMenuOpen, onToggleAddMenu]);

    const gender = getPersonGender(person);
    const isFemale = gender === 'female';
    const isUnknownGender = gender === 'unknown';
    const isSpouseNode = isAttachedSpouse;
    const isDeceased = !person.isLiving;

    const { displayName } = resolvePersonCardName(
      person,
      isSpouseNode,
      clanSurname
    );

    const avatarToneClass = getGenderAvatarToneClass(gender);

    const rawBirthText = getPersonDateDisplay(person, 'birth').trim();
    const rawDeathText = getPersonDateDisplay(person, 'death').trim();
    const gregorianLifespan = formatPersonGregorianLifespan(person);

    const topStripeClass = getGenderTopStripeClass(gender);

    const genderSrText = isFemale ? '女' : isUnknownGender ? '性别不详' : '男';

    const tooltipLines = [
      displayName,
      rawBirthText ? `生：${rawBirthText}` : '',
      rawDeathText ? `卒：${rawDeathText}` : isDeceased ? '歿' : '存',
    ].filter(Boolean);

    const hasAvatar = Boolean(avatarSrc && !imgError);

    return (
      <div
        role="group"
        tabIndex={0}
        aria-label={`${displayName}，${genderSrText}`}
        title={tooltipLines.join('\n')}
        onClick={(e) => {
          e.stopPropagation();
          if (isAddMenuOpen) {
            onToggleAddMenu?.(null);
          }
          onSelect?.(person.id);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelect?.(person.id);
          }
        }}
        data-self-bound={isSelfBound ? 'true' : undefined}
        data-highlighted={isLineageHighlighted ? 'true' : undefined}
        data-dimmed={isDimmed ? 'true' : undefined}
        className={`group relative w-[132px] h-[196px] rounded-[var(--radius-md)] border-t-[4px] ${topStripeClass} bg-card text-card-foreground flex flex-col items-center select-none outline-none transition-[box-shadow,opacity] duration-150 focus-visible:ring-[1.5px] focus-visible:ring-primary focus-visible:shadow-[var(--shadow-field-focus),var(--shadow-card-hover)] ${
          selected || data.isSelected
            ? 'ring-[1.5px] ring-primary shadow-[var(--shadow-field-focus),var(--shadow-card-hover)]'
            : isSelfBound
              ? 'ring-2 ring-emerald-500/80 shadow-[var(--shadow-card-hover)]'
              : isLineageHighlighted
              ? 'ring-1 ring-primary/50 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]'
              : 'ring-1 ring-border/75 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)]'
        } ${isDimmed ? 'opacity-45 hover:opacity-90' : ''}`}
      >
        <span className="sr-only">{genderSrText}</span>

        {/* Top Target Handle (Incoming parent bloodline) */}
        <Handle
          type="target"
          position={Position.Top}
          id="parent-in"
          className="!w-2 !h-2 !opacity-0 pointer-events-none !top-0"
        />

        {/* Bottom Handles (Outgoing child stem & childless couple bracket) */}
        <Handle
          type="source"
          position={Position.Bottom}
          id="child-out"
          className="!w-2 !h-2 !opacity-0 pointer-events-none !bottom-0"
        />
        <Handle
          type="target"
          position={Position.Bottom}
          id="spouse-bottom-in"
          className="!w-2 !h-2 !opacity-0 pointer-events-none !bottom-0"
        />

        {/* Top-Left Self Bound Badge (ADR-0077) */}
        {isSelfBound && (
          <div
            className="absolute top-[9px] left-[9px] px-1.5 h-[20px] rounded-full bg-emerald-600 text-white text-[11px] font-semibold flex items-center justify-center pointer-events-none z-20 shadow-sm"
            title="已绑定为我"
          >
            我
          </div>
        )}

        {/* Top-Left First Ancestor Badge */}
        {isFirstAncestor && !isSelfBound && (
          <div
            className="absolute top-[9px] left-[9px] w-[22.5px] h-[22.5px] rounded-full bg-lineage-progenitor-bg flex items-center justify-center pointer-events-none z-10"
            title="开基始祖"
          >
            <FirstAncestorBadgeIcon />
          </div>
        )}

        {/* Top-Right Persistent '+' Add Relative Button + Popover Menu */}
        {Boolean(onAddSpouse || onAddChild || onAddSibling) && (
        <div
          ref={menuContainerRef}
          className="nodrag nopan nowheel absolute top-[3px] right-[3px] z-30"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label={`为${displayName}加入亲属`}
            aria-haspopup="menu"
            aria-expanded={isAddMenuOpen}
            title="加入亲属"
            onClick={(e) => {
              e.stopPropagation();
              onToggleAddMenu?.(isAddMenuOpen ? null : person.id);
            }}
            className={`w-[32px] h-[32px] rounded-full flex items-center justify-center transition-[color,background-color,opacity] duration-150 cursor-pointer outline-none focus-visible:opacity-100 focus-visible:ring-1 focus-visible:ring-primary focus-visible:shadow-[var(--shadow-field-focus)] ${
              isAddMenuOpen
                ? 'opacity-100 bg-[var(--surface-active)] text-primary'
                : selected || data.isSelected
                  ? 'opacity-90 text-muted-foreground hover:bg-[var(--surface-active)] hover:text-primary'
                  : 'opacity-35 group-hover:opacity-100 text-muted-foreground hover:bg-[var(--surface-active)] hover:text-primary'
            }`}
          >
            <Plus size={19} strokeWidth={2} />
          </button>

          {isAddMenuOpen && (
            <div
              role="dialog"
              aria-modal="false"
              aria-label={`为${displayName}加入亲属`}
              className="absolute top-[38px] right-0 min-w-[112px] rounded-[var(--radius-lg)] overflow-hidden bg-popover border border-border shadow-[var(--shadow-popover)] z-50"
            >
              <ul role="menu" className="py-1.5 m-0 list-none">
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    aria-disabled="false"
                    onClick={() => {
                      onToggleAddMenu?.(null);
                      onAddSpouse?.(person.id);
                    }}
                    className={ADD_MENU_ITEM_CLASS}
                  >
                    加入配偶
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    aria-disabled="false"
                    onClick={() => {
                      onToggleAddMenu?.(null);
                      onAddChild?.(person.id, 'male');
                    }}
                    className={ADD_MENU_ITEM_CLASS}
                  >
                    加入儿子
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    aria-disabled="false"
                    onClick={() => {
                      onToggleAddMenu?.(null);
                      onAddChild?.(person.id, 'female');
                    }}
                    className={ADD_MENU_ITEM_CLASS}
                  >
                    加入女儿
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    aria-disabled="false"
                    onClick={() => {
                      onToggleAddMenu?.(null);
                      onAddSibling?.(person.id, 'male');
                    }}
                    className={ADD_MENU_ITEM_CLASS}
                  >
                    加入兄弟
                  </button>
                </li>
                <li role="none">
                  <button
                    type="button"
                    role="menuitem"
                    aria-disabled="false"
                    onClick={() => {
                      onToggleAddMenu?.(null);
                      onAddSibling?.(person.id, 'female');
                    }}
                    className={ADD_MENU_ITEM_CLASS}
                  >
                    加入姐妹
                  </button>
                </li>
              </ul>
            </div>
          )}
        </div>
        )}

        {/* 主体内容区：统一为圆形头像 + 横排姓名 */}
        <div className="flex-1 w-full min-h-0 flex flex-col items-center justify-start overflow-hidden px-[10px] pt-[26px] pb-[4px] pointer-events-none">
          <div
            aria-hidden="true"
            className={`w-[64px] h-[64px] rounded-full overflow-hidden border flex items-center justify-center shrink-0 select-none ${
              hasAvatar
                ? 'border-border bg-[var(--surface-subtle)]'
                : `${avatarToneClass} text-[22px] font-bold`
            }`}
          >
            {hasAvatar ? (
              <img
                src={avatarSrc}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <span>{displayName ? displayName.slice(0, 1) : '族'}</span>
            )}
          </div>

          <div className="mt-[8px] w-full text-[15px] leading-[1.25] font-medium text-card-foreground text-center line-clamp-2 break-words">
            {displayName}
          </div>
        </div>

        {/* 底部统一对齐区：公历生殁年份（ADR-0071：竖排卡片不展示拼音行） */}
        <div className="w-full shrink-0 px-[10px] pb-[18px] flex flex-col items-center pointer-events-none">
          <div className="w-full text-[12px] leading-[1.3] text-muted-foreground tabular-nums text-center truncate">
            {gregorianLifespan}
          </div>
        </div>

        {/* 窗口边界局部连续展开触发器（ADR-0081） */}
        {unexpandedParentCount > 0 && onExpandBranch && (
          <div
            data-no-print="true"
            className="nodrag nopan nowheel absolute -top-[12px] left-1/2 -translate-x-1/2 z-30 print:hidden"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              data-testid={`expand-branch-up-${person.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onExpandBranch(person.id, 'up');
              }}
              title="向上局部展开先辈"
              className="h-[22px] px-2 rounded-full border border-border bg-card text-foreground text-[11px] font-medium shadow-sm hover:bg-accent cursor-pointer whitespace-nowrap"
            >
              ↑ 上溯
            </button>
          </div>
        )}
        {unexpandedChildCount > 0 && onExpandBranch && (
          <div
            data-no-print="true"
            className={`nodrag nopan nowheel absolute -bottom-[12px] z-30 print:hidden ${
              hasExpandable ? 'right-1' : 'left-1/2 -translate-x-1/2'
            }`}
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              data-testid={`expand-branch-down-${person.id}`}
              onClick={(e) => {
                e.stopPropagation();
                onExpandBranch(person.id, 'down');
              }}
              title={`向下局部展开 ${unexpandedChildCount} 位子女`}
              className="h-[22px] px-2 rounded-full border border-primary/40 bg-primary/10 text-primary text-[11px] font-medium shadow-sm hover:bg-primary/20 cursor-pointer whitespace-nowrap"
            >
              + 展开 {unexpandedChildCount}
            </button>
          </div>
        )}

        {/* 底部居中折叠/展开按钮（与横向图语义 100% 对齐，展开与折叠原地不动） */}
        {hasExpandable && (
          <div
            data-no-print="true"
            className="nodrag nopan nowheel absolute -bottom-[12px] left-1/2 -translate-x-1/2 z-30 print:hidden"
            onClick={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
          >
            <CollapseToggleButton
              size="sm"
              isCollapsed={isCollapsed}
              actionLabel={
                isCollapsed
                  ? `显示${displayName}的后代`
                  : `隐藏${displayName}的后代`
              }
              count={childrenCount}
              testId={`expand-down-arrow-${person.id}`}
              onToggle={() => onToggleCollapse?.(person.id)}
            />
          </div>
        )}
      </div>
    );
  }
);

PersonNode.displayName = 'PersonNode';

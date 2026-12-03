import React, { useState } from 'react';
import { ChevronDown, ChevronUp, User } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type {
  FamilyMemberDisplayItem,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
} from '../utils/lineageTheme';

const DEFAULT_VISIBLE_CHILDREN = 4;

// 紧凑三级大纲树几何常量（与横向谱系图 44px 纤薄卡与 6px 圆角连线风格一致，适配抽屉宽度）
const CARD_H = 44;
const ROW_GAP = 8;
const ROW_STEP = CARD_H + ROW_GAP; // 52px
const INDENT_STEP = 16; // Level 0 = 0px, Level 1 = 16px, Level 2 = 32px
const TRUNK_OFFSET = 8; // 垂直干线位于父级左缘右侧 8px，经 6px 圆角平滑接入子级左缘
const CORNER_R = 6;
const OVERFLOW_BTN_H = 30;

export interface PersonFamilySectionProps {
  model: PersonFamilyModel;
  isWide?: boolean;
  onSelectPerson?: (personId: string) => void;
}

const MemberAvatar: React.FC<{
  avatarUrl?: string;
  displayName: string;
  gender: 'male' | 'female' | 'unknown';
}> = ({ avatarUrl, displayName, gender }) => {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const toneClass = getGenderAvatarToneClass(gender);
  const src = avatarUrl?.trim();
  const hasAvatar = Boolean(src && failedSrc !== src);

  return (
    <div
      aria-hidden="true"
      className={cn(
        'w-7 h-7 rounded-full overflow-hidden border flex items-center justify-center shrink-0 text-[12px] font-semibold select-none',
        toneClass,
      )}
    >
      {hasAvatar ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src ?? null)}
          className="w-full h-full object-cover"
        />
      ) : displayName ? (
        <span>{displayName.slice(0, 1)}</span>
      ) : (
        <User size={14} />
      )}
    </div>
  );
};

interface FamilyMemberCardProps {
  item: FamilyMemberDisplayItem;
  onSelect?: (personId: string) => void;
}

/**
 * 人物纤薄单行卡片（ADR-0051）：
 * 100% 复刻横向谱系图 HorizontalPersonNode 视觉语言（44px 高、3px 左侧性别色条、28px 头像、右对齐生卒年），
 * 宽度自适应抽屉单栏/双栏列宽，当前焦点人物采用与画布选中态一致的 primary 边框高亮。
 */
const FamilyMemberCard: React.FC<FamilyMemberCardProps> = ({
  item,
  onSelect,
}) => {
  const canNavigate = Boolean(onSelect && !item.isFocus);
  const genderBarClass = getGenderBarClass(item.gender);

  const cardInner = (
    <>
      <div
        aria-hidden="true"
        className={cn(
          'w-[3px] shrink-0 rounded-l-[var(--radius-md)]',
          genderBarClass,
        )}
      />
      <div className="flex items-center gap-2 min-w-0 flex-1 px-2.5">
        <MemberAvatar
          avatarUrl={item.avatarUrl}
          displayName={item.displayName}
          gender={item.gender}
        />
        <div className="flex items-center gap-1.5 min-w-0 flex-1 text-left">
          <span
            className={cn(
              'text-[13.5px] font-semibold leading-none truncate transition-colors duration-[var(--motion-fast)]',
              item.isFocus
                ? 'text-foreground'
                : 'text-foreground group-hover:text-primary',
            )}
          >
            {item.displayName}
          </span>
          <span className="sr-only">{item.genderLabel}</span>
          {item.badges.map((badge) => (
            <span
              key={badge}
              className="inline-flex items-center px-1.5 py-0.5 rounded bg-muted text-[10.5px] font-medium text-muted-foreground leading-none shrink-0"
            >
              {badge}
            </span>
          ))}
        </div>
        {item.lifespan && (
          <span className="shrink-0 text-[11.5px] text-muted-foreground tabular-nums leading-none">
            {item.lifespan}
          </span>
        )}
      </div>
    </>
  );

  if (canNavigate) {
    return (
      <button
        type="button"
        data-testid={`family-member-${item.personId}`}
        onClick={() => onSelect?.(item.personId)}
        className="group relative w-full h-[44px] rounded-[var(--radius-md)] bg-card text-card-foreground flex items-stretch select-none outline-none ring-1 ring-border/75 shadow-[var(--shadow-card)] hover:shadow-[var(--shadow-card-hover)] hover:ring-primary/40 transition-[box-shadow,border-color] duration-[var(--motion-fast)] cursor-pointer focus-visible:ring-2 focus-visible:ring-ring"
      >
        {cardInner}
      </button>
    );
  }

  return (
    <div
      data-testid={item.isFocus ? 'focusPersonHighlight' : 'family-member'}
      className={cn(
        'relative w-full h-[44px] rounded-[var(--radius-md)] bg-card text-card-foreground flex items-stretch select-none',
        item.isFocus
          ? 'ring-[1.5px] ring-primary shadow-[var(--shadow-field-focus),var(--shadow-card-hover)]'
          : 'ring-1 ring-border/75 shadow-[var(--shadow-card)]',
      )}
    >
      {cardInner}
    </div>
  );
};

interface FamilyUnitBlockProps {
  unitLabel?: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  childrenItems: FamilyMemberDisplayItem[];
  showAllChildren: boolean;
  onToggleShowAllChildren: () => void;
  onSelectPerson?: (personId: string) => void;
}

const FamilyUnitBlock: React.FC<FamilyUnitBlockProps> = ({
  unitLabel,
  topItem,
  bottomItem,
  childrenItems,
  showAllChildren,
  onToggleShowAllChildren,
  onSelectPerson,
}) => {
  const hasOverflow = childrenItems.length > DEFAULT_VISIBLE_CHILDREN;
  const visibleChildren =
    hasOverflow && !showAllChildren
      ? childrenItems.slice(0, DEFAULT_VISIBLE_CHILDREN)
      : childrenItems;
  const hiddenCount = childrenItems.length - visibleChildren.length;

  const hasSpouse = Boolean(bottomItem);
  const spouseY = ROW_STEP; // 52px
  const firstChildY = hasSpouse ? ROW_STEP * 2 : ROW_STEP;
  const childIndentPx = hasSpouse ? INDENT_STEP * 2 : INDENT_STEP;
  const childTrunkX = (hasSpouse ? INDENT_STEP : 0) + TRUNK_OFFSET;
  const childParentBottomY = hasSpouse ? spouseY + CARD_H : CARD_H;

  const totalHeight =
    (hasSpouse ? ROW_STEP : 0) +
    CARD_H +
    visibleChildren.length * ROW_STEP +
    (hasOverflow ? ROW_GAP + OVERFLOW_BTN_H : 0);

  const lastChildMidY =
    visibleChildren.length > 0
      ? firstChildY + (visibleChildren.length - 1) * ROW_STEP + CARD_H / 2
      : 0;
  const overflowBtnMidY = hasOverflow
    ? firstChildY + visibleChildren.length * ROW_STEP + OVERFLOW_BTN_H / 2
    : 0;

  return (
    <div data-testid="family-unit-card" className="min-w-0">
      {unitLabel && (
        <div
          data-testid="family-unit-label"
          className="text-[12px] font-medium text-muted-foreground mb-1.5"
        >
          {unitLabel}
        </div>
      )}

      <div className="relative min-w-0">
        {/* 与横向谱系图同款的 1.5px 实线 + 6px 微圆角大纲树连线 */}
        {(hasSpouse || visibleChildren.length > 0) && (
          <svg
            aria-hidden="true"
            data-testid="family-tree-connectors"
            width={childIndentPx + 2}
            height={totalHeight}
            viewBox={`0 0 ${childIndentPx + 2} ${totalHeight}`}
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
          >
            {/* 第 1 层（主脉/父亲） → 第 2 层（配偶/母亲） */}
            {hasSpouse && (
              <path
                d={`M ${TRUNK_OFFSET} ${CARD_H} L ${TRUNK_OFFSET} ${spouseY + CARD_H / 2 - CORNER_R} Q ${TRUNK_OFFSET} ${spouseY + CARD_H / 2} ${TRUNK_OFFSET + CORNER_R} ${spouseY + CARD_H / 2} L ${INDENT_STEP} ${spouseY + CARD_H / 2}`}
                fill="none"
                stroke="var(--lineage-edge, var(--border-strong))"
                strokeWidth={1.5}
                strokeLinecap="round"
              />
            )}

            {/* 配偶（或单亲主脉） → 子女列表主干与各分支 */}
            {visibleChildren.length > 0 && (
              <>
                <path
                  d={`M ${childTrunkX} ${childParentBottomY} L ${childTrunkX} ${lastChildMidY - CORNER_R}`}
                  fill="none"
                  stroke="var(--lineage-edge, var(--border-strong))"
                  strokeWidth={1.5}
                  strokeLinecap="round"
                />
                {visibleChildren.map((child, idx) => {
                  const midY = firstChildY + idx * ROW_STEP + CARD_H / 2;
                  return (
                    <path
                      key={child.key}
                      d={`M ${childTrunkX} ${midY - CORNER_R} Q ${childTrunkX} ${midY} ${childTrunkX + CORNER_R} ${midY} L ${childIndentPx} ${midY}`}
                      fill="none"
                      stroke="var(--lineage-edge, var(--border-strong))"
                      strokeWidth={1.5}
                      strokeLinecap="round"
                    />
                  );
                })}
              </>
            )}

            {/* 超过 4 人时的展开/收起按钮柔和虚线接驳 */}
            {hasOverflow && (
              <path
                d={`M ${childTrunkX} ${lastChildMidY - CORNER_R} L ${childTrunkX} ${overflowBtnMidY - CORNER_R} Q ${childTrunkX} ${overflowBtnMidY} ${childTrunkX + CORNER_R} ${overflowBtnMidY} L ${childIndentPx} ${overflowBtnMidY}`}
                fill="none"
                stroke="var(--lineage-edge, var(--border-strong))"
                strokeWidth={1.25}
                strokeDasharray="3 3"
                opacity={0.75}
              />
            )}
          </svg>
        )}

        {/* 上代：主脉（0px 缩进）与配偶（16px 缩进） */}
        <ul data-testid="couple-persons" className="space-y-2">
          <li>
            <FamilyMemberCard item={topItem} onSelect={onSelectPerson} />
          </li>
          {bottomItem && (
            <li style={{ paddingLeft: INDENT_STEP }}>
              <FamilyMemberCard item={bottomItem} onSelect={onSelectPerson} />
            </li>
          )}
        </ul>

        {/* 下代：子女 / 兄弟姐妹（无中间小标题截断，连线一气呵成） */}
        {visibleChildren.length > 0 && (
          <ol
            data-testid="children-person-list"
            className="mt-2 space-y-2"
            style={{ paddingLeft: childIndentPx }}
          >
            {visibleChildren.map((child) => (
              <li key={child.key} data-testid="child-person">
                <FamilyMemberCard item={child} onSelect={onSelectPerson} />
              </li>
            ))}
          </ol>
        )}

        {hasOverflow && (
          <div className="mt-2" style={{ paddingLeft: childIndentPx }}>
            <button
              type="button"
              data-testid="children-overflow-button"
              aria-expanded={showAllChildren}
              onClick={onToggleShowAllChildren}
              className="h-[30px] inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-dashed border-border/80 bg-card/80 px-2.5 text-[12px] font-medium text-muted-foreground hover:text-primary hover:border-primary/50 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {showAllChildren ? (
                <>
                  <ChevronUp size={13} aria-hidden="true" />
                  <span>收起</span>
                </>
              ) : (
                <>
                  <ChevronDown size={13} aria-hidden="true" />
                  <span>展开其余 {hiddenCount} 人</span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export const PersonFamilySection: React.FC<PersonFamilySectionProps> = ({
  model,
  isWide = false,
  onSelectPerson,
}) => {
  const [expandedOverflowUnits, setExpandedOverflowUnits] = useState<
    Record<string, boolean>
  >({});

  if (!model.hasAnyFamily) {
    return null;
  }

  const toggleShowAllChildren = (unitKey: string) => {
    setExpandedOverflowUnits((prev) => ({
      ...prev,
      [unitKey]: !prev[unitKey],
    }));
  };

  const showTwoColumns =
    isWide && model.hasSpouseOrChildren && model.hasParentsOrSiblings;

  const parentUnits =
    model.parentUnits.length > 0
      ? model.parentUnits
      : model.parentUnit
        ? [model.parentUnit]
        : [];

  return (
    <div
      data-testid="person-family-grid"
      className={cn(
        'grid gap-5',
        showTwoColumns ? 'grid-cols-2 items-start' : 'grid-cols-1',
      )}
    >
      {model.hasSpouseOrChildren && (
        <div
          data-testid="family-group-spouses-children"
          className="min-w-0"
        >
          <div className="text-[14px] font-semibold text-foreground mb-2.5">
            配偶与子女
          </div>
          <div className="space-y-4">
            {model.coupleUnits.map((unit) => (
              <FamilyUnitBlock
                key={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                showAllChildren={Boolean(expandedOverflowUnits[unit.key])}
                onToggleShowAllChildren={() => toggleShowAllChildren(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}

      {model.hasParentsOrSiblings && (
        <div
          data-testid="family-group-parents-siblings"
          className="min-w-0"
        >
          <div className="text-[14px] font-semibold text-foreground mb-2.5">
            父母与兄弟姐妹
          </div>
          <div className="space-y-4">
            {parentUnits.map((unit) => (
              <FamilyUnitBlock
                key={unit.key}
                unitLabel={unit.unitLabel}
                topItem={unit.topItem}
                bottomItem={unit.bottomItem}
                childrenItems={unit.children}
                showAllChildren={Boolean(expandedOverflowUnits[unit.key])}
                onToggleShowAllChildren={() => toggleShowAllChildren(unit.key)}
                onSelectPerson={onSelectPerson}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

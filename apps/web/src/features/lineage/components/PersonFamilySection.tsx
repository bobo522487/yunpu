import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, User } from 'lucide-react';
import { cn } from '../../../lib/utils';
import { CollapseToggleButton } from '../canvas/nodes/CollapseToggleButton';
import type {
  FamilyMemberDisplayItem,
  FamilyUnitModel,
  PersonFamilyModel,
} from '../domain/personFamilyModel';
import {
  getGenderAvatarToneClass,
  getGenderBarClass,
} from '../utils/lineageTheme';

const DEFAULT_VISIBLE_CHILDREN = 4;

// 与横向谱系图完全一致的 44px 卡片 + 90° 直角折线 + 24px 折叠按钮几何常量（仅收紧水平缩进适配抽屉）
const CARD_H = 44;
const ROW_GAP = 8;
const ROW_STEP = CARD_H + ROW_GAP; // 52px
const INDENT_STEP = 32; // L0 = 0px, L1 = 32px, L2 = 64px
const TRUNK_OFFSET = 14; // 垂直干线位于父卡片左缘右侧 14px，配偶折叠按钮居中于干线交叉点
const COLLAPSE_SIZE = 24;
const OVERFLOW_BTN_H = 30;

export interface PersonFamilySectionProps {
  model: PersonFamilyModel;
  isWide?: boolean;
  readOnly?: boolean;
  onSelectPerson?: (personId: string) => void;
  onEditRelation?: (item: FamilyMemberDisplayItem) => void;
}

interface MergedSpouseBranch {
  key: string;
  spouse: FamilyMemberDisplayItem;
  children: FamilyMemberDisplayItem[];
}

interface MergedFamilyTree {
  key: string;
  unitLabel?: string;
  rootItem: FamilyMemberDisplayItem;
  spouseBranches: MergedSpouseBranch[];
  unassignedChildren: FamilyMemberDisplayItem[];
}

/**
 * 将共享同一主脉父辈与同一家庭标签（unitLabel）的多个夫妻单元合并为单棵多配偶大纲树：
 * 主脉本人仅渲染 1 次，干线依次直连全部配偶与生母不详子女，不同家庭类型（如养父母）保持独立。
 */
function mergeFamilyUnitsToTrees(units: FamilyUnitModel[]): MergedFamilyTree[] {
  const trees: MergedFamilyTree[] = [];
  const treeMap = new Map<string, MergedFamilyTree>();

  for (const unit of units) {
    const mergeKey = `${unit.topItem.personId}::${unit.unitLabel ?? ''}`;
    let tree = treeMap.get(mergeKey);
    if (!tree) {
      tree = {
        key: unit.key,
        unitLabel: unit.unitLabel,
        rootItem: unit.topItem,
        spouseBranches: [],
        unassignedChildren: [],
      };
      treeMap.set(mergeKey, tree);
      trees.push(tree);
    }

    if (unit.bottomItem) {
      const existingSpouse = tree.spouseBranches.find(
        (b) => b.spouse.personId === unit.bottomItem!.personId,
      );
      if (existingSpouse) {
        const seenChildIds = new Set(
          existingSpouse.children.map((c) => c.personId),
        );
        for (const child of unit.children) {
          if (!seenChildIds.has(child.personId)) {
            existingSpouse.children.push(child);
            seenChildIds.add(child.personId);
          }
        }
      } else {
        tree.spouseBranches.push({
          key: `${tree.key}::${unit.bottomItem.personId}`,
          spouse: unit.bottomItem,
          children: [...unit.children],
        });
      }
    } else if (unit.children.length > 0) {
      const seenChildIds = new Set(
        tree.unassignedChildren.map((c) => c.personId),
      );
      for (const child of unit.children) {
        if (!seenChildIds.has(child.personId)) {
          tree.unassignedChildren.push(child);
          seenChildIds.add(child.personId);
        }
      }
    }
  }

  return trees;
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
  isAttachedSpouse?: boolean;
  readOnly?: boolean;
  onSelect?: (personId: string) => void;
  onEditRelation?: (item: FamilyMemberDisplayItem) => void;
}

/**
 * 人物纤薄单行卡片（ADR-0051 / ADR-0087）：
 * - 配偶 / 父母 / 子女（携带 relationMeta）：编辑态点击弹窗修改关系，只读态点击切换人物；
 * - 兄弟姐妹（无直连关系记录）与本人：静态不可点击。
 */
const FamilyMemberCard: React.FC<FamilyMemberCardProps> = ({
  item,
  isAttachedSpouse = false,
  readOnly = false,
  onSelect,
  onEditRelation,
}) => {
  const hasDirectRelation = Boolean(item.relationMeta && !item.isFocus);
  const canEditRelation = Boolean(hasDirectRelation && !readOnly && onEditRelation);
  const canNavigate = Boolean(hasDirectRelation && readOnly && onSelect);
  const isInteractive = canEditRelation || canNavigate;
  const genderBarClass = getGenderBarClass(item.gender);
  const displayBadges =
    item.badges.length > 0
      ? item.badges
      : isAttachedSpouse
        ? ['配']
        : [];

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
              isInteractive
                ? 'text-foreground group-hover:text-primary'
                : 'text-foreground',
            )}
          >
            {item.displayName}
          </span>
          <span className="sr-only">{item.genderLabel}</span>
          {displayBadges.map((badge) => (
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

  if (isInteractive) {
    return (
      <button
        type="button"
        data-testid={`family-member-${item.personId}`}
        aria-haspopup={canEditRelation ? 'dialog' : undefined}
        aria-label={
          canEditRelation
            ? `编辑与${item.displayName}的关系`
            : `查看${item.displayName}`
        }
        onClick={() => {
          if (canEditRelation) {
            onEditRelation?.(item);
          } else {
            onSelect?.(item.personId);
          }
        }}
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

interface SvgLineSegment {
  key: string;
  d: string;
  dashed?: boolean;
}

interface TreeCollapseButtonSpec {
  key: string;
  personId: string;
  personName: string;
  isCollapsed: boolean;
  count: number;
  centerX: number;
  centerY: number;
  onToggle: () => void;
}

interface FamilyTreeBlockProps {
  tree: MergedFamilyTree;
  collapsedBranches: Record<string, boolean>;
  onToggleBranchCollapse: (branchKey: string) => void;
  expandedOverflowBranches: Record<string, boolean>;
  onToggleOverflow: (branchKey: string) => void;
  readOnly?: boolean;
  onSelectPerson?: (personId: string) => void;
  onEditRelation?: (item: FamilyMemberDisplayItem) => void;
}

const FamilyTreeBlock: React.FC<FamilyTreeBlockProps> = ({
  tree,
  collapsedBranches,
  onToggleBranchCollapse,
  expandedOverflowBranches,
  onToggleOverflow,
  readOnly = false,
  onSelectPerson,
  onEditRelation,
}) => {
  const l0X = 0;
  const l1X = l0X + INDENT_STEP;
  const l2X = l1X + INDENT_STEP;
  const rootTrunkX = l0X + TRUNK_OFFSET;
  const spouseTrunkX = l1X + TRUNK_OFFSET;

  // 逐行计算每个可见节点的精确 Y 坐标、90° 直角连线路径与折叠按钮坐标
  let cursorY = 0;
  const lines: SvgLineSegment[] = [];
  const collapseButtons: TreeCollapseButtonSpec[] = [];

  // Row 0: 根节点（本人 / 父亲主节点不展示折叠按钮，左缘顶格对齐）
  const rootY = cursorY;
  cursorY += ROW_STEP;

  interface RenderedSpouseSection {
    branch: MergedSpouseBranch;
    isCollapsed: boolean;
    visibleChildren: FamilyMemberDisplayItem[];
    hasOverflow: boolean;
    showAll: boolean;
    hiddenCount: number;
  }

  const renderedSpouses: RenderedSpouseSection[] = [];
  let visibleUnassigned: FamilyMemberDisplayItem[] = [];
  let unassignedHasOverflow = false;
  let unassignedShowAll = false;
  let unassignedHiddenCount = 0;

  {
    let lastRootTargetMidY: number | null = null;

    // 1. 依附配偶分支（每位配偶缩进至 L1，其所出子女缩进至 L2）
    for (const branch of tree.spouseBranches) {
      const spY = cursorY;
      const spMidY = spY + CARD_H / 2;
      cursorY += ROW_STEP;
      lastRootTargetMidY = spMidY;

      lines.push({
        key: `sp-arm-${branch.key}`,
        d: `M ${rootTrunkX} ${spMidY} L ${l1X} ${spMidY}`,
      });

      const spHasChildren = branch.children.length > 0;
      const spIsCollapsed =
        spHasChildren && Boolean(collapsedBranches[branch.key]);

      if (spHasChildren) {
        collapseButtons.push({
          key: branch.key,
          personId: branch.spouse.personId,
          personName: branch.spouse.displayName,
          isCollapsed: spIsCollapsed,
          count: branch.children.length,
          centerX: rootTrunkX,
          centerY: spMidY,
          onToggle: () => onToggleBranchCollapse(branch.key),
        });
      }

      const showAll = Boolean(expandedOverflowBranches[branch.key]);
      const hasOverflow =
        !spIsCollapsed && branch.children.length > DEFAULT_VISIBLE_CHILDREN;
      const visibleChildren = spIsCollapsed
        ? []
        : hasOverflow && !showAll
          ? branch.children.slice(0, DEFAULT_VISIBLE_CHILDREN)
          : branch.children;
      const hiddenCount = branch.children.length - visibleChildren.length;

      if (visibleChildren.length > 0) {
        let lastChildMidY = spY + CARD_H;
        for (const child of visibleChildren) {
          const cY = cursorY;
          const cMidY = cY + CARD_H / 2;
          cursorY += ROW_STEP;
          lastChildMidY = cMidY;
          lines.push({
            key: `child-arm-${branch.key}-${child.key}`,
            d: `M ${spouseTrunkX} ${cMidY} L ${l2X} ${cMidY}`,
          });
        }
        lines.push({
          key: `sp-trunk-${branch.key}`,
          d: `M ${spouseTrunkX} ${spY + CARD_H} L ${spouseTrunkX} ${lastChildMidY}`,
        });

        if (hasOverflow) {
          const btnY = cursorY;
          const btnMidY = btnY + OVERFLOW_BTN_H / 2;
          cursorY += OVERFLOW_BTN_H + ROW_GAP;
          lines.push({
            key: `sp-overflow-${branch.key}`,
            d: `M ${spouseTrunkX} ${lastChildMidY} L ${spouseTrunkX} ${btnMidY} L ${l2X} ${btnMidY}`,
            dashed: true,
          });
        }
      }

      renderedSpouses.push({
        branch,
        isCollapsed: spIsCollapsed,
        visibleChildren,
        hasOverflow,
        showAll,
        hiddenCount,
      });
    }

    // 2. 生母不详子女（直接挂在主脉干线下，缩进至 L1）
    if (tree.unassignedChildren.length > 0) {
      const unassignedKey = `${tree.key}::unassigned`;
      unassignedShowAll = Boolean(expandedOverflowBranches[unassignedKey]);
      unassignedHasOverflow =
        tree.unassignedChildren.length > DEFAULT_VISIBLE_CHILDREN;
      visibleUnassigned =
        unassignedHasOverflow && !unassignedShowAll
          ? tree.unassignedChildren.slice(0, DEFAULT_VISIBLE_CHILDREN)
          : tree.unassignedChildren;
      unassignedHiddenCount =
        tree.unassignedChildren.length - visibleUnassigned.length;

      for (const child of visibleUnassigned) {
        const cY = cursorY;
        const cMidY = cY + CARD_H / 2;
        cursorY += ROW_STEP;
        lastRootTargetMidY = cMidY;
        lines.push({
          key: `unassigned-arm-${child.key}`,
          d: `M ${rootTrunkX} ${cMidY} L ${l1X} ${cMidY}`,
        });
      }

      if (unassignedHasOverflow && lastRootTargetMidY !== null) {
        const btnY = cursorY;
        const btnMidY = btnY + OVERFLOW_BTN_H / 2;
        cursorY += OVERFLOW_BTN_H + ROW_GAP;
        lines.push({
          key: `unassigned-overflow-${tree.key}`,
          d: `M ${rootTrunkX} ${lastRootTargetMidY} L ${rootTrunkX} ${btnMidY} L ${l1X} ${btnMidY}`,
          dashed: true,
        });
      }
    }

    if (lastRootTargetMidY !== null) {
      lines.unshift({
        key: `root-trunk-${tree.key}`,
        d: `M ${rootTrunkX} ${rootY + CARD_H} L ${rootTrunkX} ${lastRootTargetMidY}`,
      });
    }
  }

  const totalHeight = Math.max(CARD_H, cursorY - ROW_GAP);
  const svgWidth = l2X + 2;

  return (
    <div data-testid="family-unit-card" className="min-w-0">
      {tree.unitLabel && (
        <div
          data-testid="family-unit-label"
          className="text-[12px] font-medium text-muted-foreground mb-1.5"
        >
          {tree.unitLabel}
        </div>
      )}

      <div className="relative min-w-0">
        {/* 与横向谱系图一致的 1.5px 90° 直角实线 */}
        {lines.length > 0 && (
          <svg
            aria-hidden="true"
            data-testid="family-tree-connectors"
            width={svgWidth}
            height={totalHeight}
            viewBox={`0 0 ${svgWidth} ${totalHeight}`}
            className="pointer-events-none absolute top-0 left-0 overflow-visible"
          >
            {lines.map((seg) => (
              <path
                key={seg.key}
                d={seg.d}
                fill="none"
                stroke="var(--lineage-edge, var(--border-strong))"
                strokeWidth={seg.dashed ? 1.25 : 1.5}
                strokeDasharray={seg.dashed ? '3 3' : undefined}
                opacity={seg.dashed ? 0.75 : undefined}
              />
            ))}
          </svg>
        )}

        {/* 与横向谱系图完全一致的折叠/展开圆形箭头按钮 */}
        {collapseButtons.map((btn) => (
          <div
            key={btn.key}
            style={{
              left: btn.centerX - COLLAPSE_SIZE / 2,
              top: btn.centerY - COLLAPSE_SIZE / 2,
            }}
            className="absolute z-10 w-6 h-6 flex items-center justify-center"
          >
            <CollapseToggleButton
              size="sm"
              isCollapsed={btn.isCollapsed}
              actionLabel={
                btn.isCollapsed
                  ? `显示${btn.personName}的后代`
                  : `隐藏${btn.personName}的后代`
              }
              count={btn.count}
              testId={`drawer-collapse-${btn.personId}`}
              onToggle={btn.onToggle}
            />
          </div>
        ))}

        {/* 主脉根节点 */}
        <ul data-testid="couple-persons" className="space-y-2">
          <li style={{ paddingLeft: l0X }}>
            <FamilyMemberCard item={tree.rootItem} readOnly={readOnly} onSelect={onSelectPerson} onEditRelation={onEditRelation} />
          </li>

          {/* 多个配偶依次挂在同一主脉干线下，各自连接其所出子女 */}
          {renderedSpouses.map(
              ({
                branch,
                visibleChildren,
                hasOverflow,
                showAll,
                hiddenCount,
              }) => (
                <li key={branch.key} className="space-y-2">
                  <div style={{ paddingLeft: l1X }}>
                    <FamilyMemberCard
                      item={branch.spouse}
                      isAttachedSpouse
                      readOnly={readOnly}
                      onSelect={onSelectPerson}
                      onEditRelation={onEditRelation}
                    />
                  </div>

                  {visibleChildren.length > 0 && (
                    <ol
                      data-testid="children-person-list"
                      className="space-y-2"
                      style={{ paddingLeft: l2X }}
                    >
                      {visibleChildren.map((child) => (
                        <li key={child.key} data-testid="child-person">
                          <FamilyMemberCard
                            item={child}
                            readOnly={readOnly}
                            onSelect={onSelectPerson}
                            onEditRelation={onEditRelation}
                          />
                        </li>
                      ))}
                    </ol>
                  )}

                  {hasOverflow && (
                    <div style={{ paddingLeft: l2X }}>
                      <button
                        type="button"
                        data-testid="children-overflow-button"
                        aria-expanded={showAll}
                        onClick={() => onToggleOverflow(branch.key)}
                        className="h-[30px] inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-dashed border-border/80 bg-card/80 px-2.5 text-[12px] font-medium text-muted-foreground hover:text-primary hover:border-primary/50 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {showAll ? (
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
                </li>
              ),
            )}
        </ul>

        {/* 生母不详子女（直接挂在主脉干线下） */}
        {visibleUnassigned.length > 0 && (
          <ol
            data-testid="children-person-list"
            className="mt-2 space-y-2"
            style={{ paddingLeft: l1X }}
          >
            {visibleUnassigned.map((child) => (
              <li key={child.key} data-testid="child-person">
                <FamilyMemberCard item={child} readOnly={readOnly} onSelect={onSelectPerson} onEditRelation={onEditRelation} />
              </li>
            ))}
          </ol>
        )}

        {unassignedHasOverflow && (
          <div className="mt-2" style={{ paddingLeft: l1X }}>
            <button
              type="button"
              data-testid="children-overflow-button"
              aria-expanded={unassignedShowAll}
              onClick={() => onToggleOverflow(`${tree.key}::unassigned`)}
              className="h-[30px] inline-flex items-center gap-1 rounded-[var(--radius-md)] border border-dashed border-border/80 bg-card/80 px-2.5 text-[12px] font-medium text-muted-foreground hover:text-primary hover:border-primary/50 hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {unassignedShowAll ? (
                <>
                  <ChevronUp size={13} aria-hidden="true" />
                  <span>收起</span>
                </>
              ) : (
                <>
                  <ChevronDown size={13} aria-hidden="true" />
                  <span>展开其余 {unassignedHiddenCount} 人</span>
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
  readOnly = false,
  onSelectPerson,
  onEditRelation,
}) => {
  const [collapsedBranches, setCollapsedBranches] = useState<
    Record<string, boolean>
  >({});
  const [expandedOverflowBranches, setExpandedOverflowBranches] = useState<
    Record<string, boolean>
  >({});

  const coupleTrees = useMemo(
    () => mergeFamilyUnitsToTrees(model.coupleUnits),
    [model.coupleUnits],
  );

  const parentTrees = useMemo(() => {
    const rawParentUnits =
      model.parentUnits.length > 0
        ? model.parentUnits
        : model.parentUnit
          ? [model.parentUnit]
          : [];
    return mergeFamilyUnitsToTrees(rawParentUnits);
  }, [model.parentUnits, model.parentUnit]);

  if (!model.hasAnyFamily) {
    return null;
  }

  const toggleBranchCollapse = (branchKey: string) => {
    setCollapsedBranches((prev) => ({
      ...prev,
      [branchKey]: !prev[branchKey],
    }));
  };

  const toggleOverflow = (branchKey: string) => {
    setExpandedOverflowBranches((prev) => ({
      ...prev,
      [branchKey]: !prev[branchKey],
    }));
  };

  return (
    <div
      data-testid="person-family-grid"
      className="grid grid-cols-1 gap-5"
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
            {coupleTrees.map((tree) => (
              <FamilyTreeBlock
                key={tree.key}
                tree={tree}
                collapsedBranches={collapsedBranches}
                onToggleBranchCollapse={toggleBranchCollapse}
                expandedOverflowBranches={expandedOverflowBranches}
                onToggleOverflow={toggleOverflow}
                readOnly={readOnly}
                onSelectPerson={onSelectPerson}
                onEditRelation={onEditRelation}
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
            {parentTrees.map((tree) => (
              <FamilyTreeBlock
                key={tree.key}
                tree={tree}
                collapsedBranches={collapsedBranches}
                onToggleBranchCollapse={toggleBranchCollapse}
                expandedOverflowBranches={expandedOverflowBranches}
                onToggleOverflow={toggleOverflow}
                readOnly={readOnly}
                onSelectPerson={onSelectPerson}
                onEditRelation={onEditRelation}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

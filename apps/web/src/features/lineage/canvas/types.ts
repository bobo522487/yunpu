import { type Node, type Edge } from '@xyflow/react';
import { type PersonRecord } from '../types';

export interface PersonNodeData extends Record<string, unknown> {
  person: PersonRecord;
  generation: number;
  isAttachedSpouse?: boolean;
  clanSurname?: string;
  isSelected?: boolean;
  /** True when this node lies on the active person's direct ancestry/spouse/children path */
  isLineageHighlighted?: boolean;
  /** True when another person is selected and this node is outside their direct lineage */
  isDimmed?: boolean;
  isFirstAncestor?: boolean;
  canAddParent?: boolean;
  isAddMenuOpen?: boolean;
  hasChildren?: boolean;
  /** True when the node has expandable spouses or descendants (shows collapse toggle) */
  hasExpandable?: boolean;
  isCollapsed?: boolean;
  childrenCount?: number;
  biographyOrder?: number;
  onSelect?: (personId: string) => void;
  onAddChild?: (personId: string, gender?: 'male' | 'female') => void;
  onAddSibling?: (personId: string, gender?: 'male' | 'female') => void;
  onAddSpouse?: (personId: string) => void;
  onAddParent?: (personId: string) => void;
  onToggleAddMenu?: (personId: string | null) => void;
  onDelete?: (personId: string) => void;
  onToggleCollapse?: (personId: string) => void;
}

export interface HorizontalPersonNodeData extends PersonNodeData {
  rankBadge?: string;
  descendantCount?: number;
}

export type HorizontalActionKind = 'spouse' | 'child' | 'sibling';

export interface HorizontalActionNodeData extends Record<string, unknown> {
  actionKind: HorizontalActionKind;
  targetPersonId: string;
  label: string;
  onTrigger?: () => void;
}

export interface HorizontalCollapseNodeData extends Record<string, unknown> {
  personId: string;
  personName?: string;
  isCollapsed?: boolean;
  descendantCount?: number;
  onToggleCollapse?: (personId: string) => void;
}

export interface UnionNodeData extends Record<string, unknown> {
  unionId: string;
  fatherId: string;
  collapseTargetId?: string;
  fatherName?: string;
  spouseName?: string;
  spouseId?: string;
  generation: number;
  hasChildren?: boolean;
  isCollapsed?: boolean;
  childrenCount?: number;
  onToggleCollapse?: (personId: string) => void;
}

export type PersonFlowNode = Node<PersonNodeData, 'person'>;
export type UnionFlowNode = Node<UnionNodeData, 'union'>;
export type HorizontalPersonFlowNode = Node<
  HorizontalPersonNodeData,
  'horizontalPerson'
>;
export type HorizontalActionFlowNode = Node<
  HorizontalActionNodeData,
  'horizontalAction'
>;
export type HorizontalCollapseFlowNode = Node<
  HorizontalCollapseNodeData,
  'horizontalCollapse'
>;

export type GenealogyFlowNode =
  | PersonFlowNode
  | UnionFlowNode
  | HorizontalPersonFlowNode
  | HorizontalActionFlowNode
  | HorizontalCollapseFlowNode;

export type GenealogyEdgeRelationship =
  | 'marriage'
  | 'bloodline'
  | 'bloodline_stem'
  | 'adoption'
  | 'ghost_marriage'
  | 'ghost_bloodline'
  | 'horizontal_tree'
  | 'horizontal_spouse'
  | 'horizontal_action';

export type GenealogyFlowEdge = Edge<{
  relationship?: GenealogyEdgeRelationship;
  color?: string;
  /** Vertical distance below source handle for horizontal child-distribution bus (staggered per mother lane) */
  busOffsetY?: number;
  isLineageHighlighted?: boolean;
  isDimmed?: boolean;
}>;

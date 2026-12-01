import {
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import { getBirthComparableRange } from '../../utils/dateRange';
import { formatGivenName } from '../../utils/nameUtils';
import { computeAutoRankLabel } from '../../utils/personHelpers';
import type { GenealogyFlowNode } from '../types';

export function computeTopologySignature(
  persons: PersonRecord[],
  collapsedNodeIds: Set<string>,
  clanSurname: string = '',
  graphIndex: LineageGraphIndex
): string {
  const sortedPersons = [...persons].sort((a, b) => a.id.localeCompare(b.id));
  const personEntries = sortedPersons.map((p) => {
    const birthRange = getBirthComparableRange(p);
    const birthKey = birthRange ? `${birthRange.start}:${birthRange.end}` : '';
    const parentIdsKey = getParents(graphIndex, p.id)
      .map((e) => `${e.parentId}:${e.kind}:${e.isPrimary ? 1 : 0}`)
      .sort()
      .join(',');
    const spouseAnchorKey =
      resolveAttachedSpouseAnchorId(graphIndex, p.id) ?? '';
    const hasNoRelations =
      getParents(graphIndex, p.id).length === 0 && !spouseAnchorKey;
    const rootHasSurname = hasNoRelations
      ? p.surname?.trim()
        ? '1'
        : '0'
      : '';
    return [
      p.id,
      p.generation ?? 1,
      parentIdsKey,
      spouseAnchorKey,
      p.siblingOrder ?? '',
      p.biographyOrder ?? '',
      birthKey,
      rootHasSurname,
    ].join('|');
  });

  const collapsedKey = Array.from(collapsedNodeIds).sort().join(',');
  // 宗族姓氏会影响人物与配偶卡片的展示姓名，纳入拓扑签名
  const hasClanSurname = clanSurname.trim() ? '1' : '0';

  return `${hasClanSurname}::${collapsedKey}::${personEntries.join(';')}`;
}

function formatUnionMemberName(
  member: PersonRecord,
  isSpouse: boolean,
  clanSurname: string
): string {
  const effSurname = isSpouse
    ? member.surname?.trim() || ''
    : member.surname?.trim() || clanSurname.trim();
  const given = isSpouse
    ? member.name.trim()
    : formatGivenName(member.name, effSurname);
  if (effSurname && given && !given.startsWith(effSurname)) {
    return `${effSurname}${given}`;
  }
  return given || effSurname || member.name;
}

export interface PatchFlowNodesOptions {
  persons: PersonRecord[];
  graphIndex: LineageGraphIndex;
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
}

/**
 * 原地更新画布节点的展示属性、选中状态与菜单层级，
 * 不丢弃现有节点坐标（包括用户拖拽结果与 ELK/横向布局结果）。
 */
export function patchFlowNodesAttributes(
  prevNodes: GenealogyFlowNode[],
  options: PatchFlowNodesOptions
): GenealogyFlowNode[] {
  const {
    persons,
    graphIndex,
    selectedPersonId = null,
    openMenuPersonId = null,
    clanSurname = '',
  } = options;
  const personById = new Map(persons.map((p) => [p.id, p]));
  let mutated = false;

  const nextNodes = prevNodes.map((node): GenealogyFlowNode => {
    if (node.type === 'person') {
      const nextPerson = personById.get(node.id);
      if (!nextPerson) return node;

      const nextSelected = node.id === selectedPersonId;
      const nextMenuOpen = node.id === openMenuPersonId;
      const nextZIndex = nextMenuOpen ? 1000 : undefined;
      const nextIsAttachedSpouse = Boolean(
        resolveAttachedSpouseAnchorId(graphIndex, nextPerson.id)
      );

      if (
        node.data.person === nextPerson &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAddMenuOpen === nextMenuOpen &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
        node.zIndex === nextZIndex
      ) {
        return node;
      }

      mutated = true;
      return {
        ...node,
        zIndex: nextZIndex,
        data: {
          ...node.data,
          person: nextPerson,
          generation: nextPerson.generation,
          isAttachedSpouse: nextIsAttachedSpouse,
          clanSurname,
          isSelected: nextSelected,
          isAddMenuOpen: nextMenuOpen,
        },
      };
    }

    if (node.type === 'horizontalPerson') {
      const nextPerson = personById.get(node.id);
      if (!nextPerson) return node;

      const nextSelected = node.id === selectedPersonId;
      const anchorId = resolveAttachedSpouseAnchorId(graphIndex, nextPerson.id);
      const nextIsAttachedSpouse = Boolean(anchorId && personById.has(anchorId));
      const nextRankBadge = nextIsAttachedSpouse
        ? undefined
        : node.data.isFirstAncestor
          ? nextPerson.relationTitle?.trim() || '始祖'
          : computeAutoRankLabel(nextPerson, persons, graphIndex) || undefined;

      if (
        node.data.person === nextPerson &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAttachedSpouse === nextIsAttachedSpouse &&
        node.data.rankBadge === nextRankBadge
      ) {
        return node;
      }

      mutated = true;
      return {
        ...node,
        data: {
          ...node.data,
          person: nextPerson,
          isAttachedSpouse: nextIsAttachedSpouse,
          clanSurname,
          isSelected: nextSelected,
          rankBadge: nextRankBadge,
        },
      };
    }

    if (node.type === 'union') {
      const father = personById.get(node.data.fatherId);
      if (!father) return node;
      const spouses = getSpouses(graphIndex, father.id)
        .filter(
          (sp) =>
            resolveAttachedSpouseAnchorId(graphIndex, sp.spouseId) === father.id
        )
        .map((sp) => personById.get(sp.spouseId))
        .filter((s): s is PersonRecord => Boolean(s));
      const nextFatherName = formatUnionMemberName(father, false, clanSurname);
      const nextSpouseName =
        spouses
          .map((s) => formatUnionMemberName(s, true, clanSurname))
          .join('、') || undefined;

      if (
        node.data.fatherName === nextFatherName &&
        node.data.spouseName === nextSpouseName
      ) {
        return node;
      }

      mutated = true;
      return {
        ...node,
        data: {
          ...node.data,
          fatherName: nextFatherName,
          spouseName: nextSpouseName,
        },
      };
    }

    return node;
  });

  return mutated ? nextNodes : prevNodes;
}

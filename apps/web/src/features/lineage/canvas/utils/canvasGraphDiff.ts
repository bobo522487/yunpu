import { getLineageGraph } from '../../domain/lineageGraph';
import {
  getParents,
  getSpouses,
  resolveAttachedSpouseAnchorId,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex';
import type { PersonRecord } from '../../types';
import { getBirthComparableRange } from '../../utils/dateRange';
import { formatGivenName } from '../../utils/nameUtils';
import type { GenealogyFlowNode } from '../types';

export function computeTopologySignature(
  persons: PersonRecord[],
  collapsedNodeIds: Set<string>,
  clanSurname: string = '',
  graphIndex?: LineageGraphIndex
): string {
  const useGraphIndex = Boolean(
    graphIndex && persons.some((p) => graphIndex.personById.has(p.id))
  );
  const sortedPersons = [...persons].sort((a, b) => a.id.localeCompare(b.id));
  const personEntries = sortedPersons.map((p) => {
    const birthRange = getBirthComparableRange(p);
    const birthKey = birthRange ? `${birthRange.start}:${birthRange.end}` : '';
    const parentIdsKey =
      useGraphIndex && graphIndex
        ? getParents(graphIndex, p.id)
            .map((e) => `${e.parentId}:${e.kind}:${e.isPrimary ? 1 : 0}`)
            .sort()
            .join(',')
        : `${p.fatherId ?? ''},${p.motherId ?? ''}`;
    const spouseAnchorKey =
      useGraphIndex && graphIndex
        ? resolveAttachedSpouseAnchorId(graphIndex, p.id) ?? ''
        : p.spouseOfId ?? '';
    const hasNoRelations =
      useGraphIndex && graphIndex
        ? getParents(graphIndex, p.id).length === 0 && !spouseAnchorKey
        : !p.fatherId && !p.motherId && !p.spouseOfId;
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
  // Clan surname feeds person/union display names, so its presence is structural.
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
  selectedPersonId?: string | null;
  openMenuPersonId?: string | null;
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
}

/**
 * Update node display attributes, selection state, and menu z-index in place
 * without discarding existing canvas positions (including user drags & ELK layout).
 */
export function patchFlowNodesAttributes(
  prevNodes: GenealogyFlowNode[],
  options: PatchFlowNodesOptions
): GenealogyFlowNode[] {
  const {
    persons,
    selectedPersonId = null,
    openMenuPersonId = null,
    clanSurname = '',
    graphIndex,
  } = options;
  const graph = getLineageGraph(persons);
  let mutated = false;

  const nextNodes = prevNodes.map((node): GenealogyFlowNode => {
    if (node.type === 'person') {
      const nextPerson = graph.personById.get(node.id);
      if (!nextPerson) return node;

      const nextSelected = node.id === selectedPersonId;
      const nextMenuOpen = node.id === openMenuPersonId;
      const nextZIndex = nextMenuOpen ? 1000 : undefined;

      if (
        node.data.person === nextPerson &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAddMenuOpen === nextMenuOpen &&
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
          clanSurname,
          isSelected: nextSelected,
          isAddMenuOpen: nextMenuOpen,
        },
      };
    }

    if (node.type === 'union') {
      const father = graph.personById.get(node.data.fatherId);
      if (!father) return node;
      const spouses =
        graphIndex && graphIndex.personById.has(father.id)
          ? getSpouses(graphIndex, father.id)
              .filter(
                (sp) =>
                  resolveAttachedSpouseAnchorId(graphIndex, sp.spouseId) ===
                  father.id
              )
              .map((sp) => graph.personById.get(sp.spouseId))
              .filter((s): s is PersonRecord => Boolean(s))
          : graph.spousesByPartnerId.get(father.id) || [];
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

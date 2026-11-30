import {
  getChildren,
  getParents,
  getSpouses,
  type LineageGraphIndex,
} from '../../domain/lineageGraphIndex'
import type { PersonRecord } from '../../types'
import { getBirthComparableRange } from '../../utils/dateRange'
import { buildDisplayPersonMap } from '../../utils/lineageGraphView'
import { formatGivenName } from '../../utils/nameUtils'
import type { GenealogyFlowNode } from '../types'

export function computeTopologySignature(
  index: LineageGraphIndex,
  collapsedNodeIds: Set<string>,
  clanSurname: string = ''
): string {
  const displayById = buildDisplayPersonMap(index)
  const personEntries = [...index.persons]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((person) => {
      const display = displayById.get(person.id)
      const birthRange = display ? getBirthComparableRange(display) : null
      const birthKey = birthRange ? `${birthRange.start}:${birthRange.end}` : ''
      const parents = getParents(index, person.id)
        .map((edge) => edge.relation.id)
        .sort()
        .join(',')
      const children = getChildren(index, person.id)
        .map((edge) => edge.relation.id)
        .sort()
        .join(',')
      const spouses = getSpouses(index, person.id)
        .map((edge) => edge.relation.id)
        .sort()
        .join(',')
      const projection = index.projectionByPerson.get(person.id)
      const rootHasSurname =
        !parents && !spouses ? (display?.surname?.trim() ? '1' : '0') : ''
      return [
        person.id,
        projection?.generation ?? display?.generation ?? 1,
        parents,
        children,
        spouses,
        birthKey,
        rootHasSurname,
      ].join('|')
    })

  const collapsedKey = Array.from(collapsedNodeIds).sort().join(',')
  // Clan surname feeds person/union display names, so its presence is structural.
  const hasClanSurname = clanSurname.trim() ? '1' : '0'

  return `${hasClanSurname}::${collapsedKey}::${personEntries.join(';')}`
}

function formatUnionMemberName(
  member: PersonRecord,
  isSpouse: boolean,
  clanSurname: string
): string {
  const effectiveSurname = isSpouse
    ? member.surname?.trim() || ''
    : member.surname?.trim() || clanSurname.trim()
  const given = isSpouse
    ? member.name.trim()
    : formatGivenName(member.name, effectiveSurname)
  if (effectiveSurname && given && !given.startsWith(effectiveSurname)) {
    return `${effectiveSurname}${given}`
  }
  return given || effectiveSurname || member.name
}

export interface PatchFlowNodesOptions {
  index: LineageGraphIndex
  selectedPersonId?: string | null
  openMenuPersonId?: string | null
  clanSurname?: string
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
    index,
    selectedPersonId = null,
    openMenuPersonId = null,
    clanSurname = '',
  } = options
  const displayById = buildDisplayPersonMap(index)
  let mutated = false

  const nextNodes = prevNodes.map((node): GenealogyFlowNode => {
    if (node.type === 'person') {
      const nextPerson = displayById.get(node.id)
      if (!nextPerson) return node

      const nextSelected = node.id === selectedPersonId
      const nextMenuOpen = node.id === openMenuPersonId
      const nextZIndex = nextMenuOpen ? 1000 : undefined
      const nextGeneration =
        index.projectionByPerson.get(node.id)?.generation !== undefined
          ? index.projectionByPerson.get(node.id)!.generation + 1
          : nextPerson.generation

      if (
        node.data.person === nextPerson &&
        node.data.clanSurname === clanSurname &&
        node.data.isSelected === nextSelected &&
        node.data.isAddMenuOpen === nextMenuOpen &&
        node.zIndex === nextZIndex
      ) {
        return node
      }

      mutated = true
      return {
        ...node,
        zIndex: nextZIndex,
        data: {
          ...node.data,
          person: nextPerson,
          generation: nextGeneration,
          clanSurname,
          isSelected: nextSelected,
          isAddMenuOpen: nextMenuOpen,
        },
      }
    }

    if (node.type === 'union') {
      const parent = displayById.get(node.data.parentId)
      if (!parent) return node
      const spouseIds = new Set(
        getSpouses(index, node.data.parentId)
          .filter((edge) => edge.personId !== node.data.parentId)
          .map((edge) => edge.spouseId)
      )
      const nextParentName = formatUnionMemberName(parent, false, clanSurname)
      const nextSpouseName =
        [...spouseIds]
          .map((spouseId) => displayById.get(spouseId))
          .filter((spouse): spouse is PersonRecord => Boolean(spouse))
          .map((spouse) => formatUnionMemberName(spouse, true, clanSurname))
          .join('、') || undefined

      if (
        node.data.parentName === nextParentName &&
        node.data.spouseName === nextSpouseName
      ) {
        return node
      }

      mutated = true
      return {
        ...node,
        data: {
          ...node.data,
          parentName: nextParentName,
          spouseName: nextSpouseName,
        },
      }
    }

    return node
  })

  return mutated ? nextNodes : prevNodes
}

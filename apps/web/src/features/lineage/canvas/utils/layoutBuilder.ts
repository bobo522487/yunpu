import {
  getChildren,
  getParents,
  type LineageGraphIndex,
  type ParentEdge,
  type SpouseEdge,
} from '../../domain/lineageGraphIndex'
import { type PersonRecord } from '../../types'
import {
  buildDisplayPersonMap,
  getDisplayPerson,
} from '../../utils/lineageGraphView'
import { formatGivenName } from '../../utils/nameUtils'
import {
  type GenealogyFlowEdge,
  type GenealogyFlowNode,
  type PersonFlowNode,
  type UnionFlowNode,
} from '../types'

export interface LayoutOptions {
  onSelectPerson?: (id: string) => void
  onAddChild?: (fatherId: string, gender?: 'male' | 'female') => void
  onAddSibling?: (refPersonId: string, gender?: 'male' | 'female') => void
  onAddSpouse?: (personId: string) => void
  onAddParent?: (personId: string) => void
  onDeletePerson?: (id: string) => void
  onToggleCollapse?: (personId: string) => void
  onToggleAddMenu?: (personId: string | null) => void
  collapsedNodeIds?: Set<string>
  selectedPersonId?: string | null
  openMenuPersonId?: string | null
  clanSurname?: string
}

export const FS_CARD_W = 123
export const FS_CARD_H = 220
export const FS_SPOUSE_GAP = 16
export const FS_SPOUSE_STEP_X = FS_CARD_W + FS_SPOUSE_GAP // 139px
export const FS_SIBLING_STEP_X = FS_CARD_W + 28 // 151px
export const FS_BRANCH_GAP = 48
export const FS_GEN_STEP_Y = 320
export const FS_JUNCTION_OFFSET_Y = FS_CARD_H + 64 // 284px from card top (32px couple drop + 32px stem)

export function buildGenealogyGraph(
  index: LineageGraphIndex,
  options: LayoutOptions = {}
): { nodes: GenealogyFlowNode[]; edges: GenealogyFlowEdge[] } {
  if (!index || index.persons.length === 0) {
    return { nodes: [], edges: [] }
  }

  const {
    collapsedNodeIds = new Set<string>(),
    onToggleCollapse,
    onToggleAddMenu,
    onSelectPerson,
    onAddChild,
    onAddSibling,
    onAddSpouse,
    onAddParent,
    onDeletePerson,
    selectedPersonId,
    openMenuPersonId = null,
    clanSurname = '',
  } = options

  const displayById = buildDisplayPersonMap(index)
  const visiblePersons = index.persons
    .map((person) => displayById.get(person.id))
    .filter((person): person is PersonRecord => Boolean(person))

  const childIdsByParent = new Map<string, string[]>()
  for (const [parentId, edges] of index.childrenByParent) {
    childIdsByParent.set(parentId, [
      ...new Set(edges.map((edge) => edge.childId)),
    ])
  }
  const spouseIdsByPerson = new Map<string, string[]>()
  for (const [personId, edges] of index.spousesByPerson) {
    spouseIdsByPerson.set(personId, [
      ...new Set(edges.map((edge) => edge.spouseId)),
    ])
  }

  const hiddenPersonIds = new Set<string>()
  function markDescendantsHidden(personId: string) {
    const visited = new Set<string>()
    const queue = [...(childIdsByParent.get(personId) ?? [])]
    while (queue.length > 0) {
      const currentId = queue.shift()
      if (!currentId || visited.has(currentId)) continue
      visited.add(currentId)
      hiddenPersonIds.add(currentId)
      const spouseIds = spouseIdsByPerson.get(currentId) ?? []
      for (const spouseId of spouseIds) {
        hiddenPersonIds.add(spouseId)
        queue.push(spouseId)
      }
      queue.push(...(childIdsByParent.get(currentId) ?? []))
    }
  }
  collapsedNodeIds.forEach((collapsedId) => markDescendantsHidden(collapsedId))

  const allVisibleIds = new Set(
    visiblePersons
      .filter((person) => !hiddenPersonIds.has(person.id))
      .map((person) => person.id)
  )

  const spouseEdges: SpouseEdge[] = []
  const seenSpouseRelations = new Set<string>()
  for (const edges of index.spousesByPerson.values()) {
    for (const edge of edges) {
      if (seenSpouseRelations.has(edge.relation.id)) continue
      seenSpouseRelations.add(edge.relation.id)
      if (
        !allVisibleIds.has(edge.personId) ||
        !allVisibleIds.has(edge.spouseId)
      ) {
        continue
      }
      spouseEdges.push(edge)
    }
  }

  const hasVisibleParents = (personId: string): boolean =>
    getParents(index, personId).some((edge) => allVisibleIds.has(edge.parentId))

  const isMale = (personId: string): boolean =>
    getDisplayPerson(index, personId, displayById)?.gender === 'male'

  /**
   * Couples need a stable layout anchor without relying on legacy spouseOfId.
   * A lineage member (the endpoint with visible parents) anchors an in-law;
   * otherwise prefer the male partner, then a stable id order.
   */
  function relationAnchor(edge: SpouseEdge): string {
    const personHasParents = hasVisibleParents(edge.personId)
    const spouseHasParents = hasVisibleParents(edge.spouseId)
    if (personHasParents !== spouseHasParents) {
      return personHasParents ? edge.personId : edge.spouseId
    }
    if (isMale(edge.personId) !== isMale(edge.spouseId)) {
      return isMale(edge.personId) ? edge.personId : edge.spouseId
    }
    return edge.personId.localeCompare(edge.spouseId) <= 0
      ? edge.personId
      : edge.spouseId
  }

  const anchorIdForPerson = new Map<string, string>()
  for (const personId of allVisibleIds)
    anchorIdForPerson.set(personId, personId)
  const anchorIds = new Set(spouseEdges.map(relationAnchor))
  for (const personId of allVisibleIds) {
    if (anchorIds.has(personId)) continue
    const edge = spouseEdges.find(
      (item) => item.personId === personId || item.spouseId === personId
    )
    if (edge) anchorIdForPerson.set(personId, relationAnchor(edge))
  }
  const layoutIdForPerson = (personId: string): string =>
    anchorIdForPerson.get(personId) ?? personId

  const attachedSpousesByAnchor = new Map<string, string[]>()
  const spouseSortOrderByKey = new Map<string, number>()
  for (const edge of spouseEdges) {
    const anchorId = relationAnchor(edge)
    if (!allVisibleIds.has(anchorId)) continue
    const spouseId = anchorId === edge.personId ? edge.spouseId : edge.personId
    if (spouseId === anchorId) continue
    spouseSortOrderByKey.set(
      `${anchorId}:${spouseId}`,
      edge.relation.sortOrder ?? 50
    )
    const list = attachedSpousesByAnchor.get(anchorId) ?? []
    if (!list.includes(spouseId)) list.push(spouseId)
    attachedSpousesByAnchor.set(anchorId, list)
  }
  for (const [anchorId, spouseIds] of attachedSpousesByAnchor) {
    spouseIds.sort((aId, bId) => {
      const orderA = spouseSortOrderByKey.get(`${anchorId}:${aId}`) ?? 50
      const orderB = spouseSortOrderByKey.get(`${anchorId}:${bId}`) ?? 50
      return orderA - orderB || aId.localeCompare(bId)
    })
  }

  const childOrderByAnchor = new Map<string, number>()
  function getVisibleChildren(anchorId: string): string[] {
    if (collapsedNodeIds.has(anchorId)) return []
    const parentIds = [
      anchorId,
      ...(attachedSpousesByAnchor.get(anchorId) ?? []),
    ]
    const children = new Set<string>()
    for (const parentId of parentIds) {
      for (const edge of getChildren(index, parentId)) {
        const layoutId = layoutIdForPerson(edge.childId)
        if (
          layoutId !== anchorId &&
          allVisibleIds.has(layoutId) &&
          !hiddenPersonIds.has(layoutId)
        ) {
          children.add(layoutId)
          const key = `${anchorId}:${layoutId}`
          const order = edge.relation.sortOrder ?? 50
          childOrderByAnchor.set(
            key,
            Math.min(childOrderByAnchor.get(key) ?? Infinity, order)
          )
        }
      }
    }
    return [...children].sort((a, b) => {
      const orderA = childOrderByAnchor.get(`${anchorId}:${a}`) ?? 50
      const orderB = childOrderByAnchor.get(`${anchorId}:${b}`) ?? 50
      return orderA - orderB || a.localeCompare(b)
    })
  }

  const descendantsCache = new Map<string, number>()
  function countDescendants(
    anchorId: string,
    visiting = new Set<string>()
  ): number {
    const cached = descendantsCache.get(anchorId)
    if (cached !== undefined) return cached
    if (visiting.has(anchorId)) return 0
    visiting.add(anchorId)
    let count = 0
    for (const childId of getVisibleChildren(anchorId)) {
      count += 1 + countDescendants(childId, visiting)
    }
    visiting.delete(anchorId)
    descendantsCache.set(anchorId, count)
    return count
  }

  const anchorPersons = visiblePersons.filter(
    (person) =>
      allVisibleIds.has(person.id) &&
      anchorIdForPerson.get(person.id) === person.id
  )
  const rootPersons = anchorPersons.filter(
    (person) => !hasVisibleParents(person.id)
  )
  const roots =
    rootPersons.length > 0
      ? rootPersons
      : anchorPersons.filter(
          (person) =>
            getDisplayPerson(index, person.id, displayById)?.generation === 1
        )

  const positions = new Map<string, { x: number; y: number }>()
  const subtreePlacedIds = new Map<string, string[]>()
  let currentLeafX = 0

  function shiftSubtree(nodeId: string, deltaX: number) {
    if (Math.abs(deltaX) < 0.1) return
    const pos = positions.get(nodeId)
    if (pos) {
      positions.set(nodeId, { x: pos.x + deltaX, y: pos.y })
    }
    for (const spouseId of attachedSpousesByAnchor.get(nodeId) ?? []) {
      const spousePos = positions.get(spouseId)
      if (spousePos) {
        positions.set(spouseId, { x: spousePos.x + deltaX, y: spousePos.y })
      }
    }
    for (const descendantId of subtreePlacedIds.get(nodeId) ?? []) {
      shiftSubtree(descendantId, deltaX)
    }
  }

  /** Layouts a person/couple block and its subtree, returning its center X. */
  function layoutPersonBlock(anchorId: string): number {
    const person = getDisplayPerson(index, anchorId, displayById)
    if (!person) return currentLeafX
    const y = ((person.generation || 1) - 1) * FS_GEN_STEP_Y
    const attachedSpouses = attachedSpousesByAnchor.get(anchorId) ?? []
    const spouseCount = attachedSpouses.length
    const coupleWidth = FS_CARD_W + spouseCount * FS_SPOUSE_STEP_X
    const occupiedWidth = spouseCount > 0 ? coupleWidth + 28 : FS_SIBLING_STEP_X
    const visibleChildren = getVisibleChildren(anchorId)

    const placeRowCards = (personX: number) => {
      positions.set(anchorId, { x: personX, y })
      attachedSpouses.forEach((spouseId, sIdx) => {
        positions.set(spouseId, {
          x: personX + (sIdx + 1) * FS_SPOUSE_STEP_X,
          y,
        })
      })
    }

    if (visibleChildren.length === 0) {
      const x = currentLeafX
      placeRowCards(x)
      currentLeafX += occupiedWidth
      return x + coupleWidth / 2
    }

    const subtreeStartX = currentLeafX
    const childCenters: number[] = []
    const childIds: string[] = []
    visibleChildren.forEach((childId) => {
      childCenters.push(layoutPersonBlock(childId))
      childIds.push(childId)
    })
    subtreePlacedIds.set(anchorId, childIds)

    const minChildCenter = Math.min(...childCenters)
    const maxChildCenter = Math.max(...childCenters)
    const childrenMidCenter = (minChildCenter + maxChildCenter) / 2

    let personX = childrenMidCenter - coupleWidth / 2
    if (personX < subtreeStartX) {
      const shift = subtreeStartX - personX
      childIds.forEach((childId) => shiftSubtree(childId, shift))
      currentLeafX += shift
      personX = subtreeStartX
    }

    placeRowCards(personX)
    currentLeafX = Math.max(currentLeafX, personX + occupiedWidth)
    return personX + coupleWidth / 2
  }

  roots.forEach((root, idx) => {
    if (idx > 0) currentLeafX += FS_BRANCH_GAP
    layoutPersonBlock(root.id)
  })

  // Fallback for disconnected visible anchors.
  anchorPersons.forEach((person) => {
    if (!positions.has(person.id)) {
      const y = ((person.generation || 1) - 1) * FS_GEN_STEP_Y
      positions.set(person.id, { x: currentLeafX, y })
      currentLeafX += FS_SIBLING_STEP_X
    }
  })
  for (const person of visiblePersons) {
    if (!positions.has(person.id)) {
      const y = ((person.generation || 1) - 1) * FS_GEN_STEP_Y
      positions.set(person.id, { x: currentLeafX, y })
      currentLeafX += FS_SIBLING_STEP_X
    }
  }

  const nodes: GenealogyFlowNode[] = []
  const edges: GenealogyFlowEdge[] = []
  const primaryRootId = roots[0]?.id ?? null

  const formatMemberName = (member: PersonRecord, isSpouse: boolean) => {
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

  for (const person of visiblePersons) {
    const pos = positions.get(person.id) ?? { x: 0, y: 0 }
    const isAnchor = anchorIdForPerson.get(person.id) === person.id
    const visibleChildren = getVisibleChildren(person.id)
    const isCollapsed = collapsedNodeIds.has(person.id)
    const descendantsCount = countDescendants(person.id)
    const visibleParentEdges = getParents(index, person.id).filter((edge) =>
      allVisibleIds.has(edge.parentId)
    )
    const isFirstAncestor =
      person.id === primaryRootId &&
      (person.generation || 1) === 1 &&
      visibleParentEdges.length === 0 &&
      isAnchor

    const personNode: PersonFlowNode = {
      id: person.id,
      type: 'person',
      initialWidth: FS_CARD_W,
      initialHeight: FS_CARD_H,
      position: pos,
      zIndex: person.id === openMenuPersonId ? 1000 : undefined,
      data: {
        person,
        generation: person.generation,
        clanSurname,
        isSelected: person.id === selectedPersonId,
        isFirstAncestor,
        canAddParent: true,
        isAddMenuOpen: person.id === openMenuPersonId,
        hasChildren: visibleChildren.length > 0,
        isCollapsed,
        childrenCount: descendantsCount,
        onSelect: onSelectPerson,
        onAddChild,
        onAddSibling,
        onAddSpouse,
        onAddParent,
        onToggleAddMenu,
        onDelete: onDeletePerson,
        onToggleCollapse,
      },
    }
    nodes.push(personNode)

    if (!isAnchor) continue

    const attachedSpouses =
      attachedSpousesByAnchor
        .get(person.id)
        ?.map((spouseId) => getDisplayPerson(index, spouseId, displayById))
        .filter((spouse): spouse is PersonRecord => Boolean(spouse)) ?? []
    const hasAnyChildren = visibleChildren.length > 0
    const coupleWidth = FS_CARD_W + attachedSpouses.length * FS_SPOUSE_STEP_X
    const coupleCenterX = pos.x + coupleWidth / 2

    if (hasAnyChildren) {
      const sampleChildEdge: ParentEdge | undefined =
        getChildren(index, person.id)[0] ??
        attachedSpouses
          .flatMap((spouse) => getChildren(index, spouse.id))
          .find((edge) => Boolean(edge))
      const unionId = `union-${person.id}`
      const unionNode: UnionFlowNode = {
        id: unionId,
        type: 'union',
        initialWidth: 32,
        initialHeight: 32,
        position: {
          x: coupleCenterX - 16,
          y: pos.y + FS_JUNCTION_OFFSET_Y - 16,
        },
        draggable: false,
        selectable: false,
        style: { pointerEvents: 'all' },
        zIndex: 20,
        data: {
          unionId,
          relationId: sampleChildEdge?.relation.id ?? unionId,
          parentId: person.id,
          parentName: formatMemberName(person, false),
          spouseId: attachedSpouses[0]?.id,
          spouseName:
            attachedSpouses
              .map((spouse) => formatMemberName(spouse, true))
              .join('、') || undefined,
          generation: person.generation,
          hasChildren: true,
          isCollapsed,
          childrenCount: descendantsCount,
          onToggleCollapse,
        },
      }
      nodes.push(unionNode)

      const connectToUnion = (memberId: string) => {
        edges.push({
          id: `e-marriage-union-${memberId}`,
          source: memberId,
          sourceHandle: 'child-out',
          target: unionId,
          targetHandle: 'union-top',
          type: 'genealogy',
          data: { relationship: 'marriage' },
        })
      }
      if (attachedSpouses.length > 0) {
        connectToUnion(person.id)
        attachedSpouses.forEach((spouse) => connectToUnion(spouse.id))
      } else {
        edges.push({
          id: `e-stem-${person.id}`,
          source: person.id,
          sourceHandle: 'child-out',
          target: unionId,
          targetHandle: 'union-top',
          type: 'genealogy',
          data: { relationship: 'bloodline_stem' },
        })
      }

      visibleChildren.forEach((childId) => {
        edges.push({
          id: `e-bloodline-${person.id}-${childId}`,
          source: unionId,
          sourceHandle: 'union-children-out',
          target: childId,
          targetHandle: 'parent-in',
          type: 'genealogy',
          data: { relationship: 'bloodline' },
        })
      })
    } else if (attachedSpouses.length > 0) {
      attachedSpouses.forEach((spouse, sIdx) => {
        const prevNodeId = sIdx === 0 ? person.id : attachedSpouses[sIdx - 1].id
        edges.push({
          id: `e-marriage-${prevNodeId}-${spouse.id}`,
          source: prevNodeId,
          sourceHandle: 'child-out',
          target: spouse.id,
          targetHandle: 'spouse-bottom-in',
          type: 'genealogy',
          data: { relationship: 'marriage' },
        })
      })
    }
  }

  return { nodes, edges }
}

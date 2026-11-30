import type { RelationKind } from '@yunpu/shared'
import type { GenealogyDate } from '../../date-input/date.types'
import type { PersonRecord } from '../types'
import { extractYearLabel } from '../utils/dateRange'
import { formatGivenName } from '../utils/nameUtils'
import { toChineseOrderPrefix } from '../utils/personHelpers'
import {
  type CoupleLifecycleEvents,
  findCoupleLifecycleEvents,
} from '../utils/personMarriageEvents'
import type { DetailGraphIndex } from './detailGraphIndex'
import {
  getChildren,
  getParents,
  getPrimaryParent,
  getSpouses,
  type SpouseEdge,
} from './lineageGraphIndex'

export interface FamilyMemberDisplayItem {
  key: string
  personId: string
  displayName: string
  avatarUrl?: string
  gender: 'male' | 'female' | 'unknown'
  genderLabel: string
  lifespan: string
  badges: string[]
  isFocus: boolean
}

interface FamilyUnitModel {
  key: string
  label?: string
  topItem: FamilyMemberDisplayItem
  bottomItem?: FamilyMemberDisplayItem
  lifecycleEvents: CoupleLifecycleEvents
  children: FamilyMemberDisplayItem[]
}

export interface PersonFamilyModel {
  coupleUnits: FamilyUnitModel[]
  parentUnit: FamilyUnitModel | null
  hasSpouseOrChildren: boolean
  hasParentsOrSiblings: boolean
  hasAnyFamily: boolean
}

function formatLifespanYear(structuredDate?: GenealogyDate | null): string {
  const label = extractYearLabel(structuredDate).trim()
  if (!label) return ''
  return /^-?\d+$/.test(label) ? `${label}年` : label
}

function formatLifespan(p: PersonRecord): string {
  const birth = formatLifespanYear(p.birth?.structuredDate)
  const death =
    p.status === 'living'
      ? '存'
      : formatLifespanYear(p.death?.structuredDate) || '歿'

  if (birth) return `${birth}–${death}`
  if (death !== '存' && death !== '歿') return `–${death}`
  return death
}

function formatGenderSrLabel(gender: 'male' | 'female' | 'unknown'): string {
  if (gender === 'male') return '男'
  if (gender === 'female') return '女'
  return '性别不详'
}

function resolvePerson(
  index: DetailGraphIndex,
  personId: string
): PersonRecord | undefined {
  return index.displayPersonById.get(personId)
}

/**
 * Married-in spouses have no natal-parent edges in the relation graph; the
 * natal anchor does. That is the single source of truth replacing the old
 * `spouseOfId` sentinel.
 */
function isMarriedIn(index: DetailGraphIndex, p: PersonRecord): boolean {
  const spouseEdges = getSpouses(index, p.id)
  if (spouseEdges.length === 0) return false
  const ownParents = getParents(index, p.id)
  const spouseParents = getParents(index, spouseEdges[0].spouseId)
  if (ownParents.length !== spouseParents.length) {
    return ownParents.length < spouseParents.length
  }
  const role = spouseEdges[0].roleLabel
  if (role === '夫' || role === '丈夫') return true
  if (role === '妻' || role === '妻子') return false
  const spouse = resolvePerson(index, spouseEdges[0].spouseId)
  if (p.gender !== 'unknown' && spouse?.gender !== 'unknown') {
    return p.gender === 'female' && spouse?.gender === 'male'
  }
  return false
}

function resolveAnchor(index: DetailGraphIndex, p: PersonRecord): PersonRecord {
  if (!isMarriedIn(index, p)) return p
  const spouseEdges = getSpouses(index, p.id)
  const anchor = spouseEdges.length
    ? resolvePerson(index, spouseEdges[0].spouseId)
    : undefined
  return anchor ?? p
}

function uniqueIds(ids: readonly string[]): string[] {
  return [...new Set(ids)]
}

function rankLabel(
  index: DetailGraphIndex,
  p: PersonRecord,
  marriedIn: boolean
): string {
  if (marriedIn) return ''
  const parentEdges = getParents(index, p.id)
  const primary = getPrimaryParent(index, p.id) ?? parentEdges[0]
  if (!primary) return p.generation === 1 ? '始祖' : '首节点'

  const siblings = uniqueIds(
    getChildren(index, primary.parentId).map((edge) => edge.childId)
  )
    .map((id) => resolvePerson(index, id))
    .filter(
      (record): record is PersonRecord =>
        Boolean(record) &&
        record!.gender === p.gender &&
        !isMarriedIn(index, record!)
    )
  if (siblings.length === 0) return p.generation === 1 ? '始祖' : '首节点'
  if (p.gender === 'unknown') return ''

  const fallbackOrder = siblings.findIndex((record) => record.id === p.id) + 1
  const rawOrder = p.hangOrder ?? p.siblingOrder ?? fallbackOrder
  const order = Number(rawOrder) || 1
  return `${toChineseOrderPrefix(order)}${p.gender === 'male' ? '子' : '女'}`
}

function formatFullDisplayName(
  p: PersonRecord,
  clanSurname: string,
  marriedIn: boolean
): string {
  const effectiveSurname = marriedIn
    ? p.surname?.trim() || ''
    : p.surname?.trim() || clanSurname
  const baseName = marriedIn
    ? [
        effectiveSurname && !p.name.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        p.name,
      ].join('') || '配偶'
    : formatGivenName(p.name, effectiveSurname)
  return [baseName, p.nameSuffix?.trim() || ''].join('') || '未命名'
}

function toMemberDisplayItem(
  index: DetailGraphIndex,
  p: PersonRecord,
  clanSurname: string,
  focusPersonId: string,
  extraBadge?: string
): FamilyMemberDisplayItem {
  const marriedIn = isMarriedIn(index, p)
  const rank =
    !p.fatherId && !p.motherId && p.relationTitle?.trim() && !marriedIn
      ? p.relationTitle.trim()
      : rankLabel(index, p, marriedIn)
  const relationType = p.relationType?.trim()
  const redundant = marriedIn ? ['妻子', '丈夫', '配偶'] : ['生子', '生女']
  const extraRel =
    relationType && !redundant.includes(relationType) ? relationType : ''
  const badges = [rank, extraRel, extraBadge]
    .filter((b): b is string => Boolean(b))
    .filter((b, i, all) => all.indexOf(b) === i)

  return {
    key: p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname, marriedIn),
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    genderLabel: formatGenderSrLabel(p.gender),
    lifespan: formatLifespan(p),
    badges,
    isFocus: p.id === focusPersonId,
  }
}

function parentRoleBadge(
  kind: RelationKind,
  gender: PersonRecord['gender']
): string {
  const isMale = gender === 'male'
  switch (kind) {
    case 'adoptive_parent':
      return isMale ? '养父' : '养母'
    case 'ritual_heir':
      return isMale ? '嗣父' : '嗣母'
    case 'biological_parent':
      return isMale ? '生父' : '生母'
    default:
      return isMale ? '父' : '母'
  }
}

function spouseRoleBadge(edge: SpouseEdge): string {
  return edge.kind === 'partner' ? '伴侣' : '配偶'
}

/** All parents of `id` that play the father role (index-driven, no sentinel). */
function fatherEdges(index: DetailGraphIndex, id: string) {
  return getParents(index, id).filter((edge) => {
    const parent = resolvePerson(index, edge.parentId)
    return parent?.gender === 'male'
  })
}

function motherEdges(index: DetailGraphIndex, id: string) {
  return getParents(index, id).filter((edge) => {
    const parent = resolvePerson(index, edge.parentId)
    return parent?.gender === 'female'
  })
}

export function derivePersonFamilyModel(
  person: PersonRecord,
  index: DetailGraphIndex,
  clanSurname: string = ''
): PersonFamilyModel {
  const anchor = resolveAnchor(index, person)

  const spouseEdges = uniqueIds(
    getSpouses(index, anchor.id).map((edge) => edge.spouseId)
  )
    .map((spouseId) =>
      getSpouses(index, anchor.id).find((edge) => edge.spouseId === spouseId)
    )
    .filter((edge): edge is SpouseEdge => Boolean(edge))
  const spouseRecords = spouseEdges
    .map((edge) => resolvePerson(index, edge.spouseId))
    .filter((record): record is PersonRecord => Boolean(record))

  const anchorItem = toMemberDisplayItem(
    index,
    anchor,
    clanSurname,
    person.id,
    spouseEdges.length > 1 ? spouseRoleBadge(spouseEdges[0]) : undefined
  )

  const childEdges = getChildren(index, anchor.id)
  const childRecords = uniqueIds(childEdges.map((edge) => edge.childId))
    .map((id) => resolvePerson(index, id))
    .filter((record): record is PersonRecord => Boolean(record))

  const buckets = spouseRecords.map(() => [] as string[])
  const singleParentChildren: string[] = []

  childRecords.forEach((child) => {
    const parentEdges = getParents(index, child.id)
    let matchedIndex = -1
    for (let i = 0; i < spouseRecords.length; i += 1) {
      const spouse = spouseRecords[i]
      const anchorEdge = parentEdges.find((edge) => edge.parentId === anchor.id)
      const spouseEdge = parentEdges.find((edge) => edge.parentId === spouse.id)
      if (!anchorEdge || !spouseEdge) continue
      const anchorIsFather = resolvePerson(index, anchor.id)?.gender === 'male'
      const spouseIsFather = spouse.gender === 'male'
      if (anchorIsFather === spouseIsFather && anchor.gender !== 'unknown')
        continue
      matchedIndex = i
      break
    }
    if (matchedIndex >= 0) {
      buckets[matchedIndex].push(child.id)
      return
    }
    const anchorEdge = parentEdges.find((edge) => edge.parentId === anchor.id)
    if (anchorEdge) {
      const otherFatherCount = fatherEdges(index, child.id).filter(
        (edge) => edge.parentId !== anchor.id
      ).length
      const shouldBadge =
        anchorEdge.kind !== 'biological_parent' || otherFatherCount > 0
      singleParentChildren.push(
        shouldBadge
          ? `${child.id}::${parentRoleBadge(
              anchorEdge.kind,
              resolvePerson(index, anchor.id)?.gender ?? 'unknown'
            )}`
          : child.id
      )
    }
  })

  const coupleUnits: FamilyUnitModel[] = spouseRecords.map((spouse, idx) => {
    const spouseEdge = spouseEdges[idx]
    const relationEvents = getSpouses(index, anchor.id).find(
      (edge) => edge.spouseId === spouse.id
    )
    return {
      key: `couple-${spouse.id}`,
      topItem: anchorItem,
      bottomItem: toMemberDisplayItem(
        index,
        spouse,
        clanSurname,
        person.id,
        spouseEdges.length > 1 ? spouseRoleBadge(spouseEdge) : undefined
      ),
      lifecycleEvents: relationEvents
        ? findCoupleLifecycleEvents(index, relationEvents.relation.id)
        : {},
      children: buckets[idx].map((childId) => {
        const child = resolvePerson(index, childId)
        const parentEdge = getParents(index, childId).find(
          (edge) => edge.parentId === anchor.id
        )
        const otherFatherCount = fatherEdges(index, childId).filter(
          (edge) => edge.parentId !== anchor.id
        ).length
        const badge =
          parentEdge &&
          (parentEdge.kind !== 'biological_parent' || otherFatherCount > 0)
            ? parentRoleBadge(
                parentEdge.kind,
                resolvePerson(index, anchor.id)?.gender ?? 'unknown'
              )
            : undefined
        return toMemberDisplayItem(index, child!, clanSurname, person.id, badge)
      }),
    }
  })

  if (singleParentChildren.length > 0) {
    coupleUnits.push({
      key: `single-parent-${anchor.id}`,
      label: '母氏不详 / 单亲',
      topItem: anchorItem,
      lifecycleEvents: {},
      children: singleParentChildren.map((entry) => {
        const [childId, badge] = entry.split('::')
        const child = resolvePerson(index, childId)
        return toMemberDisplayItem(index, child!, clanSurname, person.id, badge)
      }),
    })
  }

  // 2. 父母与兄弟姐妹（配偶的原生父母也通过 getParents 自然读取）
  const primaryEdge = getPrimaryParent(index, person.id)
  const fatherFromPrimary =
    primaryEdge && resolvePerson(index, primaryEdge.parentId)?.gender === 'male'
      ? primaryEdge
      : undefined
  const fatherEdge = fatherEdges(index, person.id)[0] ?? fatherFromPrimary
  const motherEdge = motherEdges(index, person.id)[0]
  const fatherRecord = fatherEdge
    ? resolvePerson(index, fatherEdge.parentId)
    : undefined
  const motherRecord = motherEdge
    ? resolvePerson(index, motherEdge.parentId)
    : undefined

  const fatherItem = fatherRecord
    ? toMemberDisplayItem(index, fatherRecord, clanSurname, person.id)
    : null
  const motherItem = motherRecord
    ? toMemberDisplayItem(index, motherRecord, clanSurname, person.id)
    : null

  const siblingParent = fatherEdge?.parentId ?? motherEdge?.parentId
  const siblingRecords = siblingParent
    ? uniqueIds(getChildren(index, siblingParent).map((edge) => edge.childId))
        .map((id) => resolvePerson(index, id))
        .filter((record): record is PersonRecord => Boolean(record))
        .filter((record) => !isMarriedIn(index, record))
    : []

  const parentLifecycleEvents: CoupleLifecycleEvents =
    fatherRecord && motherRecord
      ? (() => {
          const relation = getSpouses(index, fatherRecord.id).find(
            (edge) => edge.spouseId === motherRecord.id
          )
          return relation
            ? findCoupleLifecycleEvents(index, relation.relation.id)
            : {}
        })()
      : {}

  const topParent = fatherItem ?? motherItem
  const bottomParent = fatherItem && motherItem ? motherItem : undefined

  const parentUnit: FamilyUnitModel | null = topParent
    ? {
        key: `parents-${topParent.personId}-${bottomParent?.personId ?? 'single'}`,
        topItem: topParent,
        bottomItem: bottomParent,
        lifecycleEvents: parentLifecycleEvents,
        children: siblingRecords.map((sib) =>
          toMemberDisplayItem(index, sib, clanSurname, person.id)
        ),
      }
    : null

  const hasSpouseOrChildren = coupleUnits.length > 0
  const hasParentsOrSiblings = parentUnit !== null

  return {
    coupleUnits,
    parentUnit,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: hasSpouseOrChildren || hasParentsOrSiblings,
  }
}

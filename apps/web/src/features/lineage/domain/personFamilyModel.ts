import {
  buildPersonFamilyGroups,
  isParentChildRelationKind,
  PARENT_CHILD_RELATION_LABELS,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveEventPlaceText,
  resolveParentChildRelationLabel,
  type CorePerson,
  type CorePersonEvent,
  type CoreRelation,
  type ParentChildRelationKind,
  type Topology,
} from '@yunpu/genealogy-core';
import { formatGenealogyDate, type GenealogyDate } from '../../date-input';
import { formatGenealogyPlace, type GenealogyPlace } from '../../place-input';
import type { PersonDto } from '../api';
import type { PersonGender } from '../types';
import { extractGregorianYear, extractYearLabel } from '../utils/dateRange';
import {
  formatPersonLifespan,
  getPersonAvatarUrl,
  getPersonGender,
} from '../utils/personDisplay';
import {
  getChildren,
  getParents,
  getSpouses,
  type IndexPersonEvent,
  type LineageGraphIndex,
} from './lineageGraphIndex';

export {
  PARENT_CHILD_RELATION_LABELS,
  PARENT_CHILD_RELATION_OPTIONS,
  resolveParentChildRelationLabel,
  type ParentChildRelationKind,
};

export interface CoupleLifecycleEventSummary {
  id: string;
  relationId: string;
  type: 'marriage' | 'divorce';
  subType?: string | null;
  label: '结婚' | '离婚';
  structuredDate: GenealogyDate | null;
  place?: string | null;
  structuredPlace: GenealogyPlace | null;
  cause?: string | null;
  agency?: string | null;
  source?: string | null;
  dateText: string;
  placeText: string;
  description: string;
  summaryText: string;
}

export interface CoupleLifecycleEvents {
  marriage?: CoupleLifecycleEventSummary;
  divorce?: CoupleLifecycleEventSummary;
  /** 按时间顺序排列的全部婚离事件（支持同对配偶先结后离、离异复婚，ADR-0035） */
  events?: CoupleLifecycleEventSummary[];
}

export interface FamilyTableRow {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: PersonGender;
  genderLabel: string;
  /** 左侧「关系」列称谓：父亲/母亲/父母、大哥/二哥/三弟/弟弟/大姐/妹妹/同胞、配偶、长子/次子/之子… */
  roleLabel: string;
  /** 右侧关系词：父母与儿女为 13 项传统世系词（生子/养子/出嗣…），配偶为「结婚」/「离婚」，兄妹为空串 */
  relationLabel: string;
  /** 父母与儿女行携带，用于悬停行内编辑 13 项亲子关系类型 */
  editableRelation?: {
    relationId: string;
    kind: ParentChildRelationKind;
    toRoleLabel: string;
  };
  /** 仅配偶行携带：显式配偶关系 ID，供事件弹窗与夫妻时间线使用 */
  relationId?: string;
  /** 仅配偶行携带：按时间顺序排列的婚离事件摘要 */
  lifecycleEvents?: CoupleLifecycleEvents;
  /** 父母/兄妹/儿女为生卒年份与年龄，配偶为婚离年份（YYYY / YYYY - YYYY），未知则为空字符串 */
  lifespan: string;
  /** 公历出生年份（缺失则为 null），用于判断排行调整入口显示与防逆序兜底校验 */
  birthYear: number | null;
}

export interface SiblingRankReorderContext {
  anchorParentId: string;
  anchorParentName: string;
  /** 主父母名下完整同胞列表（含本人），按当前生效顺序排列 */
  rows: FamilyTableRow[];
}

export interface PersonFamilyModel {
  /** ADR-0087 四组表格数据（顺序固定为：父母 → 兄妹 → 配偶 → 儿女） */
  parents: FamilyTableRow[];
  siblings: FamilyTableRow[];
  spouses: FamilyTableRow[];
  children: FamilyTableRow[];
  /** 从「兄妹」入口调整排行时的上下文（归属主父母，含本人）；无父母或同胞不足 2 人时为空 */
  siblingReorder?: SiblingRankReorderContext;
  hasAnyFamily: boolean;
  /** 去重后的非本人家庭成员总数，供折叠态摘要展示 */
  totalMemberCount: number;
}

function formatGenderSrLabel(gender: PersonGender): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '性别不详';
}

function toTableRow(
  p: PersonDto,
  displayName: string,
  roleLabel: string,
  relationLabel: string,
  projectId?: string,
  options?: {
    editableRelation?: FamilyTableRow['editableRelation'];
    relationId?: string;
    lifecycleEvents?: CoupleLifecycleEvents;
    lifespanOverride?: string;
  },
): FamilyTableRow {
  const gender = getPersonGender(p);
  const editableRelation = options?.editableRelation;
  return {
    key: editableRelation
      ? `${p.id}-${editableRelation.relationId}`
      : options?.relationId
        ? `${p.id}-${options.relationId}`
        : p.id,
    personId: p.id,
    displayName: displayName || '未命名',
    avatarUrl: getPersonAvatarUrl(projectId, p),
    gender,
    genderLabel: formatGenderSrLabel(gender),
    roleLabel,
    relationLabel,
    ...(editableRelation ? { editableRelation } : {}),
    ...(options?.relationId ? { relationId: options.relationId } : {}),
    ...(options?.lifecycleEvents
      ? { lifecycleEvents: options.lifecycleEvents }
      : {}),
    lifespan:
      options?.lifespanOverride !== undefined
        ? options.lifespanOverride
        : formatPersonLifespan(p, { emptyFallback: 'blank' }),
    birthYear: typeof p.birthYear === 'number' ? p.birthYear : null,
  };
}

function buildRelationLifecycleSummary(
  relationId: string,
  ev: IndexPersonEvent,
): CoupleLifecycleEventSummary | undefined {
  if (ev.type !== 'marriage' && ev.type !== 'divorce') return undefined;
  const structuredDate = (ev.structuredDate as GenealogyDate | null) ?? null;
  const structuredPlace = (ev.structuredPlace as GenealogyPlace | null) ?? null;
  const place = ev.place?.trim() || null;
  const cause = ev.cause?.trim() || null;
  const agency = ev.agency?.trim() || null;
  const source = ev.source?.trim() || null;
  const dateText = structuredDate
    ? formatGenealogyDate(structuredDate).trim()
    : '';
  const placeText = resolveEventPlaceText(
    { place, structuredPlace },
    formatGenealogyPlace,
  );
  const description = ev.description?.trim() || '';
  const parts = [
    dateText,
    placeText,
    !dateText && !placeText ? (cause || description) : '',
  ].filter(Boolean);
  if (parts.length === 0) return undefined;
  return {
    id: ev.id,
    relationId: ev.relationId ?? relationId,
    type: ev.type,
    subType: ev.subType ?? null,
    label: ev.type === 'marriage' ? '结婚' : '离婚',
    structuredDate,
    place,
    structuredPlace,
    cause,
    agency,
    source,
    dateText,
    placeText,
    description,
    summaryText: parts.join(' · '),
  };
}

export function lifecycleEventsFromRelation(
  graphIndex: LineageGraphIndex,
  relationId: string | undefined,
): CoupleLifecycleEvents {
  if (!relationId) return {};
  const relEvents = graphIndex.eventsByRelation.get(relationId) ?? [];
  if (relEvents.length === 0) return {};
  const sorted = relEvents
    .filter((e) => e.type === 'marriage' || e.type === 'divorce')
    .map((ev, idx) => {
      const year = extractGregorianYear(
        (ev.structuredDate as GenealogyDate | null) ?? null,
      );
      return { ev, year, idx };
    })
    .sort((a, b) => {
      const aHas = a.year !== null ? 0 : 1;
      const bHas = b.year !== null ? 0 : 1;
      if (aHas !== bHas) return aHas - bHas;
      if (a.year !== null && b.year !== null && a.year !== b.year) {
        return a.year - b.year;
      }
      return (a.ev.sortOrder ?? a.idx) - (b.ev.sortOrder ?? b.idx);
    });

  const summaries = sorted
    .map(({ ev }) => buildRelationLifecycleSummary(relationId, ev))
    .filter((item): item is CoupleLifecycleEventSummary => Boolean(item));

  if (summaries.length === 0) return {};
  const marriage = summaries.find((e) => e.type === 'marriage');
  const divorce = summaries.find((e) => e.type === 'divorce');
  return {
    ...(marriage ? { marriage } : {}),
    ...(divorce ? { divorce } : {}),
    events: summaries,
  };
}

/**
 * Web 端家庭成员模型适配器：
 * 父母主脉排序、兄妹分组与排行、配偶与儿女去重全部委托 `@yunpu/genealogy-core` 的
 * `buildPersonFamilyGroups`（ADR-0085 单一真源），本层仅补充 Web 专属字段
 * （头像 URL、可编辑亲子关系、夫妻婚离事件摘要与结构化历法生卒文案）。
 */
export function derivePersonFamilyModel(
  person: PersonDto,
  allPersons: PersonDto[],
  clanSurname: string,
  graphIndex: LineageGraphIndex,
  projectId?: string,
): PersonFamilyModel {
  const recordById = new Map<string, PersonDto>(
    allPersons.map((p) => [p.id, p]),
  );
  recordById.set(person.id, person);

  const spouseEdges = getSpouses(graphIndex, person.id);
  const parentEdges = getParents(graphIndex, person.id);
  const childEdges = getChildren(graphIndex, person.id);

  const coupleEvents: CorePersonEvent[] = [];
  const personRelations: CoreRelation[] = [];
  const parentEdgeById = new Map<string, (typeof parentEdges)[number]>();
  const childEdgeById = new Map<string, (typeof childEdges)[number]>();
  const spouseEdgeById = new Map<string, (typeof spouseEdges)[number]>();

  for (const edge of parentEdges) {
    personRelations.push(edge.relation as unknown as CoreRelation);
    if (!parentEdgeById.has(edge.parentId)) {
      parentEdgeById.set(edge.parentId, edge);
    }
  }
  for (const edge of childEdges) {
    personRelations.push(edge.relation as unknown as CoreRelation);
    if (!childEdgeById.has(edge.childId)) {
      childEdgeById.set(edge.childId, edge);
    }
  }
  for (const edge of spouseEdges) {
    personRelations.push(edge.relation as unknown as CoreRelation);
    if (!spouseEdgeById.has(edge.spouseId)) {
      spouseEdgeById.set(edge.spouseId, edge);
    }
    const relEvents = graphIndex.eventsByRelation.get(edge.relation.id) ?? [];
    for (const ev of relEvents) {
      coupleEvents.push(ev as unknown as CorePersonEvent);
    }
  }

  const formatWebYear = (date: unknown): string =>
    date ? extractYearLabel(date as GenealogyDate).trim() : '';

  const baseTopology = graphIndex.topology;
  const enrichedPersonById = new Map<string, CorePerson>(
    baseTopology.personById,
  );
  for (const [id, dto] of recordById) {
    enrichedPersonById.set(id, dto as unknown as CorePerson);
  }
  const topologyForFamily: Topology = {
    ...baseTopology,
    personById: enrichedPersonById,
  };

  const coreGroups = buildPersonFamilyGroups(
    person.id,
    topologyForFamily,
    clanSurname,
    coupleEvents,
    personRelations,
    { formatDate: formatWebYear },
  );

  const parents: FamilyTableRow[] = [];
  for (const row of coreGroups.parents) {
    const parentRecord = recordById.get(row.id);
    if (!parentRecord) continue;
    const edge = parentEdgeById.get(row.id);
    const relationId = row.relationId ?? edge?.relation.id;
    const kind: ParentChildRelationKind =
      row.kind ??
      (edge && isParentChildRelationKind(edge.kind)
        ? edge.kind
        : 'biological_parent');
    parents.push(
      toTableRow(
        parentRecord,
        row.displayName,
        row.roleLabel,
        row.relationLabel,
        projectId,
        {
          ...(relationId
            ? {
                editableRelation: {
                  relationId,
                  kind,
                  toRoleLabel: row.relationLabel,
                },
              }
            : {}),
        },
      ),
    );
  }

  const siblings: FamilyTableRow[] = [];
  for (const row of coreGroups.siblings) {
    const sibRecord = recordById.get(row.id);
    if (!sibRecord) continue;
    siblings.push(
      toTableRow(
        sibRecord,
        row.displayName,
        row.roleLabel,
        row.relationLabel,
        projectId,
      ),
    );
  }

  const spouses: FamilyTableRow[] = [];
  for (const row of coreGroups.spouses) {
    const spRecord = recordById.get(row.id);
    if (!spRecord) continue;
    const relationId = row.relationId ?? spouseEdgeById.get(row.id)?.relation.id;
    const lifecycleEvents = lifecycleEventsFromRelation(graphIndex, relationId);
    spouses.push(
      toTableRow(
        spRecord,
        row.displayName,
        row.roleLabel,
        row.relationLabel,
        projectId,
        {
          relationId,
          lifecycleEvents,
          lifespanOverride: row.lifespan,
        },
      ),
    );
  }

  const children: FamilyTableRow[] = [];
  for (const row of coreGroups.children) {
    const childRecord = recordById.get(row.id);
    if (!childRecord) continue;
    const edge = childEdgeById.get(row.id);
    const relationId = row.relationId ?? edge?.relation.id;
    const kind: ParentChildRelationKind =
      row.kind ??
      (edge && isParentChildRelationKind(edge.kind)
        ? edge.kind
        : 'biological_parent');
    children.push(
      toTableRow(
        childRecord,
        row.displayName,
        row.roleLabel,
        row.relationLabel,
        projectId,
        {
          ...(relationId
            ? {
                editableRelation: {
                  relationId,
                  kind,
                  toRoleLabel: row.relationLabel,
                },
              }
            : {}),
        },
      ),
    );
  }

  let siblingReorder: SiblingRankReorderContext | undefined;
  const anchorParent = coreGroups.parents[0];
  if (anchorParent && siblings.length > 0) {
    const anchorChildRelations: CoreRelation[] = getChildren(
      graphIndex,
      anchorParent.id,
    ).map((edge) => edge.relation as unknown as CoreRelation);
    const anchorGroups = buildPersonFamilyGroups(
      anchorParent.id,
      topologyForFamily,
      clanSurname,
      [],
      anchorChildRelations,
      { formatDate: formatWebYear },
    );
    const anchorRows: FamilyTableRow[] = [];
    for (const row of anchorGroups.children) {
      const childRecord = recordById.get(row.id);
      if (!childRecord) continue;
      anchorRows.push(
        toTableRow(
          childRecord,
          row.displayName,
          row.roleLabel,
          row.relationLabel,
          projectId,
        ),
      );
    }
    if (
      anchorRows.length >= 2 &&
      anchorRows.some((r) => r.personId === person.id)
    ) {
      siblingReorder = {
        anchorParentId: anchorParent.id,
        anchorParentName: anchorParent.displayName,
        rows: anchorRows,
      };
    }
  }

  const memberIds = new Set<string>();
  for (const row of [...parents, ...siblings, ...spouses, ...children]) {
    memberIds.add(row.personId);
  }

  return {
    parents,
    siblings,
    spouses,
    children,
    ...(siblingReorder ? { siblingReorder } : {}),
    hasAnyFamily: memberIds.size > 0,
    totalMemberCount: memberIds.size,
  };
}

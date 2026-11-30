import type { GenealogyDate } from '../../date-input/date.types';
import type { PersonRecord } from '../types';
import { formatGivenName } from '../utils/nameUtils';
import {
  computeAutoRankLabel,
  getDerivedChildren,
  getDerivedSpouses,
  getExtraRelationBadge,
} from '../utils/personHelpers';
import {
  type CoupleLifecycleEvents,
  findCoupleLifecycleEvents,
} from '../utils/personMarriageEvents';
import { extractYearLabel } from '../utils/dateRange';

export interface FamilyMemberDisplayItem {
  key: string;
  personId: string;
  displayName: string;
  avatarUrl?: string;
  gender: 'male' | 'female' | 'unknown';
  genderLabel: string;
  lifespan: string;
  badges: string[];
  isFocus: boolean;
}

interface FamilyCoupleUnit {
  key: string;
  topItem: FamilyMemberDisplayItem;
  spouseItem?: FamilyMemberDisplayItem;
  lifecycleEvents: CoupleLifecycleEvents;
  children: FamilyMemberDisplayItem[];
}

interface FamilyParentUnit {
  key: string;
  topItem: FamilyMemberDisplayItem;
  bottomItem?: FamilyMemberDisplayItem;
  lifecycleEvents: CoupleLifecycleEvents;
  children: FamilyMemberDisplayItem[];
}

export interface PersonFamilyModel {
  coupleUnits: FamilyCoupleUnit[];
  parentUnit: FamilyParentUnit | null;
  hasSpouseOrChildren: boolean;
  hasParentsOrSiblings: boolean;
  hasAnyFamily: boolean;
}

function formatLifespanYear(structuredDate?: GenealogyDate | null): string {
  const label = extractYearLabel(structuredDate).trim();
  if (!label) return '';
  return /^-?\d+$/.test(label) ? `${label}年` : label;
}

function formatLifespan(p: PersonRecord): string {
  const birth = formatLifespanYear(p.birth?.structuredDate);
  const death =
    p.status === 'living'
      ? '存'
      : formatLifespanYear(p.death?.structuredDate) || '歿';

  if (birth) return `${birth}–${death}`;
  if (death !== '存' && death !== '歿') return `–${death}`;
  return death;
}

function formatGenderSrLabel(gender: 'male' | 'female' | 'unknown'): string {
  if (gender === 'male') return '男';
  if (gender === 'female') return '女';
  return '性别不详';
}

function formatFullDisplayName(p: PersonRecord, clanSurname: string): string {
  const isSpouse = Boolean(p.spouseOfId);
  const effectiveSurname = isSpouse
    ? p.surname?.trim() || ''
    : p.surname?.trim() || clanSurname;
  const baseName = isSpouse
    ? [
        effectiveSurname && !p.name.startsWith(effectiveSurname)
          ? effectiveSurname
          : '',
        p.name,
      ].join('') || '配偶'
    : formatGivenName(p.name, effectiveSurname);
  return [baseName, p.nameSuffix?.trim() || ''].join('') || '未命名';
}

function toMemberDisplayItem(
  p: PersonRecord,
  livePersons: PersonRecord[],
  clanSurname: string,
  focusPersonId: string
): FamilyMemberDisplayItem {
  const rankLabel = p.spouseOfId
    ? ''
    : !p.fatherId && p.relationTitle?.trim()
      ? p.relationTitle.trim()
      : computeAutoRankLabel(p, livePersons);
  const extraRel = getExtraRelationBadge(p);
  const badges = [rankLabel, extraRel].filter((b): b is string => Boolean(b));

  return {
    key: p.id,
    personId: p.id,
    displayName: formatFullDisplayName(p, clanSurname),
    avatarUrl: p.avatarUrl,
    gender: p.gender,
    genderLabel: formatGenderSrLabel(p.gender),
    lifespan: formatLifespan(p),
    badges,
    isFocus: p.id === focusPersonId,
  };
}

export function derivePersonFamilyModel(
  person: PersonRecord,
  allPersons: PersonRecord[],
  clanSurname: string = ''
): PersonFamilyModel {
  const exists = allPersons.some((p) => p.id === person.id);
  const livePersons = exists
    ? allPersons.map((p) => (p.id === person.id ? person : p))
    : [...allPersons, person];

  // 1. 配偶与子女
  const primaryId = person.spouseOfId || person.id;
  const primaryPerson =
    livePersons.find((p) => p.id === primaryId) || person;

  const spouseRecords = getDerivedSpouses(livePersons, primaryPerson.id);
  const ownChildrenRecords = getDerivedChildren(livePersons, primaryPerson.id);

  const primaryItem = toMemberDisplayItem(
    primaryPerson,
    livePersons,
    clanSurname,
    person.id
  );

  let coupleUnits: FamilyCoupleUnit[] = [];
  if (spouseRecords.length > 0) {
    const buckets: PersonRecord[][] = spouseRecords.map(() => []);
    ownChildrenRecords.forEach((child) => {
      let matchedIndex = -1;
      if (child.motherId) {
        matchedIndex = spouseRecords.findIndex((sp) => sp.id === child.motherId);
      }
      if (matchedIndex === -1) {
        matchedIndex = 0;
      }
      buckets[matchedIndex].push(child);
    });

    coupleUnits = spouseRecords.map((sp, idx) => ({
      key: `couple-${sp.id}`,
      topItem: primaryItem,
      spouseItem: toMemberDisplayItem(sp, livePersons, clanSurname, person.id),
      lifecycleEvents: findCoupleLifecycleEvents(
        primaryPerson,
        sp,
        spouseRecords.length,
        clanSurname
      ),
      children: buckets[idx].map((child) =>
        toMemberDisplayItem(child, livePersons, clanSurname, person.id)
      ),
    }));
  } else if (ownChildrenRecords.length > 0) {
    coupleUnits = [
      {
        key: 'couple-primary-only',
        topItem: primaryItem,
        lifecycleEvents: {},
        children: ownChildrenRecords.map((child) =>
          toMemberDisplayItem(child, livePersons, clanSurname, person.id)
        ),
      },
    ];
  }

  // 2. 父母与兄弟姐妹
  const fatherRecord = person.fatherId
    ? livePersons.find((p) => p.id === person.fatherId) || null
    : null;
  const parentSpouses = fatherRecord
    ? getDerivedSpouses(livePersons, fatherRecord.id)
    : [];
  const matchedMotherRecord = person.motherId
    ? parentSpouses.find((m) => m.id === person.motherId) ||
      livePersons.find((m) => m.id === person.motherId) ||
      null
    : parentSpouses[0] || null;

  const fatherItem = fatherRecord
    ? toMemberDisplayItem(fatherRecord, livePersons, clanSurname, person.id)
    : null;
  const motherItem = matchedMotherRecord
    ? toMemberDisplayItem(
        matchedMotherRecord,
        livePersons,
        clanSurname,
        person.id
      )
    : null;

  const siblingRecords = fatherRecord
    ? getDerivedChildren(livePersons, fatherRecord.id)
    : matchedMotherRecord
      ? livePersons.filter(
          (p) => !p.spouseOfId && p.motherId === matchedMotherRecord.id
        )
      : [];

  const siblingItems = siblingRecords.map((sib) =>
    toMemberDisplayItem(sib, livePersons, clanSurname, person.id)
  );

  const parentLifecycleEvents: CoupleLifecycleEvents =
    fatherRecord &&
    matchedMotherRecord &&
    matchedMotherRecord.spouseOfId === fatherRecord.id
      ? findCoupleLifecycleEvents(
          fatherRecord,
          matchedMotherRecord,
          Math.max(1, parentSpouses.length),
          clanSurname
        )
      : {};

  const topParent = fatherItem || motherItem;
  const bottomParent = fatherItem && motherItem ? motherItem : undefined;

  const parentUnit: FamilyParentUnit | null = topParent
    ? {
        key: `parents-${topParent.personId}-${bottomParent?.personId ?? 'single'}`,
        topItem: topParent,
        bottomItem: bottomParent,
        lifecycleEvents: parentLifecycleEvents,
        children: siblingItems,
      }
    : null;

  const hasSpouseOrChildren = coupleUnits.length > 0;
  const hasParentsOrSiblings = parentUnit !== null;

  return {
    coupleUnits,
    parentUnit,
    hasSpouseOrChildren,
    hasParentsOrSiblings,
    hasAnyFamily: hasSpouseOrChildren || hasParentsOrSiblings,
  };
}

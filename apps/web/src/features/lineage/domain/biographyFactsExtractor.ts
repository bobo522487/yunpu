import type {
  BookBiographyItemFormat,
  BookBirthDateFormat,
  BookPunctuationStyle,
} from '@yunpu/shared';
import { formatGenealogyDate } from '../../date-input';
import { formatGenealogyPlace } from '../../place-input';
import type { PersonDto, PersonEventDto } from '../api';
import type { PersonEventType } from '../types';
import { extractGregorianYear } from '../utils/dateRange';
import { formatGivenName } from '../utils/nameUtils';
import { getPersonAliasItems } from '../utils/personAliases';
import {
  getPersonGeneration,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
  normalizeEventType,
} from '../utils/personDisplay';
import {
  type BiographyAgeConvention,
  computeUnifiedAge,
  formatBiographyVitalDate,
  formatBurialLocation,
  type FormattedBiographyDate,
} from './biographyChronology';
import {
  formatBioDate,
  formatBirthPhrase,
  formatSpouseFullName,
  joinWithPunctuationStyle,
  stripTrailingPunctuation,
} from './biographyTypes';
import {
  getParents,
  isAttachedSpouseNode,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
  toChineseNumber,
} from './lineageGraphIndex';

/**
 * 人物传记事实提取器（称谓/别名、排行、子女、生平履历预算裁剪与生卒葬快照，P3-2B）。
 */

const LIFE_EVENT_EXCLUDE = new Set<PersonEventType>([
  'birth',
  'death',
  'burial',
  'cremation',
  'marriage',
  'divorce',
  'engagement',
  'annulment',
]);

const LIFE_EVENT_PRIORITY: Partial<Record<PersonEventType, number>> = {
  career: 3,
  education: 3,
  graduation: 3,
  degree: 3,
  military_service: 3,
  residence: 2,
  emigration: 2,
  immigration: 2,
  retirement: 2,
  adoption: 1,
  other: 1,
};

const LIFE_EVENT_LABELS: Partial<Record<PersonEventType, string>> = {
  education: '求学',
  graduation: '毕业',
  degree: '获学位',
  career: '任职',
  military_service: '服役',
  retirement: '退休',
  residence: '居住',
  emigration: '迁出',
  immigration: '迁入',
  adoption: '过继',
};

export type LifeFactBucket = 'education' | 'career' | 'residence' | 'other_facts';

const EVENT_TYPE_TO_BUCKET: Partial<Record<PersonEventType, LifeFactBucket>> = {
  education: 'education',
  graduation: 'education',
  degree: 'education',
  career: 'career',
  military_service: 'career',
  retirement: 'career',
  residence: 'residence',
  emigration: 'residence',
  immigration: 'residence',
  adoption: 'other_facts',
  other: 'other_facts',
};

export interface PackedLifeFact {
  text: string;
  priority: number;
  year: number;
  index: number;
  bucket: LifeFactBucket;
}

export interface AliasBuckets {
  zi: string[];
  hao: string[];
  commonNames: string[];
  posthumous: string[];
  otherNames: string[];
}

export function formatHeaderAliases(person: PersonDto): {
  headerAliases: string[];
  posthumousAliases: string[];
} {
  const items = getPersonAliasItems(person);
  const headerAliases: string[] = [];
  const posthumousAliases: string[] = [];
  for (const item of items) {
    const fullName = [item.surname?.trim(), item.name?.trim()]
      .filter(Boolean)
      .join('');
    if (!fullName) continue;
    const type = item.type?.trim();
    if (
      type === '字' ||
      type === '号' ||
      type === '常用名' ||
      type === '曾用名' ||
      type === '乳名' ||
      type === '谱名'
    ) {
      headerAliases.push(
        fullName.startsWith(type) ? fullName : `${type}${fullName}`,
      );
    } else if (type === '谥号' || type === '谥') {
      posthumousAliases.push(
        fullName.startsWith('谥') ? fullName : `谥${fullName}`,
      );
    } else {
      headerAliases.push(fullName);
    }
  }
  return { headerAliases, posthumousAliases };
}

export function extractAliasBuckets(person: PersonDto): AliasBuckets {
  const buckets: AliasBuckets = {
    zi: [],
    hao: [],
    commonNames: [],
    posthumous: [],
    otherNames: [],
  };
  const items = getPersonAliasItems(person);
  const extraNames: string[] = [];
  for (const item of items) {
    const fullName = [item.surname?.trim(), item.name?.trim()]
      .filter(Boolean)
      .join('');
    if (!fullName) continue;
    const type = item.type?.trim() || '';
    if (type === '字') {
      buckets.zi.push(fullName.replace(/^字/, '').trim() || fullName);
    } else if (type === '号') {
      buckets.hao.push(fullName.replace(/^号/, '').trim() || fullName);
    } else if (type === '常用名' || type === '常用名（身份证名）') {
      const cleaned = fullName.replace(/^常用名[：:]?/, '').trim() || fullName;
      buckets.commonNames.push(cleaned);
    } else if (type === '谥号' || type === '谥') {
      buckets.posthumous.push(
        fullName.replace(/^谥号?/, '').trim() || fullName,
      );
    } else if (
      type === '曾用名' ||
      type === '乳名' ||
      type === '谱名' ||
      type === '别名' ||
      type === '又名'
    ) {
      const cleaned =
        fullName
          .replace(/^(?:曾用名|乳名|谱名|别名|又名)[：:]?/, '')
          .trim() || fullName;
      extraNames.push(cleaned);
    } else {
      extraNames.push(fullName);
    }
  }
  buckets.otherNames = Array.from(
    new Set([...buckets.commonNames, ...extraNames]),
  );
  return buckets;
}

function collectLifeFactCandidates(
  events: readonly PersonEventDto[],
  options: { excludeOtherFactsBucket: boolean; seen: Set<string> },
): PackedLifeFact[] {
  const candidates: PackedLifeFact[] = [];
  events.forEach((ev, index) => {
    const evType = normalizeEventType(ev.type);
    if (LIFE_EVENT_EXCLUDE.has(evType)) return;
    const bucket = EVENT_TYPE_TO_BUCKET[evType] ?? 'other_facts';
    if (options.excludeOtherFactsBucket && bucket === 'other_facts') return;

    const dateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate, { includeTime: false }).trim()
      : '';
    const placeText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const descText = ev.description
      ? stripTrailingPunctuation(ev.description)
      : '';
    const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';

    if (!dateText && !placeText && !descText && !customLabel) return;

    const eventLabel = customLabel || LIFE_EVENT_LABELS[evType] || '';
    const needLabel =
      Boolean(eventLabel) &&
      (!descText ||
        (!descText.startsWith(eventLabel) &&
          !descText.startsWith(eventLabel[0])));
    const rawClause = [
      dateText,
      needLabel ? eventLabel : '',
      placeText,
      descText,
    ]
      .filter(Boolean)
      .join('');
    const clause = stripTrailingPunctuation(rawClause);
    if (!clause || options.seen.has(clause)) return;
    options.seen.add(clause);

    const year = extractGregorianYear(ev.structuredDate) ?? -999999;
    candidates.push({
      text: clause,
      priority: LIFE_EVENT_PRIORITY[evType] ?? 1,
      year,
      index,
      bucket,
    });
  });
  return candidates;
}

function selectFactsWithinBudget(
  candidates: readonly PackedLifeFact[],
  budget: number,
  initialUsedChars = 0,
): PackedLifeFact[] {
  if (candidates.length === 0) return [];
  // 按优先级降序 -> 年份倒序（近期优先）-> 原顺序倒序选取整条履历，严格控制在预算字数内不截断半句
  const ranked = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.year !== a.year) return b.year - a.year;
    return b.index - a.index;
  });

  const picked: PackedLifeFact[] = [];
  let usedChars = initialUsedChars;
  for (const item of ranked) {
    const sepLen = usedChars > 0 ? 1 : 0;
    if (usedChars + sepLen + item.text.length <= budget) {
      picked.push(item);
      usedChars += sepLen + item.text.length;
    }
  }
  picked.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.index - b.index;
  });
  return picked;
}

export function buildLifeFactsSentence(
  person: PersonDto,
  budget: number,
): string {
  const candidates = collectLifeFactCandidates(person.events ?? [], {
    excludeOtherFactsBucket: true,
    seen: new Set<string>(),
  });
  const picked = selectFactsWithinBudget(candidates, budget, 0);
  return picked.length > 0 ? picked.map((item) => item.text).join('；') : '';
}

export function buildCategorizedLifeFacts(
  person: PersonDto,
  budget: number,
): Record<LifeFactBucket, string> {
  const buckets: Record<LifeFactBucket, string[]> = {
    education: [],
    career: [],
    residence: [],
    other_facts: [],
  };
  const seen = new Set<string>();

  // 1) 非敏感人物属性（严格排除 phone / wechat / email / address）
  for (const attr of person.attributes ?? []) {
    const val = stripTrailingPunctuation(attr.valuePlain || '');
    if (!val || seen.has(val)) continue;
    if (attr.kind === 'education_level') {
      seen.add(val);
      buckets.education.push(val);
    } else if (attr.kind === 'occupation') {
      seen.add(val);
      buckets.career.push(val);
    } else if (attr.kind === 'custom') {
      const label = attr.label?.trim();
      const clause = label ? `${label}${val}` : val;
      if (!seen.has(clause)) {
        seen.add(clause);
        buckets.other_facts.push(clause);
      }
    }
  }

  // 2) 非生卒婚葬事件，按优先级与时间线打包
  const candidates = collectLifeFactCandidates(person.events ?? [], {
    excludeOtherFactsBucket: false,
    seen,
  });
  const initialUsedChars = Object.values(buckets)
    .flat()
    .reduce((acc, text) => acc + text.length, 0);
  const picked = selectFactsWithinBudget(candidates, budget, initialUsedChars);

  for (const item of picked) {
    buckets[item.bucket].push(item.text);
  }

  return {
    education: buckets.education.join('；'),
    career: buckets.career.join('；'),
    residence: buckets.residence.join('；'),
    other_facts: buckets.other_facts.join('；'),
  };
}

export function buildRankText(
  person: PersonDto,
  isSpouse: boolean,
  effectiveSurname: string,
  generation: number,
  graphIndex: LineageGraphIndex,
  personById: Map<string, PersonDto>,
  topology: ReadModelTopologyLookups,
): string {
  if (person.relationTitle?.trim()) {
    return person.relationTitle.trim();
  }
  const parentEdges = getParents(graphIndex, person.id);
  const fatherEdge =
    parentEdges.find(
      (edge) =>
        edge.roleLabel?.includes('父') ||
        personById.get(edge.parentId)?.sex === 'male',
    ) ?? parentEdges[0];
  const father = fatherEdge ? (personById.get(fatherEdge.parentId) ?? null) : null;
  const fatherName = father
    ? formatGivenName(getPersonGivenName(father), effectiveSurname)
    : '';
  const resolvedRank = topology.getRankLabel(person.id);

  if (fatherName && !isSpouse) {
    if (fatherEdge?.kind === 'ritual_heir') {
      return `出嗣${fatherName}`;
    }
    if (fatherEdge?.kind === 'adoptive_parent') {
      return `养于${fatherName}`;
    }
    const displayRank =
      resolvedRank || (person.sex === 'female' ? '女' : '子');
    // Keep the leading 之 on derived 之子/之女 (ADR-0123): 行传体例为「父之子」，
    // 单子女不再被削成「德明男 / 德明子」。长子/次子等与回退「子/女」无前导之，不受影响。
    return `${fatherName}${displayRank}`;
  }
  if (
    !isSpouse &&
    generation <= Math.max(1, graphIndex.startGeneration || 1) &&
    parentEdges.length === 0
  ) {
    return '开基始祖';
  }
  return '';
}

export function buildChildrenSentence(
  person: PersonDto,
  effectiveSurname: string,
  topology: ReadModelTopologyLookups,
  childrenPunctuation?: BookPunctuationStyle,
): string {
  const children = topology.getChildren(person.id);
  const sons = children.filter((c) => c.sex !== 'female');
  const daughters = children.filter((c) => c.sex === 'female');
  const childSep =
    childrenPunctuation === 'space'
      ? ' '
      : childrenPunctuation === 'none'
        ? ''
        : '、';
  const childSegments: string[] = [];
  if (sons.length > 0) {
    const sonNames = sons
      .map((s) => formatGivenName(getPersonGivenName(s), effectiveSurname))
      .filter(Boolean);
    if (sonNames.length > 0) {
      childSegments.push(
        `${toChineseNumber(sons.length)}子${sonNames.join(childSep)}`,
      );
    }
  }
  if (daughters.length > 0) {
    const daughterNames = daughters
      .map((d) => formatGivenName(getPersonGivenName(d), effectiveSurname))
      .filter(Boolean);
    if (daughterNames.length > 0) {
      childSegments.push(
        `${toChineseNumber(daughters.length)}女${daughterNames.join(childSep)}`,
      );
    }
  }
  if (childSegments.length === 0) return '';
  return joinWithPunctuationStyle(childSegments, childrenPunctuation, '，', '');
}

export interface PersonIdentityContext {
  isSpouse: boolean;
  effectiveSurname: string;
  generation: number;
  genLabel: string;
  nameLabel: string;
  birthEv: PersonEventDto | undefined;
  birthYear: number | null;
}

export function resolvePersonIdentityContext(
  person: PersonDto,
  graphIndex: LineageGraphIndex,
  clanSurname: string,
): PersonIdentityContext {
  const isSpouse = isAttachedSpouseNode(graphIndex, person.id);
  const effectiveSurname = isSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname;
  const generation = getPersonGeneration(person.id, graphIndex);
  const genLabel = generation >= 1 ? `第${toChineseNumber(generation)}世` : '';
  const nameLabel = isSpouse
    ? formatSpouseFullName(person)
    : formatGivenName(getPersonGivenName(person), effectiveSurname) ||
      person.displayName.trim() ||
      '未命名';
  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthYear =
    extractGregorianYear(birthEv?.structuredDate) ?? person.birthYear ?? null;
  return {
    isSpouse,
    effectiveSurname,
    generation,
    genLabel,
    nameLabel,
    birthEv,
    birthYear,
  };
}

export interface PersonVitalSnapshot {
  birthEv: PersonEventDto | undefined;
  birthFormatted: FormattedBiographyDate | null;
  birthPlace: string;
  deathEv: PersonEventDto | undefined;
  burialEv: PersonEventDto | undefined;
  deathFormatted: FormattedBiographyDate | null;
  deathPlace: string;
  burialDate: string;
  burialPlace: string;
  derivedAge: number | null;
}

export function extractPersonVitalSnapshot(
  person: PersonDto,
  ageConvention: BiographyAgeConvention = 'virtual',
): PersonVitalSnapshot {
  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthFormatted = formatBiographyVitalDate(
    birthEv,
    person.birthYear,
    'birth',
    { isLiving: Boolean(person.isLiving) },
  );
  const birthPlace = getPersonPlaceDisplay(person, 'birth').trim();
  const deathEv = !person.isLiving
    ? getPersonVitalEvent(person, 'death')
    : undefined;
  const burialEv = !person.isLiving
    ? getPersonVitalEvent(person, 'burial')
    : undefined;
  const deathFormatted = !person.isLiving
    ? formatBiographyVitalDate(deathEv, person.deathYear, 'death', {
        isLiving: false,
      })
    : null;
  const deathPlace = !person.isLiving
    ? getPersonPlaceDisplay(person, 'death').trim()
    : '';
  const burialDate = !person.isLiving ? formatBioDate(burialEv, null) : '';
  const burialPlace = !person.isLiving
    ? formatBurialLocation(burialEv, getPersonPlaceDisplay(person, 'burial'))
    : '';
  const derivedAge = !person.isLiving
    ? computeUnifiedAge(
        birthEv,
        deathEv,
        person.birthYear,
        person.deathYear,
        ageConvention,
      )
    : null;

  return {
    birthEv,
    birthFormatted,
    birthPlace,
    deathEv,
    burialEv,
    deathFormatted,
    deathPlace,
    burialDate,
    burialPlace,
    derivedAge,
  };
}

/**
 * 在世未成年人（<18岁）行传脱敏前置判定：不受模板配置覆盖，绝不输出「失考」。
 */
export function tryFormatMinorBiographyText(
  person: PersonDto,
  headerText: string,
  birthYear: number | null,
  referenceYear: number,
  birthDateFormat?: BookBirthDateFormat,
): string | null {
  if (
    !person.isLiving ||
    birthYear === null ||
    referenceYear - birthYear < 0 ||
    referenceYear - birthYear >= 18
  ) {
    return null;
  }
  const minorBirth = formatBiographyVitalDate(undefined, birthYear, 'birth', {
    isLiving: true,
  });
  const birthPhrase = minorBirth
    ? formatBirthPhrase(minorBirth, birthDateFormat)
    : `${birthYear}年生`;
  return `${headerText}，${birthPhrase}。`;
}

/**
 * 按词条级格式规则格式化生卒时间（ADR-0121 v2：三段纪年 / 公历 / 原文日期）。
 */
export function formatVitalDateByItemFormat(
  ev: PersonEventDto | undefined,
  fallbackYear: number | null | undefined,
  kind: 'birth' | 'death',
  isLiving: boolean,
  itemFormat?: BookBiographyItemFormat,
): FormattedBiographyDate | null {
  const dateStyle = itemFormat?.dateStyle ?? 'three_era';
  const includeTime = itemFormat?.includeTime ?? true;
  const omitMissing = itemFormat?.missingPolicy === 'omit';

  if (dateStyle === 'three_era') {
    const base = formatBiographyVitalDate(ev, fallbackYear, kind, {
      isLiving: isLiving || omitMissing,
      includeTime,
    });
    if (!base) return null;
    return omitMissing ? { ...base, missingSuffix: '' } : base;
  }

  const gd = ev?.structuredDate;
  const style = dateStyle === 'gregorian' ? 'standard' : 'native';
  if (gd) {
    const dateText = formatGenealogyDate(gd, { style, includeTime }).trim();
    if (dateText) {
      return {
        phrase: `${dateText}${kind === 'birth' ? '生' : '殁'}`,
        dateText,
        missingSuffix: '',
        precision: gd.kind === 'date' ? gd.precision : null,
      };
    }
  }
  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
    const dateText = `${fallbackYear}年`;
    return {
      phrase: `${dateText}${kind === 'birth' ? '生' : '殁'}`,
      dateText,
      missingSuffix: '',
      precision: 'year',
    };
  }
  return null;
}

/**
 * 按词条级粒度规则格式化出生地或葬所（ADR-0121 v2：full / region_only / detail_only）。
 */
export function formatPlaceByItemFormat(
  person: PersonDto,
  ev: PersonEventDto | undefined,
  kind: 'birth' | 'burial',
  itemFormat?: BookBiographyItemFormat,
): string {
  const granularity =
    itemFormat?.placeGranularity ?? (kind === 'burial' ? 'detail_only' : 'full');
  const sp = ev?.structuredPlace;
  const region =
    sp && sp.kind === 'structured'
      ? formatGenealogyPlace({ ...sp, detail: undefined }).trim()
      : sp
        ? formatGenealogyPlace(sp).trim()
        : getPersonPlaceDisplay(person, kind).trim();
  const desc = ev?.description ? stripTrailingPunctuation(ev.description) : '';

  if (granularity === 'detail_only') {
    return desc || region;
  }
  if (granularity === 'region_only') {
    return region || desc;
  }
  if (region && desc) {
    if (desc.includes(region)) return desc;
    if (region.includes(desc)) return region;
    return `${region}${desc}`;
  }
  return region || desc;
}

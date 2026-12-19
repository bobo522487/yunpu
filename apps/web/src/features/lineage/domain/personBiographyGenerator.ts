import type {
  BookBiographyField,
  BookBiographyItemConfig,
  BookBiographyItemFormat,
  BookBiographySeparator,
  BookBiographyTemplate,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookEmptyBioPolicy,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import {
  computeUnifiedAge,
  formatBiographyVitalDate,
  formatBurialLocation,
  formatOrderedSpouseTitle,
  type BiographyAgeConvention,
  type FormattedBiographyDate,
} from './biographyChronology';
import {
  applyBiographyAffixes,
  resolveBiographyTemplate,
  selectBiographyProfile,
  type ResolvedBiographyTemplate,
} from './biographyTemplate';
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
  getParents,
  isAttachedSpouseNode,
  createTopologyLookups,
  toChineseNumber,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
} from './lineageGraphIndex';

/** Person.extras 中用于标记传记是否已由人工编辑的布尔键。 */
export const BIOGRAPHY_MANUAL_KEY = 'biographyManual';

/** 特殊情形/生平履历通用字数预算（全场景统一，不区分详情页与谱书编译）。 */
export const DEFAULT_LIFE_FACTS_BUDGET = 80;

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
  residence: '迁居',
  emigration: '迁出',
  immigration: '迁入',
  adoption: '过继',
};

export interface BiographyTextRun {
  text: string;
  bold: boolean;
}

export interface BiographyFormatOptions {
  fields?: readonly BookBiographyField[];
  template?: BookBiographyTemplate;
  lineageStyle?: BookLineageStyle;
  biographyPunctuation?: BookPunctuationStyle;
  childrenPunctuation?: BookPunctuationStyle;
  emptyBiographyPolicy?: BookEmptyBioPolicy;
  birthDateFormat?: BookBirthDateFormat;
  deathDateFormat?: BookDeathDateFormat;
  /** 享年统一口径（ADR-0120）：默认 virtual（虚岁 = 卒年 - 生年 + 1），可选 actual（周岁）。 */
  ageConvention?: BiographyAgeConvention;
}

export interface GenerateBiographyOptions {
  clanSurname?: string;
  lookups?: ReadModelTopologyLookups;
  /** 用于未成年人（<18岁）判断的基准公历年，默认当前年份。 */
  referenceYear?: number;
  /** 特殊情形/履历字数预算（默认 80 字，全场景通用）。 */
  lifeFactsBudget?: number;
  /** 谱书版式行传格式规则（ADR-0109 / ADR-0120）。 */
  format?: BiographyFormatOptions;
}

function formatBirthPhrase(
  formatted: FormattedBiographyDate,
  fmt?: BookBirthDateFormat,
): string {
  const { dateText, missingSuffix } = formatted;
  if (fmt === 'born_date') return `生${dateText}${missingSuffix}`;
  if (fmt === 'born_in') return `生于${dateText}${missingSuffix}`;
  return `${dateText}生${missingSuffix}`;
}

function formatDeathPhrase(
  formatted: FormattedBiographyDate,
  fmt?: BookDeathDateFormat,
): string {
  const { dateText, missingSuffix } = formatted;
  if (fmt === 'died_in') return `殁于${dateText}${missingSuffix}`;
  if (fmt === 'zu_date') return `卒${dateText}${missingSuffix}`;
  return `${dateText}殁${missingSuffix}`;
}

interface MissingVitalClauses {
  birthMissing: string | null;
  deathMissing: string | null;
  burialMissing: string | null;
  combinedMissing: string | null;
}

/**
 * ADR-0120 已故族人生/卒/葬缺项失考判定矩阵（绝不对在世族人调用）。
 */
function resolveMissingVitalClauses(
  hasBirth: boolean,
  hasDeath: boolean,
  hasBurial: boolean,
): MissingVitalClauses {
  if (!hasBirth && !hasDeath && !hasBurial) {
    return {
      birthMissing: null,
      deathMissing: null,
      burialMissing: null,
      combinedMissing: '生卒失考，葬所失考',
    };
  }
  if (!hasBirth && !hasDeath && hasBurial) {
    return {
      birthMissing: null,
      deathMissing: null,
      burialMissing: null,
      combinedMissing: '生卒失考',
    };
  }
  if (hasBirth && !hasDeath && !hasBurial) {
    return {
      birthMissing: null,
      deathMissing: null,
      burialMissing: null,
      combinedMissing: '卒葬失考',
    };
  }
  return {
    birthMissing: !hasBirth ? '生年失考' : null,
    deathMissing: !hasDeath ? '卒年失考' : null,
    burialMissing: !hasBurial ? '葬所失考' : null,
    combinedMissing: null,
  };
}

function joinWithPunctuationStyle(
  parts: string[],
  style: BookPunctuationStyle | undefined,
  defaultInner: string,
  defaultEnd: string,
): string {
  const cleaned = parts.map(stripTrailingPunctuation).filter(Boolean);
  if (cleaned.length === 0) return '';
  if (!style) return `${cleaned.join(defaultInner)}${defaultEnd}`;
  switch (style) {
    case 'space':
      return cleaned.join(' ');
    case 'punctuation':
      return `${cleaned.join(defaultInner)}${defaultEnd}`;
    case 'punctuation_no_period':
      return cleaned.join(defaultInner);
    case 'punctuation_ellipsis':
      return `${cleaned.join(defaultInner)}……`;
    case 'none':
      return cleaned.join('');
  }
}

/**
 * 判断人物的传记（person.biography）是否应视为已人工编辑。
 * - extras.biographyManual === true：明确人工编辑
 * - extras.biographyManual === false：自动生成托管
 * - extras.biographyManual === undefined 且已有非空 biography：存量历史数据保护，视为人工编辑
 */
export function isBiographyManuallyEdited(
  person:
    | (Pick<PersonDto, 'biography' | 'extras'> & { biographyManual?: boolean })
    | null
    | undefined,
): boolean {
  if (!person) return false;
  if (typeof person.biographyManual === 'boolean') {
    return person.biographyManual;
  }
  const flag = person.extras?.[BIOGRAPHY_MANUAL_KEY];
  if (flag === true) return true;
  if (flag === false) return false;
  return Boolean(person.biography?.trim());
}

/** 返回带有更新后 biographyManual 标记的新 extras 对象。 */
export function withBiographyManualFlag(
  extras: PersonDto['extras'],
  manual: boolean,
): Record<string, unknown> {
  return {
    ...(extras ?? {}),
    [BIOGRAPHY_MANUAL_KEY]: manual,
  };
}

function formatBioDate(ev: PersonEventDto | undefined, fallbackYear?: number | null): string {
  if (ev?.structuredDate) {
    const formatted = formatGenealogyDate(ev.structuredDate, { includeTime: false }).trim();
    if (formatted) return formatted;
  }
  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
    return fallbackYear < 0 ? `公元前${Math.abs(fallbackYear)}年` : `${fallbackYear}年`;
  }
  return '';
}

function stripTrailingPunctuation(text: string): string {
  return text.trim().replace(/[。；;，,、]+$/g, '');
}

function formatSpouseFullName(sp: PersonDto): string {
  const sSurname = sp.surname?.trim() || '';
  const sRaw = sp.displayName.trim();
  if (sSurname && sRaw && !sRaw.startsWith(sSurname)) {
    return `${sSurname}${sRaw}`;
  }
  return sRaw || sSurname || '配偶';
}

function formatHeaderAliases(person: PersonDto): {
  headerAliases: string[];
  posthumousAliases: string[];
} {
  const items = getPersonAliasItems(person);
  const headerAliases: string[] = [];
  const posthumousAliases: string[] = [];
  for (const item of items) {
    const fullName = [item.surname?.trim(), item.name?.trim()].filter(Boolean).join('');
    if (!fullName) continue;
    const type = item.type?.trim();
    if (type === '字' || type === '号') {
      headerAliases.push(fullName.startsWith(type) ? fullName : `${type}${fullName}`);
    } else if (type === '常用名' || type === '曾用名' || type === '乳名' || type === '谱名') {
      headerAliases.push(fullName.startsWith(type) ? fullName : `${type}${fullName}`);
    } else if (type === '谥号' || type === '谥') {
      posthumousAliases.push(fullName.startsWith('谥') ? fullName : `谥${fullName}`);
    } else {
      headerAliases.push(fullName);
    }
  }
  return { headerAliases, posthumousAliases };
}

interface PackedFact {
  text: string;
  priority: number;
  year: number;
  index: number;
}

function buildLifeFactsSentence(person: PersonDto, budget: number): string {
  const rawEvents = person.events ?? [];
  const candidates: PackedFact[] = [];
  const seen = new Set<string>();

  rawEvents.forEach((ev, index) => {
    const evType = normalizeEventType(ev.type);
    if (LIFE_EVENT_EXCLUDE.has(evType)) return;
    const bucket = EVENT_TYPE_TO_BUCKET[evType] ?? 'other_facts';
    if (bucket === 'other_facts') return;

    const dateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate, { includeTime: false }).trim()
      : '';
    const placeText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const descText = ev.description ? stripTrailingPunctuation(ev.description) : '';
    const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';

    if (!dateText && !placeText && !descText && !customLabel) return;

    const eventLabel = customLabel || LIFE_EVENT_LABELS[evType] || '';
    const needLabel =
      Boolean(eventLabel) &&
      (!descText || (!descText.startsWith(eventLabel) && !descText.startsWith(eventLabel[0])));
    const rawClause = [
      dateText,
      needLabel ? eventLabel : '',
      placeText,
      descText,
    ]
      .filter(Boolean)
      .join('');
    const clause = stripTrailingPunctuation(rawClause);
    if (!clause || seen.has(clause)) return;
    seen.add(clause);

    const year = extractGregorianYear(ev.structuredDate) ?? -999999;
    candidates.push({
      text: clause,
      priority: LIFE_EVENT_PRIORITY[evType] ?? 1,
      year,
      index,
    });
  });

  if (candidates.length === 0) return '';

  // 按优先级降序 -> 年份倒序（近期优先）-> 原顺序倒序选取整条履历，严格控制在预算字数内不截断半句
  const ranked = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.year !== a.year) return b.year - a.year;
    return b.index - a.index;
  });

  const picked: PackedFact[] = [];
  let usedChars = 0;
  for (const item of ranked) {
    const sepLen = picked.length > 0 ? 1 : 0;
    if (usedChars + sepLen + item.text.length <= budget) {
      picked.push(item);
      usedChars += sepLen + item.text.length;
    }
  }

  if (picked.length === 0) return '';

  // 还原为正序时间线输出
  picked.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.index - b.index;
  });

  return picked.map((item) => item.text).join('；');
}

function buildSpouseSentences(
  person: PersonDto,
  spouses: PersonDto[],
  topology: ReadModelTopologyLookups,
  _personBurialPlace: string,
  fmt?: BiographyFormatOptions,
): string[] {
  if (spouses.length === 0) return [];

  const items = spouses.map((sp, index) => {
    const rawRel = topology.getRankLabel(sp.id)?.trim() || '';
    const rel = formatOrderedSpouseTitle({
      personSex: person.sex,
      spouseSex: sp.sex,
      index,
      manualLabel: rawRel,
    });
    const fullName = formatSpouseFullName(sp);

    const spBirthEv = getPersonVitalEvent(sp, 'birth');
    const spBirthFormatted = formatBiographyVitalDate(
      spBirthEv,
      sp.birthYear,
      'birth',
      { isLiving: Boolean(sp.isLiving) },
    );
    const spBirthPlace = getPersonPlaceDisplay(sp, 'birth').trim();

    const spDeathEv = !sp.isLiving ? getPersonVitalEvent(sp, 'death') : undefined;
    const spBurialEv = !sp.isLiving ? getPersonVitalEvent(sp, 'burial') : undefined;
    const spDeathFormatted = !sp.isLiving
      ? formatBiographyVitalDate(spDeathEv, sp.deathYear, 'death', {
          isLiving: false,
        })
      : null;
    const spBurialPlace = !sp.isLiving
      ? formatBurialLocation(spBurialEv, getPersonPlaceDisplay(sp, 'burial'))
      : '';

    const detailParts: string[] = [];
    if (spBirthFormatted) {
      detailParts.push(formatBirthPhrase(spBirthFormatted, fmt?.birthDateFormat));
    }
    if (spBirthPlace) detailParts.push(`出生地${spBirthPlace}`);
    if (spDeathFormatted) {
      detailParts.push(formatDeathPhrase(spDeathFormatted, fmt?.deathDateFormat));
    }
    if (spBurialPlace) {
      detailParts.push(`葬${spBurialPlace}`);
    }

    return {
      rel,
      fullName,
      detailParts,
    };
  });

  // 多个无生卒葬信息的配偶收拢为一句，避免机械重复
  const allDataless = items.every((item) => item.detailParts.length === 0);
  if (items.length > 1 && allDataless) {
    return [items.map((item) => `${item.rel}${item.fullName}`).join('、')];
  }

  return items.map((item) => {
    const head = `${item.rel}${item.fullName}`;
    return item.detailParts.length > 0
      ? `${head}，${item.detailParts.join('，')}`
      : head;
  });
}

type LifeFactBucket = 'education' | 'career' | 'residence' | 'other_facts';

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

interface AliasBuckets {
  zi: string[];
  hao: string[];
  commonNames: string[];
  posthumous: string[];
  otherNames: string[];
}

function extractAliasBuckets(person: PersonDto): AliasBuckets {
  const buckets: AliasBuckets = { zi: [], hao: [], commonNames: [], posthumous: [], otherNames: [] };
  const items = getPersonAliasItems(person);
  const extraNames: string[] = [];
  for (const item of items) {
    const fullName = [item.surname?.trim(), item.name?.trim()].filter(Boolean).join('');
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
      buckets.posthumous.push(fullName.replace(/^谥号?/, '').trim() || fullName);
    } else if (type === '曾用名' || type === '乳名' || type === '谱名' || type === '别名' || type === '又名') {
      const cleaned = fullName.replace(/^(?:曾用名|乳名|谱名|别名|又名)[：:]?/, '').trim() || fullName;
      extraNames.push(cleaned);
    } else {
      extraNames.push(fullName);
    }
  }
  const merged = [...buckets.commonNames, ...extraNames];
  buckets.otherNames = Array.from(new Set(merged));
  return buckets;
}

function buildCategorizedLifeFacts(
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
  const rawEvents = person.events ?? [];
  const candidates: Array<PackedFact & { bucket: LifeFactBucket }> = [];
  rawEvents.forEach((ev, index) => {
    const evType = normalizeEventType(ev.type);
    if (LIFE_EVENT_EXCLUDE.has(evType)) return;
    const bucket = EVENT_TYPE_TO_BUCKET[evType] ?? 'other_facts';
    const dateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate, { includeTime: false }).trim()
      : '';
    const placeText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const descText = ev.description ? stripTrailingPunctuation(ev.description) : '';
    const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';
    if (!dateText && !placeText && !descText && !customLabel) return;
    const eventLabel = customLabel || LIFE_EVENT_LABELS[evType] || '';
    const needLabel =
      Boolean(eventLabel) &&
      (!descText || (!descText.startsWith(eventLabel) && !descText.startsWith(eventLabel[0])));
    const rawClause = [
      dateText,
      needLabel ? eventLabel : '',
      placeText,
      descText,
    ]
      .filter(Boolean)
      .join('');
    const clause = stripTrailingPunctuation(rawClause);
    if (!clause || seen.has(clause)) return;
    seen.add(clause);
    const year = extractGregorianYear(ev.structuredDate) ?? -999999;
    candidates.push({
      text: clause,
      priority: LIFE_EVENT_PRIORITY[evType] ?? 1,
      year,
      index,
      bucket,
    });
  });

  // 计算已被属性占用的字数，剩余预算按优先级分配给事件
  let usedChars = Object.values(buckets)
    .flat()
    .reduce((acc, text) => acc + text.length, 0);

  const ranked = [...candidates].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (b.year !== a.year) return b.year - a.year;
    return b.index - a.index;
  });

  const picked: Array<PackedFact & { bucket: LifeFactBucket }> = [];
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

function buildRankText(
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
  const father = fatherEdge ? personById.get(fatherEdge.parentId) ?? null : null;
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
    const cleanRank = displayRank.replace(/^之/, '');
    return `${fatherName}${cleanRank}`;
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

function buildChildrenSentence(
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

const TRAILING_PUNCT_RE = /[，。；：、,.!?;:]$/;

function mergeAdjacentRuns(runs: readonly BiographyTextRun[]): BiographyTextRun[] {
  const merged: BiographyTextRun[] = [];
  for (const run of runs) {
    if (!run.text) continue;
    const prev = merged[merged.length - 1];
    if (prev && prev.bold === run.bold) {
      prev.text += run.text;
    } else {
      merged.push({ text: run.text, bold: run.bold });
    }
  }
  return merged;
}

function formatVitalDateByItemFormat(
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

function formatPlaceByItemFormat(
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

function formatBirthItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookBirthDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(formatted.dateText, item.prefix, item.suffix);
    return `${core}${formatted.missingSuffix}`;
  }
  return formatBirthPhrase(formatted, legacyFmt);
}

function formatDeathItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookDeathDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(formatted.dateText, item.prefix, item.suffix);
    return `${core}${formatted.missingSuffix}`;
  }
  return formatDeathPhrase(formatted, legacyFmt);
}

function renderSpouseDetailRuns(
  spouse: PersonDto,
  items: readonly BookBiographyItemConfig[],
  fmt: BiographyFormatOptions | undefined,
  lifeBudget: number,
  _partnerSex: string | null | undefined,
  _partnerBurialPlace: string,
): BiographyTextRun[] {
  const aliases = extractAliasBuckets(spouse);
  const lifeFacts = buildCategorizedLifeFacts(spouse, lifeBudget);
  const birthEv = getPersonVitalEvent(spouse, 'birth');
  const deathEv = !spouse.isLiving ? getPersonVitalEvent(spouse, 'death') : undefined;
  const burialEv = !spouse.isLiving ? getPersonVitalEvent(spouse, 'burial') : undefined;
  const deathPlace = !spouse.isLiving
    ? getPersonPlaceDisplay(spouse, 'death').trim()
    : '';
  const burialDate = !spouse.isLiving ? formatBioDate(burialEv, null) : '';

  const runs: BiographyTextRun[] = [];
  let hasPrev = false;
  let prevEndedWithPunct = false;
  let prevSeparator: BookBiographySeparator = 'auto';

  const pushSpouseClause = (
    text: string,
    item: BookBiographyItemConfig,
    isFirstOfItem: boolean,
  ) => {
    const clean = text.trim();
    if (!clean) return;
    if (hasPrev) {
      const sep = isFirstOfItem ? prevSeparator : 'auto';
      if (sep === 'newline' || (isFirstOfItem && item.newline)) {
        runs.push({ text: '\n', bold: false });
      } else if (sep === 'space' || (isFirstOfItem && item.space)) {
        runs.push({ text: ' ', bold: false });
      } else if (sep === 'none') {
        // 紧贴无分隔
      } else if (!prevEndedWithPunct) {
        runs.push({ text: '，', bold: false });
      }
    }
    runs.push({ text: clean, bold: Boolean(item.bold) });
    hasPrev = true;
    prevEndedWithPunct = TRAILING_PUNCT_RE.test(clean);
    prevSeparator = item.separator ?? 'auto';
  };

  for (const item of items) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit = (text: string) => {
      if (!text.trim()) return;
      pushSpouseClause(text, item, emittedInItem === 0);
      emittedInItem += 1;
    };

    switch (item.key) {
      case 'zi':
        for (const v of aliases.zi) emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'hao':
        for (const v of aliases.hao) emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'common_name':
        for (const v of aliases.commonNames) emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'other_names':
        if (aliases.otherNames.length > 0) {
          emit(applyBiographyAffixes(aliases.otherNames.join('、'), item.prefix, item.suffix));
        }
        break;
      case 'posthumous':
        for (const v of aliases.posthumous) emit(applyBiographyAffixes(v, item.prefix, item.suffix));
        break;
      case 'birth_date': {
        const spBirth = formatVitalDateByItemFormat(
          birthEv,
          spouse.birthYear,
          'birth',
          Boolean(spouse.isLiving),
          item.format,
        );
        if (spBirth) {
          emit(formatBirthItemText(spBirth, item, fmt?.birthDateFormat));
        }
        break;
      }
      case 'birth_place': {
        const spBirthPlace = formatPlaceByItemFormat(spouse, birthEv, 'birth', item.format);
        if (spBirthPlace) emit(applyBiographyAffixes(spBirthPlace, item.prefix, item.suffix));
        break;
      }
      case 'education':
        if (lifeFacts.education) emit(applyBiographyAffixes(lifeFacts.education, item.prefix, item.suffix));
        break;
      case 'career':
        if (lifeFacts.career) emit(applyBiographyAffixes(lifeFacts.career, item.prefix, item.suffix));
        break;
      case 'residence':
        if (lifeFacts.residence) emit(applyBiographyAffixes(lifeFacts.residence, item.prefix, item.suffix));
        break;
      case 'other_facts':
        if (lifeFacts.other_facts) emit(applyBiographyAffixes(lifeFacts.other_facts, item.prefix, item.suffix));
        break;
      case 'death_date':
        if (!spouse.isLiving) {
          const spDeath = formatVitalDateByItemFormat(
            deathEv,
            spouse.deathYear,
            'death',
            false,
            item.format,
          );
          if (spDeath) {
            emit(formatDeathItemText(spDeath, item, fmt?.deathDateFormat));
          }
          if (deathPlace) {
            emit(spDeath ? `卒地${deathPlace}` : `卒于${deathPlace}`);
          }
        }
        break;
      case 'age':
        if (!spouse.isLiving) {
          const spAge = computeUnifiedAge(
            birthEv,
            deathEv,
            spouse.birthYear,
            spouse.deathYear,
            item.format?.ageConvention ?? fmt?.ageConvention ?? 'virtual',
          );
          if (spAge !== null) {
            emit(applyBiographyAffixes(String(spAge), item.prefix ?? '享年', item.suffix ?? '岁'));
          }
        }
        break;
      case 'burial_place':
        if (!spouse.isLiving) {
          const spBurialPlace = formatPlaceByItemFormat(spouse, burialEv, 'burial', item.format);
          if (burialDate || spBurialPlace) {
            emit(
              applyBiographyAffixes(
                [burialDate, spBurialPlace].filter(Boolean).join(''),
                item.prefix,
                item.suffix,
              ),
            );
          }
        }
        break;
      default:
        break;
    }
  }
  return mergeAdjacentRuns(runs);
}

function buildSpouseRunEntriesWithTemplate(
  person: PersonDto,
  spouses: PersonDto[],
  topology: ReadModelTopologyLookups,
  personBurialPlace: string,
  resolvedTemplate: ResolvedBiographyTemplate,
  fmt: BiographyFormatOptions | undefined,
  lifeBudget: number,
  spouseItem: BookBiographyItemConfig,
): BiographyTextRun[][] {
  if (spouses.length === 0) return [];

  const hasExplicitPrefix = spouseItem.prefix !== undefined;
  const configuredPrefix = (spouseItem.prefix ?? '').trim();

  const entries = spouses.map((sp, index) => {
    const rawRel = topology.getRankLabel(sp.id)?.trim() || '';
    let rel: string;
    if (hasExplicitPrefix) {
      if (index === 0) {
        rel = configuredPrefix;
      } else if (rawRel && rawRel !== '配' && rawRel !== '夫' && rawRel !== '妻') {
        rel = rawRel;
      } else if (configuredPrefix === '配') {
        rel = index === 1 ? '继配' : formatOrderedSpouseTitle({ personSex: 'male', spouseSex: sp.sex, index });
      } else if (configuredPrefix === '适') {
        rel = index === 1 ? '再适' : formatOrderedSpouseTitle({ personSex: 'female', spouseSex: sp.sex, index });
      } else {
        rel = configuredPrefix;
      }
    } else {
      rel = formatOrderedSpouseTitle({
        personSex: person.sex,
        spouseSex: sp.sex,
        index,
        manualLabel: rawRel,
      });
    }
    const fullName = formatSpouseFullName(sp);
    const spProfile = selectBiographyProfile(resolvedTemplate, true, sp.sex);
    const detailRuns = renderSpouseDetailRuns(
      sp,
      spProfile,
      fmt,
      lifeBudget,
      person.sex,
      personBurialPlace,
    );
    return { rel, fullName, detailRuns };
  });

  const itemBold = Boolean(spouseItem.bold);
  const allDataless = entries.every((entry) => entry.detailRuns.length === 0);
  if (entries.length > 1 && allDataless) {
    const combined = applyBiographyAffixes(
      entries.map((entry) => `${entry.rel}${entry.fullName}`).join('、'),
      undefined,
      spouseItem.suffix,
    );
    return [[{ text: combined, bold: itemBold }]];
  }

  return entries.map((entry) => {
    const head = applyBiographyAffixes(
      `${entry.rel}${entry.fullName}`,
      undefined,
      entry.detailRuns.length === 0 ? spouseItem.suffix : undefined,
    );
    if (entry.detailRuns.length === 0) {
      return [{ text: head, bold: itemBold }];
    }
    const runs: BiographyTextRun[] = [{ text: head, bold: itemBold }];
    const firstDetailText = entry.detailRuns[0]?.text ?? '';
    if (!firstDetailText.startsWith('\n') && !firstDetailText.startsWith(' ')) {
      runs.push({ text: '，', bold: false });
    }
    for (const r of entry.detailRuns) {
      runs.push({ text: r.text, bold: Boolean(r.bold || itemBold) });
    }
    if (spouseItem.suffix?.trim()) {
      const last = runs[runs.length - 1];
      if (last) {
        last.text = applyBiographyAffixes(last.text, undefined, spouseItem.suffix);
      }
    }
    return mergeAdjacentRuns(runs);
  });
}

function generateTemplateBiographyRuns(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options: GenerateBiographyOptions,
  resolvedTemplate: ResolvedBiographyTemplate,
): BiographyTextRun[] {
  const clanSurname = options.clanSurname?.trim() || '';
  const topology = options.lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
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
  const referenceYear = options.referenceYear ?? new Date().getFullYear();

  const rankText = buildRankText(
    person,
    isSpouse,
    effectiveSurname,
    generation,
    graphIndex,
    personById,
    topology,
  );

  // 未成年人（在世且 < 18 岁）隐私脱敏不变量：不受模板配置覆盖，不输出「失考」
  if (
    person.isLiving &&
    birthYear !== null &&
    referenceYear - birthYear >= 0 &&
    referenceYear - birthYear < 18
  ) {
    const minorHead = [genLabel, rankText, nameLabel].filter(Boolean).join(' ');
    const minorBirth = formatBiographyVitalDate(undefined, birthYear, 'birth', {
      isLiving: true,
    });
    const birthPhrase = minorBirth
      ? formatBirthPhrase(minorBirth, options.format?.birthDateFormat)
      : `${birthYear}年生`;
    return [{ text: `${minorHead}，${birthPhrase}。`, bold: false }];
  }

  const fmt = options.format;
  const lifeBudget = options.lifeFactsBudget ?? DEFAULT_LIFE_FACTS_BUDGET;
  const profileItems = selectBiographyProfile(
    resolvedTemplate,
    isSpouse,
    person.sex,
  );

  const firstItem = profileItems[0];
  const rankFirstInHeader =
    Boolean(rankText) &&
    firstItem?.key === 'rank' &&
    firstItem?.enabled;

  const aliases = extractAliasBuckets(person);
  const lifeFacts = buildCategorizedLifeFacts(person, lifeBudget);

  const birthFormatted = formatBiographyVitalDate(
    birthEv,
    person.birthYear,
    'birth',
    { isLiving: Boolean(person.isLiving) },
  );
  const birthPlace = getPersonPlaceDisplay(person, 'birth').trim();
  const deathEv = !person.isLiving ? getPersonVitalEvent(person, 'death') : undefined;
  const burialEv = !person.isLiving ? getPersonVitalEvent(person, 'burial') : undefined;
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

  const hasBirth = Boolean(birthFormatted || birthPlace);
  const hasDeath = Boolean(deathFormatted || deathPlace);
  const hasBurial = Boolean(burialDate || burialPlace);
  const missingVitals = !person.isLiving
    ? resolveMissingVitalClauses(hasBirth, hasDeath, hasBurial)
    : null;

  const birthDateEnabled = profileItems.some(
    (i) => i.key === 'birth_date' && i.enabled,
  );
  const deathDateEnabled = profileItems.some(
    (i) => i.key === 'death_date' && i.enabled,
  );
  const burialEnabled = profileItems.some(
    (i) => i.key === 'burial_place' && i.enabled,
  );

  // 按段落语义分句：支持单项前/后拼接词、换行、空格与加粗（ADR-0121）
  type SegmentGroup = 'header' | 'birth' | 'life' | 'death' | 'spouses' | 'children';
  const runs: BiographyTextRun[] = [];
  let prevGroup: SegmentGroup | null = null;
  let prevEndedWithPunct = false;
  let prevSeparator: BookBiographySeparator = 'auto';
  let substantiveCount = 0;
  let combinedMissingInserted = false;

  const pushRuns = (
    group: SegmentGroup,
    itemRuns: BiographyTextRun[],
    opts: {
      newline?: boolean;
      space?: boolean;
      nextSeparator?: BookBiographySeparator;
      forceNewSentence?: boolean;
    } = {},
    isSubstantive = true,
  ) => {
    const cleaned = mergeAdjacentRuns(
      itemRuns.filter((r) => r.text.length > 0),
    );
    if (cleaned.length === 0) return;

    if (prevGroup !== null) {
      if (prevSeparator === 'newline' || opts.newline) {
        runs.push({ text: '\n', bold: false });
      } else if (prevSeparator === 'space' || opts.space) {
        runs.push({ text: ' ', bold: false });
      } else if (prevSeparator === 'none') {
        // 紧贴无分隔
      } else if (!prevEndedWithPunct) {
        if (fmt?.biographyPunctuation === 'space') {
          runs.push({ text: ' ', bold: false });
        } else {
          const isGroupBreak = Boolean(opts.forceNewSentence);
          const sep =
            fmt?.biographyPunctuation === 'punctuation_no_period'
              ? '，'
              : isGroupBreak
                ? '。'
                : '，';
          runs.push({ text: sep, bold: false });
        }
      }
    }

    runs.push(...cleaned);
    prevGroup = group;
    const lastText = cleaned[cleaned.length - 1]?.text ?? '';
    prevEndedWithPunct = TRAILING_PUNCT_RE.test(lastText);
    prevSeparator = opts.nextSeparator ?? 'auto';
    if (isSubstantive) substantiveCount += 1;
  };

  const pushItemText = (
    group: SegmentGroup,
    text: string,
    item: BookBiographyItemConfig,
    isFirstOfItem: boolean,
    isSubstantive = true,
  ) => {
    const clean = text.trim();
    if (!clean) return;
    pushRuns(
      group,
      [{ text: clean, bold: Boolean(item.bold) }],
      {
        newline: isFirstOfItem ? Boolean(item.newline) : false,
        space: isFirstOfItem ? Boolean(item.space) : false,
        nextSeparator: item.separator ?? 'auto',
      },
      isSubstantive,
    );
  };

  // 头部身份句（世次 + 可选父排行 + 谱名）
  if (rankFirstInHeader && firstItem) {
    const rankAffixed = applyBiographyAffixes(rankText, firstItem.prefix, firstItem.suffix);
    const headRuns: BiographyTextRun[] = [];
    if (genLabel) headRuns.push({ text: `${genLabel} `, bold: false });
    headRuns.push({ text: rankAffixed, bold: Boolean(firstItem.bold) });
    if (nameLabel) headRuns.push({ text: ` ${nameLabel}`, bold: false });
    pushRuns('header', headRuns, { nextSeparator: firstItem.separator ?? 'auto' }, false);
  } else {
    const headBase = [genLabel, nameLabel].filter(Boolean).join(' ');
    if (headBase) {
      pushRuns('header', [{ text: headBase, bold: false }], {}, false);
    }
  }

  for (const item of profileItems) {
    if (!item.enabled) continue;
    let emittedInItem = 0;
    const emit = (group: SegmentGroup, text: string, isSubstantive = true) => {
      if (!text.trim()) return;
      pushItemText(group, text, item, emittedInItem === 0, isSubstantive);
      emittedInItem += 1;
    };

    switch (item.key) {
      case 'zi':
        for (const v of aliases.zi) {
          emit('header', applyBiographyAffixes(v, item.prefix, item.suffix), false);
        }
        break;
      case 'hao':
        for (const v of aliases.hao) {
          emit('header', applyBiographyAffixes(v, item.prefix, item.suffix), false);
        }
        break;
      case 'common_name':
        for (const v of aliases.commonNames) {
          emit('header', applyBiographyAffixes(v, item.prefix, item.suffix), false);
        }
        break;
      case 'other_names':
        if (aliases.otherNames.length > 0) {
          emit(
            'header',
            applyBiographyAffixes(aliases.otherNames.join('、'), item.prefix, item.suffix),
            false,
          );
        }
        break;
      case 'rank':
        if (rankText && !rankFirstInHeader) {
          emit('header', applyBiographyAffixes(rankText, item.prefix, item.suffix), false);
        }
        break;
      case 'birth_date': {
        const itemBirth = formatVitalDateByItemFormat(
          birthEv,
          person.birthYear,
          'birth',
          Boolean(person.isLiving),
          item.format,
        );
        const omitMissing = item.format?.missingPolicy === 'omit';
        if (itemBirth) {
          emit('birth', formatBirthItemText(itemBirth, item, fmt?.birthDateFormat));
        } else if (!omitMissing && missingVitals?.birthMissing) {
          emit('birth', missingVitals.birthMissing);
        } else if (
          !omitMissing &&
          missingVitals?.combinedMissing &&
          !hasBirth &&
          !combinedMissingInserted
        ) {
          emit('death', missingVitals.combinedMissing);
          combinedMissingInserted = true;
        }
        break;
      }
      case 'birth_place': {
        const bp = formatPlaceByItemFormat(person, birthEv, 'birth', item.format);
        if (bp) {
          emit('birth', applyBiographyAffixes(bp, item.prefix, item.suffix));
        }
        break;
      }
      case 'education':
        if (lifeFacts.education) {
          emit('life', applyBiographyAffixes(lifeFacts.education, item.prefix, item.suffix));
        }
        break;
      case 'career':
        if (lifeFacts.career) {
          emit('life', applyBiographyAffixes(lifeFacts.career, item.prefix, item.suffix));
        }
        break;
      case 'residence':
        if (lifeFacts.residence) {
          emit('life', applyBiographyAffixes(lifeFacts.residence, item.prefix, item.suffix));
        }
        break;
      case 'other_facts':
        if (lifeFacts.other_facts) {
          emit('life', applyBiographyAffixes(lifeFacts.other_facts, item.prefix, item.suffix));
        }
        break;
      case 'death_date':
        if (!person.isLiving) {
          const itemDeath = formatVitalDateByItemFormat(
            deathEv,
            person.deathYear,
            'death',
            false,
            item.format,
          );
          const omitMissing = item.format?.missingPolicy === 'omit';
          if (itemDeath) {
            emit('death', formatDeathItemText(itemDeath, item, fmt?.deathDateFormat));
          } else if (!omitMissing && missingVitals?.deathMissing) {
            emit('death', missingVitals.deathMissing);
          } else if (
            !omitMissing &&
            missingVitals?.combinedMissing &&
            !combinedMissingInserted
          ) {
            emit('death', missingVitals.combinedMissing);
            combinedMissingInserted = true;
          }
          if (deathPlace) {
            emit(
              'death',
              itemDeath ? `卒地${deathPlace}` : `卒于${deathPlace}`,
            );
          }
        }
        break;
      case 'age':
        if (!person.isLiving) {
          const itemAge = computeUnifiedAge(
            birthEv,
            deathEv,
            person.birthYear,
            person.deathYear,
            item.format?.ageConvention ?? fmt?.ageConvention ?? 'virtual',
          );
          if (itemAge !== null) {
            emit(
              'death',
              applyBiographyAffixes(
                String(itemAge),
                item.prefix ?? '享年',
                item.suffix ?? '岁',
              ),
            );
          }
        }
        break;
      case 'posthumous':
        for (const v of aliases.posthumous) {
          emit('death', applyBiographyAffixes(v, item.prefix, item.suffix));
        }
        break;
      case 'burial_place':
        if (!person.isLiving) {
          const itemBurial = formatPlaceByItemFormat(person, burialEv, 'burial', item.format);
          if (burialDate || itemBurial) {
            emit(
              'death',
              applyBiographyAffixes(
                [burialDate, itemBurial].filter(Boolean).join(''),
                item.prefix,
                item.suffix,
              ),
            );
          } else if (missingVitals?.burialMissing) {
            emit('death', missingVitals.burialMissing);
          }
        }
        break;
      case 'spouses':
        if (!isSpouse) {
          const spouses = topology.getSpouses(person.id);
          const spouseRunEntries = buildSpouseRunEntriesWithTemplate(
            person,
            spouses,
            topology,
            burialPlace,
            resolvedTemplate,
            fmt,
            lifeBudget,
            item,
          );
          spouseRunEntries.forEach((spRuns, spIdx) => {
            pushRuns(
              'spouses',
              spRuns,
              {
                newline: spIdx === 0 ? Boolean(item.newline) : false,
                space: spIdx === 0 ? Boolean(item.space) : false,
                nextSeparator:
                  spIdx === spouseRunEntries.length - 1
                    ? (item.separator ?? 'auto')
                    : 'auto',
                forceNewSentence: true,
              },
              true,
            );
          });
        }
        break;
      case 'children':
        if (!isSpouse) {
          const childSentence = buildChildrenSentence(
            person,
            effectiveSurname,
            topology,
            item.format?.childrenPunctuation ?? fmt?.childrenPunctuation,
          );
          if (childSentence) {
            const affixed = applyBiographyAffixes(
              childSentence,
              item.prefix,
              item.suffix,
            );
            pushRuns(
              'children',
              [{ text: affixed, bold: Boolean(item.bold) }],
              {
                newline: Boolean(item.newline),
                space: Boolean(item.space),
                nextSeparator: item.separator ?? 'auto',
                forceNewSentence: true,
              },
              true,
            );
          }
        }
        break;
    }
  }

  // 若模板关闭了生卒字段但仍需要兜底
  if (
    !person.isLiving &&
    missingVitals?.combinedMissing &&
    !combinedMissingInserted &&
    (birthDateEnabled || deathDateEnabled || burialEnabled)
  ) {
    pushRuns(
      'death',
      [{ text: missingVitals.combinedMissing, bold: false }],
      { forceNewSentence: true },
      true,
    );
  }

  if (substantiveCount === 0 && fmt?.emptyBiographyPolicy) {
    const policy = fmt.emptyBiographyPolicy;
    if (policy === 'none' || policy === 'self_none') return [];
    if (policy === 'male_only' && person.sex === 'female') return [];
    if (policy === 'female_only' && person.sex !== 'female') return [];
  }

  if (runs.length === 0) return [];
  const lastText = runs[runs.length - 1]?.text ?? '';
  if (
    lastText &&
    !TRAILING_PUNCT_RE.test(lastText) &&
    !lastText.endsWith('\n') &&
    fmt?.biographyPunctuation !== 'space' &&
    fmt?.biographyPunctuation !== 'punctuation_no_period'
  ) {
    runs.push({ text: '。', bold: false });
  }
  return mergeAdjacentRuns(runs);
}

/**
 * 生成带加粗/换行富文本片段的人物行传（供谱书预览与 PDF 渲染使用，ADR-0121）。
 */
export function generatePersonBiographyRuns(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options?: GenerateBiographyOptions,
): BiographyTextRun[] {
  if (options?.format?.template) {
    const resolvedTemplate = resolveBiographyTemplate(
      options.format.template,
      options.format.fields,
      options.format.lineageStyle,
    );
    return generateTemplateBiographyRuns(
      person,
      allPersons,
      graphIndex,
      options,
      resolvedTemplate,
    );
  }
  const plain = generatePersonBiography(person, allPersons, graphIndex, options);
  return plain ? [{ text: plain, bold: false }] : [];
}

/**
 * 根据修谱最佳实践规范（ADR-0120）自动生成人物行传纯文本：
 * - 固定要素主序：父 → 名 → 字/号 → 生 → 卒（含享年、谥号） → 葬 → 配 → 子女 → 特殊情形。
 * - 三段纪年 + 时间前置（生/殁） + 已故人物缺级照直标「失考」。
 * - 内置脱敏：不输出手机号/身份证号/邮箱/详细门牌；在世未成年人（<18岁）仅输出身份头+出生年份且不标失考。
 * - 严禁空括号，严禁自动推断「无嗣」。
 */
export function generatePersonBiography(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options?: GenerateBiographyOptions,
): string {
  if (options?.format?.template) {
    const resolvedTemplate = resolveBiographyTemplate(
      options.format.template,
      options.format.fields,
      options.format.lineageStyle,
    );
    return generateTemplateBiographyRuns(
      person,
      allPersons,
      graphIndex,
      options,
      resolvedTemplate,
    )
      .map((r) => r.text)
      .join('');
  }
  const clanSurname = options?.clanSurname?.trim() || '';
  const topology = options?.lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const isSpouse = isAttachedSpouseNode(graphIndex, person.id);
  const effectiveSurname = isSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname;

  const fmt = options?.format;
  const fieldSet = fmt?.fields ? new Set<BookBiographyField>(fmt.fields) : null;
  const hasField = (f: BookBiographyField) => !fieldSet || fieldSet.has(f);

  // ① 身份头：父（排行） → 名 → 字 / 号（含常用名/别名）
  const generation = getPersonGeneration(person.id, graphIndex);
  const genLabel = generation >= 1 ? `第${toChineseNumber(generation)}世` : '';
  const nameLabel = isSpouse
    ? formatSpouseFullName(person)
    : formatGivenName(getPersonGivenName(person), effectiveSurname) ||
      person.displayName.trim() ||
      '未命名';
  const rankText = hasField('rank')
    ? buildRankText(
        person,
        isSpouse,
        effectiveSurname,
        generation,
        graphIndex,
        personById,
        topology,
      )
    : '';
  const headBase = [genLabel, rankText, nameLabel].filter(Boolean).join(' ');

  const { headerAliases, posthumousAliases } = hasField('aliases')
    ? formatHeaderAliases(person)
    : { headerAliases: [], posthumousAliases: [] };

  const headerParts: string[] = [headBase, ...headerAliases];
  const headerSentence = headerParts.filter(Boolean).join('，');

  // 未成年人（在世且 < 18 岁）脱敏保护：仅保留身份头 + 出生年份，绝不输出「失考」
  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthYear =
    extractGregorianYear(birthEv?.structuredDate) ?? person.birthYear ?? null;
  const referenceYear = options?.referenceYear ?? new Date().getFullYear();
  if (
    person.isLiving &&
    birthYear !== null &&
    referenceYear - birthYear >= 0 &&
    referenceYear - birthYear < 18
  ) {
    const minorBirth = formatBiographyVitalDate(undefined, birthYear, 'birth', {
      isLiving: true,
    });
    const birthPhrase = minorBirth
      ? formatBirthPhrase(minorBirth, fmt?.birthDateFormat)
      : `${birthYear}年生`;
    return `${headerSentence}，${birthPhrase}。`;
  }

  const sentences: string[] = [];
  if (headerSentence) sentences.push(headerSentence);

  // ② 生
  const birthFormatted = hasField('birth_date')
    ? formatBiographyVitalDate(birthEv, person.birthYear, 'birth', {
        isLiving: Boolean(person.isLiving),
      })
    : null;
  const birthPlace = hasField('birth_place')
    ? getPersonPlaceDisplay(person, 'birth').trim()
    : '';
  const birthParts: string[] = [];
  if (birthFormatted) {
    birthParts.push(formatBirthPhrase(birthFormatted, fmt?.birthDateFormat));
  }
  if (birthPlace) birthParts.push(`出生地${birthPlace}`);

  // ③ 卒与葬（已故人员按 ADR-0120 失考矩阵直标，无手填享年字段）
  const deathEv = !person.isLiving ? getPersonVitalEvent(person, 'death') : undefined;
  const burialEv = !person.isLiving ? getPersonVitalEvent(person, 'burial') : undefined;
  const deathFormatted =
    !person.isLiving && hasField('death_date')
      ? formatBiographyVitalDate(deathEv, person.deathYear, 'death', {
          isLiving: false,
        })
      : null;
  const deathPlace =
    !person.isLiving && hasField('death_date')
      ? getPersonPlaceDisplay(person, 'death').trim()
      : '';
  const burialDate = !person.isLiving ? formatBioDate(burialEv, null) : '';
  const burialPlace = !person.isLiving
    ? formatBurialLocation(burialEv, getPersonPlaceDisplay(person, 'burial'))
    : '';

  const lifeBudget = options?.lifeFactsBudget ?? DEFAULT_LIFE_FACTS_BUDGET;
  const lifeSentence = hasField('life_facts')
    ? buildLifeFactsSentence(person, lifeBudget)
    : '';

  if (person.isLiving) {
    if (birthParts.length > 0) {
      sentences.push(birthParts.join('，'));
    }
    if (lifeSentence) {
      sentences.push(lifeSentence);
    }
  } else {
    const hasBirthInfo = birthParts.length > 0;
    const hasDeathInfo = Boolean(deathFormatted || deathPlace);
    const hasBurialInfo = Boolean(
      hasField('burial_place') && (burialDate || burialPlace),
    );
    const missing = resolveMissingVitalClauses(
      hasBirthInfo,
      hasDeathInfo,
      hasBurialInfo,
    );

    if (hasBirthInfo) {
      sentences.push(birthParts.join('，'));
    } else if (missing.birthMissing) {
      sentences.push(missing.birthMissing);
    }
    if (lifeSentence) {
      sentences.push(lifeSentence);
    }

    const deathParts: string[] = [];
    if (missing.combinedMissing) {
      deathParts.push(missing.combinedMissing);
    } else {
      if (deathFormatted) {
        deathParts.push(formatDeathPhrase(deathFormatted, fmt?.deathDateFormat));
      } else if (missing.deathMissing) {
        deathParts.push(missing.deathMissing);
      }
      if (deathPlace) {
        deathParts.push(
          deathFormatted ? `卒地${deathPlace}` : `卒于${deathPlace}`,
        );
      }
    }

    const derivedAge = computeUnifiedAge(
      birthEv,
      deathEv,
      person.birthYear,
      person.deathYear,
      fmt?.ageConvention ?? 'virtual',
    );
    if (hasField('age') && derivedAge !== null) {
      deathParts.push(`享年${derivedAge}岁`);
    }
    if (posthumousAliases.length > 0) {
      deathParts.push(...posthumousAliases);
    }

    if (hasBurialInfo) {
      deathParts.push(`葬${[burialDate, burialPlace].filter(Boolean).join('')}`);
    } else if (missing.burialMissing) {
      deathParts.push(missing.burialMissing);
    }

    if (deathParts.length > 0) {
      sentences.push(deathParts.join('，'));
    }
  }

  // ④ 配偶（成套称谓：配/继配/三配…；适/再适/三适…）
  if (!isSpouse && hasField('spouses')) {
    const spouses = topology.getSpouses(person.id);
    const spouseSentences = buildSpouseSentences(
      person,
      spouses,
      topology,
      burialPlace,
      fmt,
    );
    sentences.push(...spouseSentences);
  }

  // ⑤ 子女（永不自动推断「无嗣」）
  if (!isSpouse && hasField('children')) {
    const childSentence = buildChildrenSentence(
      person,
      effectiveSurname,
      topology,
      fmt?.childrenPunctuation,
    );
    if (childSentence) {
      sentences.push(childSentence);
    }
  }


  // 无传记内容成员策略（仅当仅剩身份头、无其他实质内容时生效）
  const hasSubstantiveContent = sentences.length > (headerSentence ? 1 : 0);
  if (!hasSubstantiveContent && fmt?.emptyBiographyPolicy) {
    const policy = fmt.emptyBiographyPolicy;
    if (policy === 'none' || policy === 'self_none') return '';
    if (policy === 'male_only' && person.sex === 'female') return '';
    if (policy === 'female_only' && person.sex !== 'female') return '';
  }

  if (sentences.length === 0) return '';
  return joinWithPunctuationStyle(
    sentences,
    fmt?.biographyPunctuation,
    '。',
    '。',
  );
}

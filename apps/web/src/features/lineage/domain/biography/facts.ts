import {
  resolveEventPlaceText,
  resolvePersonNameSemantics,
} from '@yunpu/genealogy-core';
import type {
  BookBiographyField,
  BookBiographyItemConfig,
  BookBiographyItemFormat,
  BookBiographyTemplate,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookEmptyBioPolicy,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import { formatGenealogyDate } from '../../../date-input';
import { formatGenealogyPlace } from '../../../place-input';
import type { PersonDto, PersonEventDto } from '../../api';
import type { PersonEventType } from '../../types';
import { extractGregorianYear } from '../../utils/dateRange';
import { formatGivenName } from '../../utils/nameUtils';
import {
  getPersonGeneration,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
  normalizeEventType,
} from '../../utils/personDisplay';
import {
  type BiographyAgeConvention,
  computeUnifiedAge,
  formatBiographyVitalDate,
  formatBurialLocation,
  type FormattedBiographyDate,
} from '../biographyChronology';
import {
  applyBiographyAffixes,
  formatChildPageSuffix,
} from '../biographyTemplate';
import {
  getParents,
  isAttachedSpouseNode,
  type LineageGraphIndex,
  type ReadModelTopologyLookups,
  toChineseNumber,
} from '../lineageGraphIndex';

/**
 * 人物行传基础契约、标点/失考矩阵与事实提取内部深模块（ADR-0120 / ADR-0121）。
 */

/** Person.extras 中用于标记传记是否已由人工编辑的布尔键。 */
export const BIOGRAPHY_MANUAL_KEY = 'biographyManual';

/** 欧式五世格竖排多子女专列占位令牌（私用区字符，仅在 `eulerStructuredChildren` 开启时产出）。 */
export const EULER_CHILDREN_SLOT_TOKEN = '\uE000';

/** 非欧式流式行传子女 `$page` 占位令牌边界（私用区字符，供页码重排后精确回填）。 */
export const CHILD_PAGE_TOKEN_OPEN = '\uE001';
export const CHILD_PAGE_TOKEN_CLOSE = '\uE002';

export const TRAILING_PUNCT_RE = /[，。；：、,.!?;:]$/;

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
  /** 成书世系表已由世标与标题行展示世次和谱名时，省略正文首句重复的「第X世」与「谱名」（ADR-0120）。 */
  omitHeaderIdentity?: boolean;
  /** 子女 personId → 印刷页码映射，供子女后缀 `$page` 变量逐名替换。 */
  childPageById?: ReadonlyMap<string, number>;
  /** 非欧式重排模板专用：子女 personId → 私用区占位令牌映射，优先于 `childPageById`。 */
  childPageTokenById?: ReadonlyMap<string, string>;
  /** 欧式五世格竖排模式下以占位令牌交由排印引擎输出多子女专列底端对齐与页码徽章。 */
  eulerStructuredChildren?: boolean;
}

export interface GenerateBiographyOptions {
  clanSurname?: string;
  lookups?: ReadModelTopologyLookups;
  /** 用于未成年人（<18岁）判断的基准公历年，默认当前年份。 */
  referenceYear?: number;
  /** 谱书版式行传格式规则（ADR-0109 / ADR-0120）。 */
  format?: BiographyFormatOptions;
}

export function stripTrailingPunctuation(text: string): string {
  return text.trim().replace(/[。；;，,、]+$/g, '');
}

export function formatBirthPhrase(
  formatted: FormattedBiographyDate,
  fmt?: BookBirthDateFormat,
): string {
  const { dateText, missingSuffix } = formatted;
  if (fmt === 'born_date') return `生${dateText}${missingSuffix}`;
  if (fmt === 'born_in') return `生于${dateText}${missingSuffix}`;
  return `${dateText}生${missingSuffix}`;
}

export function formatDeathPhrase(
  formatted: FormattedBiographyDate,
  fmt?: BookDeathDateFormat,
): string {
  const { dateText, missingSuffix } = formatted;
  if (fmt === 'died_in') return `殁于${dateText}${missingSuffix}`;
  if (fmt === 'zu_date') return `卒${dateText}${missingSuffix}`;
  return `${dateText}殁${missingSuffix}`;
}

export interface MissingVitalClauses {
  birthMissing: string | null;
  deathMissing: string | null;
  burialMissing: string | null;
  combinedMissing: string | null;
}

/**
 * ADR-0120 已故族人生/卒/葬缺项失考判定矩阵（绝不对在世族人调用）。
 */
export function resolveMissingVitalClauses(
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

export function joinWithPunctuationStyle(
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

export function mergeAdjacentRuns(
  runs: readonly BiographyTextRun[],
): BiographyTextRun[] {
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

export function shouldOmitEmptyBiography(
  hasSubstantiveContent: boolean,
  policy: BookEmptyBioPolicy | undefined,
  personSex: PersonDto['sex'],
): boolean {
  if (hasSubstantiveContent || !policy) return false;
  if (policy === 'none' || policy === 'self_none') return true;
  if (policy === 'male_only' && personSex === 'female') return true;
  if (policy === 'female_only' && personSex !== 'female') return true;
  return false;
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

export function formatBioDate(
  ev: PersonEventDto | undefined,
  fallbackYear?: number | null,
): string {
  if (ev?.structuredDate) {
    const formatted = formatGenealogyDate(ev.structuredDate, {
      includeTime: false,
    }).trim();
    if (formatted) return formatted;
  }
  if (typeof fallbackYear === 'number' && Number.isFinite(fallbackYear)) {
    return fallbackYear < 0
      ? `公元前${Math.abs(fallbackYear)}年`
      : `${fallbackYear}年`;
  }
  return '';
}

export function formatSpouseFullName(sp: PersonDto): string {
  const sSurname = sp.surname?.trim() || '';
  const sRaw = sp.displayName.trim();
  if (sSurname && sRaw && !sRaw.startsWith(sSurname)) {
    return `${sSurname}${sRaw}`;
  }
  return sRaw || sSurname || '配偶';
}

export function formatBirthItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookBirthDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(
      formatted.dateText,
      item.prefix,
      item.suffix,
    );
    return `${core}${formatted.missingSuffix}`;
  }
  return formatBirthPhrase(formatted, legacyFmt);
}

export function formatDeathItemText(
  formatted: FormattedBiographyDate,
  item: BookBiographyItemConfig,
  legacyFmt?: BookDeathDateFormat,
): string {
  if (item.prefix !== undefined || item.suffix !== undefined) {
    const core = applyBiographyAffixes(
      formatted.dateText,
      item.prefix,
      item.suffix,
    );
    return `${core}${formatted.missingSuffix}`;
  }
  return formatDeathPhrase(formatted, legacyFmt);
}

/**
 * 人物传记事实提取器（称谓/别名、排行、子女、生平履历预算裁剪与生卒葬快照，P3-2B）。
 */

const LIFE_EVENT_EXCLUDE = new Set<PersonEventType>([
  'birth',
  'death',
  'burial',
  'reburial',
  'cremation',
  'marriage',
  'divorce',
  'engagement',
]);

const LIFE_EVENT_LABELS: Partial<Record<PersonEventType, string>> = {
  graduation: '毕业',
  degree: '获学位',
  military_service: '服役',
  retirement: '退休',
  residence: '迁居',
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
  year: number;
  index: number;
  bucket: LifeFactBucket;
}

export interface AliasBuckets {
  zi: string[];
  hao: string[];
  commonNames: string[];
  titles: string[];
  templeNames: string[];
  posthumous: string[];
  otherNames: string[];
}

export function formatHeaderAliases(person: PersonDto): {
  headerAliases: string[];
  titleAliases: string[];
  posthumousAliases: string[];
} {
  const headerAliases: string[] = [];
  const titleAliases: string[] = [];
  const templeAliases: string[] = [];
  const posthumousOnly: string[] = [];
  for (const rawName of person.names ?? []) {
    if (rawName.isPrimary) continue;
    const sem = resolvePersonNameSemantics(rawName);
    if (!sem) continue;
    const { fullName, displayType, bioSlot } = sem;
    if (bioSlot === 'title') {
      titleAliases.push(fullName);
    } else if (bioSlot === 'temple') {
      templeAliases.push(sem.strippedValue);
    } else if (bioSlot === 'posthumous') {
      posthumousOnly.push(
        fullName.startsWith('谥') ? fullName : `谥${fullName}`,
      );
    } else if (sem.kind === 'milk') {
      continue;
    } else if (displayType && displayType !== '其他' && displayType !== '别名') {
      headerAliases.push(
        fullName.startsWith(displayType)
          ? fullName
          : `${displayType}${fullName}`,
      );
    } else {
      headerAliases.push(fullName);
    }
  }
  return {
    headerAliases,
    titleAliases,
    posthumousAliases: [...templeAliases, ...posthumousOnly],
  };
}

export function extractAliasBuckets(person: PersonDto): AliasBuckets {
  const buckets: AliasBuckets = {
    zi: [],
    hao: [],
    commonNames: [],
    titles: [],
    templeNames: [],
    posthumous: [],
    otherNames: [],
  };
  const extraNames: string[] = [];
  for (const rawName of person.names ?? []) {
    if (rawName.isPrimary) continue;
    const sem = resolvePersonNameSemantics(rawName);
    if (!sem) continue;
    if (sem.kind === 'courtesy') {
      buckets.zi.push(sem.strippedValue);
    } else if (sem.kind === 'art') {
      buckets.hao.push(sem.strippedValue);
    } else if (sem.kind === 'common') {
      buckets.commonNames.push(sem.strippedValue);
    } else if (sem.bioSlot === 'title') {
      buckets.titles.push(sem.strippedValue);
    } else if (sem.bioSlot === 'temple') {
      buckets.templeNames.push(sem.strippedValue);
    } else if (sem.bioSlot === 'posthumous') {
      buckets.posthumous.push(sem.strippedValue);
    } else if (sem.kind === 'milk') {
      // 行传不含乳名字段
      continue;
    } else if (
      sem.kind === 'aka' ||
      sem.kind === 'former' ||
      sem.kind === 'other'
    ) {
      extraNames.push(sem.strippedValue);
    }
  }
  buckets.commonNames = Array.from(new Set(buckets.commonNames));
  buckets.otherNames = Array.from(new Set(extraNames));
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
    const placeText = resolveEventPlaceText(ev, formatGenealogyPlace);
    const agencyText = ev.agency ? stripTrailingPunctuation(ev.agency) : '';
    const descText = ev.description
      ? stripTrailingPunctuation(ev.description)
      : '';
    const combinedDesc = [agencyText, descText].filter(Boolean).join('');
    const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';

    if (!dateText && !placeText && !combinedDesc && !customLabel) return;

    const eventLabel = customLabel || LIFE_EVENT_LABELS[evType] || '';
    const needLabel =
      Boolean(eventLabel) &&
      (!combinedDesc ||
        (!combinedDesc.startsWith(eventLabel) &&
          !combinedDesc.startsWith(eventLabel[0])));
    const rawClause = [
      dateText,
      needLabel ? eventLabel : '',
      placeText,
      combinedDesc,
    ]
      .filter(Boolean)
      .join('');
    const clause = stripTrailingPunctuation(rawClause);
    if (!clause || options.seen.has(clause)) return;
    options.seen.add(clause);

    const year = extractGregorianYear(ev.structuredDate) ?? -999999;
    candidates.push({
      text: clause,
      year,
      index,
      bucket,
    });
  });
  return candidates;
}

function sortFactsChronologically(
  candidates: readonly PackedLifeFact[],
): PackedLifeFact[] {
  return [...candidates].sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.index - b.index;
  });
}

function resolveIntraBucketSeparator(
  punctuation?: BookPunctuationStyle,
): string {
  if (punctuation === 'space') return ' ';
  if (punctuation === 'none') return '';
  return '；';
}

export function buildLifeFactsSentence(
  person: PersonDto,
  biographyPunctuation?: BookPunctuationStyle,
): string {
  const candidates = collectLifeFactCandidates(person.events ?? [], {
    excludeOtherFactsBucket: true,
    seen: new Set<string>(),
  });
  const ordered = sortFactsChronologically(candidates);
  const sep = resolveIntraBucketSeparator(biographyPunctuation);
  return ordered.length > 0 ? ordered.map((item) => item.text).join(sep) : '';
}

export function buildCategorizedLifeFacts(
  person: PersonDto,
  biographyPunctuation?: BookPunctuationStyle,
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
    if (attr.kind === 'custom') {
      const label = attr.label?.trim();
      const clause = label ? `${label}${val}` : val;
      if (!seen.has(clause)) {
        seen.add(clause);
        buckets.other_facts.push(clause);
      }
    }
  }

  // 2) 非生卒婚葬事件，按时间线完整收录（无固定字数截断）
  const candidates = collectLifeFactCandidates(person.events ?? [], {
    excludeOtherFactsBucket: false,
    seen,
  });
  const ordered = sortFactsChronologically(candidates);

  for (const item of ordered) {
    buckets[item.bucket].push(item.text);
  }

  const sep = resolveIntraBucketSeparator(biographyPunctuation);
  return {
    education: buckets.education.join(sep),
    career: buckets.career.join(sep),
    residence: buckets.residence.join(sep),
    other_facts: buckets.other_facts.join(sep),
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
  options?: {
    childPageById?: ReadonlyMap<string, number>;
    childPageTokenById?: ReadonlyMap<string, string>;
    childSuffixTemplate?: string;
  },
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
  const formatKid = (child: PersonDto): string => {
    const baseName = formatGivenName(
      getPersonGivenName(child),
      effectiveSurname,
    );
    if (!baseName) return '';
    if (options?.childSuffixTemplate?.includes('$page')) {
      const token = options.childPageTokenById?.get(child.id);
      if (token) return `${baseName}${token}`;
      const pageSfx = formatChildPageSuffix(
        options.childSuffixTemplate,
        options.childPageById?.get(child.id),
      );
      if (pageSfx) return `${baseName}${pageSfx.text}`;
    }
    return baseName;
  };
  const childSegments: string[] = [];
  if (sons.length > 0) {
    const sonNames = sons.map(formatKid).filter(Boolean);
    if (sonNames.length > 0) {
      childSegments.push(
        `${toChineseNumber(sons.length)}子${sonNames.join(childSep)}`,
      );
    }
  }
  if (daughters.length > 0) {
    const daughterNames = daughters.map(formatKid).filter(Boolean);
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

export function formatDispositionEventText(ev: PersonEventDto): string {
  const dateText = formatBioDate(ev, null);
  const directPlace = ev.place ? stripTrailingPunctuation(ev.place) : '';
  const region = directPlace
    ? directPlace
    : ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
  const desc = ev.description ? stripTrailingPunctuation(ev.description) : '';
  let placeText: string;
  if (region && desc) {
    if (desc.includes(region)) placeText = desc;
    else if (region.includes(desc)) placeText = region;
    else placeText = `${region}${desc}`;
  } else {
    placeText = region || desc;
  }
  return [dateText, placeText].filter(Boolean).join('');
}

export function extractDispositionEventsText(
  person: PersonDto,
  type: 'cremation' | 'reburial',
  biographyPunctuation?: BookPunctuationStyle,
): string {
  const matched = (person.events ?? [])
    .map((ev, index) => ({
      ev,
      index,
      year: extractGregorianYear(ev.structuredDate) ?? -999999,
    }))
    .filter(({ ev }) => normalizeEventType(ev.type) === type)
    .sort((a, b) => (a.year !== b.year ? a.year - b.year : a.index - b.index));
  const seen = new Set<string>();
  const parts: string[] = [];
  for (const { ev } of matched) {
    const text = stripTrailingPunctuation(formatDispositionEventText(ev));
    if (!text || seen.has(text)) continue;
    seen.add(text);
    parts.push(text);
  }
  return parts.join(resolveIntraBucketSeparator(biographyPunctuation));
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
  cremationText: string;
  reburialText: string;
  derivedAge: number | null;
}

export function extractPersonVitalSnapshot(
  person: PersonDto,
  ageConvention: BiographyAgeConvention = 'virtual',
  biographyPunctuation?: BookPunctuationStyle,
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
  const cremationText = !person.isLiving
    ? extractDispositionEventsText(person, 'cremation', biographyPunctuation)
    : '';
  const reburialText = !person.isLiving
    ? extractDispositionEventsText(person, 'reburial', biographyPunctuation)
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
    cremationText,
    reburialText,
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
  return headerText ? `${headerText}，${birthPhrase}。` : `${birthPhrase}。`;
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
      threeEraOverride: true,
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
  const directPlace = ev?.place?.trim() || '';
  const sp = ev?.structuredPlace;
  const region = directPlace
    ? directPlace
    : sp && sp.kind === 'structured'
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

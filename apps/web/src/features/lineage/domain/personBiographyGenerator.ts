import type {
  BookBiographyField,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookEmptyBioPolicy,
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
  calculateAgeDisplay,
  getPersonDeathManualAge,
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

/** 第③段生平履历通用字数预算（全场景统一，不区分详情页与谱书编译）。 */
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

export interface BiographyFormatOptions {
  fields?: readonly BookBiographyField[];
  biographyPunctuation?: BookPunctuationStyle;
  childrenPunctuation?: BookPunctuationStyle;
  emptyBiographyPolicy?: BookEmptyBioPolicy;
  birthDateFormat?: BookBirthDateFormat;
  deathDateFormat?: BookDeathDateFormat;
}

export interface GenerateBiographyOptions {
  clanSurname?: string;
  lookups?: ReadModelTopologyLookups;
  /** 用于未成年人（<18岁）判断的基准公历年，默认当前年份。 */
  referenceYear?: number;
  /** 第③段履历字数预算（默认 80 字，全场景通用）。 */
  lifeFactsBudget?: number;
  /** 谱书版式行传格式规则（ADR-0109）；缺省保持默认七段式句号格式。 */
  format?: BiographyFormatOptions;
}

function formatBirthPhrase(dateText: string, fmt?: BookBirthDateFormat): string {
  if (fmt === 'date_born') return `${dateText}生`;
  if (fmt === 'born_date') return `生${dateText}`;
  return `生于${dateText}`;
}

function formatDeathPhrase(dateText: string, fmt?: BookDeathDateFormat): string {
  if (fmt === 'died_in') return `殁于${dateText}`;
  if (fmt === 'date_died') return `${dateText}殁`;
  if (fmt === 'zu_date') return `卒${dateText}`;
  return `卒于${dateText}`;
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

function formatHeaderAliases(person: PersonDto): string[] {
  const items = getPersonAliasItems(person);
  const parts: string[] = [];
  for (const item of items) {
    const fullName = [item.surname?.trim(), item.name?.trim()].filter(Boolean).join('');
    if (!fullName) continue;
    const type = item.type?.trim();
    if (type === '字' || type === '号') {
      parts.push(fullName.startsWith(type) ? fullName : `${type}${fullName}`);
    } else if (type === '曾用名' || type === '乳名' || type === '谱名') {
      parts.push(fullName.startsWith(type) ? fullName : `${type}${fullName}`);
    } else if (type === '谥号' || type === '谥') {
      parts.push(fullName.startsWith('谥') ? fullName : `谥${fullName}`);
    } else {
      parts.push(fullName);
    }
  }
  return parts;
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

    const dateText = ev.structuredDate
      ? formatGenealogyDate(ev.structuredDate, { includeTime: false }).trim()
      : '';
    const placeText = ev.structuredPlace
      ? formatGenealogyPlace(ev.structuredPlace).trim()
      : '';
    const descText = ev.description ? stripTrailingPunctuation(ev.description) : '';
    const customLabel = evType === 'other' ? ev.subType?.trim() || '' : '';

    if (!dateText && !placeText && !descText && !customLabel) return;

    const rawClause = descText
      ? [dateText, placeText, descText].filter(Boolean).join('')
      : [dateText, customLabel || LIFE_EVENT_LABELS[evType] || '', placeText]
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
  personBurialPlace: string,
): string[] {
  if (spouses.length === 0) return [];

  const items = spouses.map((sp, index) => {
    const rawRel = topology.getRankLabel(sp.id)?.trim() || '';
    const defaultRel =
      person.sex === 'female' && sp.sex === 'male'
        ? '夫'
        : index === 0
          ? '配'
          : '继配';
    const rel = rawRel || defaultRel;
    const fullName = formatSpouseFullName(sp);

    const spBirthEv = getPersonVitalEvent(sp, 'birth');
    const spBirthDate = formatBioDate(spBirthEv, sp.birthYear);
    const spBirthPlace = getPersonPlaceDisplay(sp, 'birth').trim();

    const spDeathEv = getPersonVitalEvent(sp, 'death');
    const spDeathDate = !sp.isLiving ? formatBioDate(spDeathEv, sp.deathYear) : '';
    const spBurialPlace = !sp.isLiving ? getPersonPlaceDisplay(sp, 'burial').trim() : '';

    const detailParts: string[] = [];
    if (spBirthDate) detailParts.push(`生于${spBirthDate}`);
    if (spBirthPlace) detailParts.push(`出生地${spBirthPlace}`);
    if (spDeathDate) detailParts.push(`卒于${spDeathDate}`);
    if (spBurialPlace) {
      if (
        person.sex === 'male' &&
        personBurialPlace &&
        spBurialPlace === personBurialPlace
      ) {
        detailParts.push('与夫合葬');
      } else {
        detailParts.push(`葬${spBurialPlace}`);
      }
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

/**
 * 根据谱系规范（ADR-0080）自动生成人物七段式传记纯文本。
 * - 内置脱敏：不输出手机号/身份证号/邮箱/详细门牌，剥离时辰；在世未成年人（<18岁）仅输出身份头+出生年份。
 * - 缺项自动省略，严禁空括号，严禁自动推断“无嗣”。
 */
export function generatePersonBiography(
  person: PersonDto,
  allPersons: PersonDto[],
  graphIndex: LineageGraphIndex,
  options?: GenerateBiographyOptions,
): string {
  const clanSurname = options?.clanSurname?.trim() || '';
  const topology = options?.lookups ?? createTopologyLookups(allPersons, graphIndex);
  const personById = new Map(allPersons.map((p) => [p.id, p]));
  const isSpouse = isAttachedSpouseNode(graphIndex, person.id);
  const effectiveSurname = isSpouse
    ? person.surname?.trim() || ''
    : person.surname?.trim() || clanSurname;

  // ① 身份头
  const generation = getPersonGeneration(person.id, graphIndex);
  const genLabel = generation >= 1 ? `第${toChineseNumber(generation)}世` : '';
  const nameLabel = isSpouse
    ? formatSpouseFullName(person)
    : formatGivenName(getPersonGivenName(person), effectiveSurname) ||
      person.displayName.trim() ||
      '未命名';
  const headBase = [genLabel, nameLabel].filter(Boolean).join(' ');

  const fmt = options?.format;
  const fieldSet = fmt?.fields ? new Set<BookBiographyField>(fmt.fields) : null;
  const hasField = (f: BookBiographyField) => !fieldSet || fieldSet.has(f);

  const headerParts: string[] = [headBase];
  const aliasParts = hasField('aliases') ? formatHeaderAliases(person) : [];
  if (aliasParts.length > 0) {
    headerParts.push(...aliasParts);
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

  if (!hasField('rank')) {
    // 排行称谓已关闭
  } else if (person.relationTitle?.trim()) {
    headerParts.push(person.relationTitle.trim());
  } else if (fatherName && !isSpouse) {
    if (fatherEdge?.kind === 'ritual_heir') {
      headerParts.push(`出嗣${fatherName}`);
    } else if (fatherEdge?.kind === 'adoptive_parent') {
      headerParts.push(`养于${fatherName}`);
    } else {
      const relationLabel = fatherEdge?.roleLabel?.trim();
      const customRelation =
        relationLabel && relationLabel !== '生子' && relationLabel !== '生女'
          ? relationLabel
          : '';
      const displayRank =
        customRelation ||
        resolvedRank ||
        (person.sex === 'female' ? '女' : '子');
      headerParts.push(
        displayRank.startsWith('之')
          ? `${fatherName}${displayRank}`
          : `${fatherName}之${displayRank}`,
      );
    }
  } else if (
    !isSpouse &&
    generation <= Math.max(1, graphIndex.startGeneration || 1) &&
    parentEdges.length === 0
  ) {
    headerParts.push('开基始祖');
  }

  const headerSentence = headerParts.filter(Boolean).join('，');

  // 未成年人（在世且 < 18 岁）脱敏保护：仅保留身份头 + 出生年份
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
    return `${headerSentence}，生于${birthYear}年。`;
  }

  const sentences: string[] = [];
  if (headerSentence) sentences.push(headerSentence);

  // ② 出生
  const birthDate = hasField('birth_date')
    ? formatBioDate(birthEv, person.birthYear)
    : '';
  const birthPlace = hasField('birth_place')
    ? getPersonPlaceDisplay(person, 'birth').trim()
    : '';
  const birthParts: string[] = [];
  if (birthDate) birthParts.push(formatBirthPhrase(birthDate, fmt?.birthDateFormat));
  if (birthPlace) birthParts.push(`出生地${birthPlace}`);
  if (birthParts.length > 0) {
    sentences.push(birthParts.join('，'));
  }

  // ③ 生平履历（80字整条打包）
  const lifeBudget = options?.lifeFactsBudget ?? DEFAULT_LIFE_FACTS_BUDGET;
  const lifeSentence = hasField('life_facts')
    ? buildLifeFactsSentence(person, lifeBudget)
    : '';
  if (lifeSentence) {
    sentences.push(lifeSentence);
  }

  // ④ 卒年与安葬
  const burialPlace = !person.isLiving
    ? getPersonPlaceDisplay(person, 'burial').trim()
    : '';
  if (!person.isLiving) {
    const deathEv = getPersonVitalEvent(person, 'death');
    const burialEv = getPersonVitalEvent(person, 'burial');
    const deathDate = formatBioDate(deathEv, person.deathYear);
    const deathPlace = getPersonPlaceDisplay(person, 'death').trim();
    const burialDate = formatBioDate(burialEv, null);

    const hasBirthInfo = birthParts.length > 0;
    const hasDeathOrBurial = Boolean(
      deathDate || deathPlace || burialDate || burialPlace,
    );

    if (!hasBirthInfo && !hasDeathOrBurial) {
      sentences.push('生卒葬不详');
    } else if (!hasDeathOrBurial) {
      sentences.push('卒葬不详');
    } else {
      const deathParts: string[] = [];
      if (deathDate && hasField('death_date')) {
        deathParts.push(formatDeathPhrase(deathDate, fmt?.deathDateFormat));
      }
      if (deathPlace && hasField('death_date')) {
        deathParts.push(deathDate ? `卒地${deathPlace}` : `卒于${deathPlace}`);
      }

      const manualAge = getPersonDeathManualAge(person);
      const calcAge = calculateAgeDisplay(person);
      const deathYear =
        extractGregorianYear(deathEv?.structuredDate) ?? person.deathYear ?? null;
      const derivedAge =
        manualAge ??
        calcAge ??
        (birthYear !== null && deathYear !== null && deathYear >= birthYear
          ? deathYear - birthYear
          : null);
      if (hasField('age') && derivedAge !== null && derivedAge !== undefined) {
        deathParts.push(`享年${derivedAge}岁`);
      }

      if (hasField('burial_place') && (burialDate || burialPlace)) {
        deathParts.push(`葬${[burialDate, burialPlace].filter(Boolean).join('')}`);
      }

      if (deathParts.length > 0) {
        sentences.push(deathParts.join('，'));
      }
    }
  }

  // ⑤ 配偶（硬句号分句）
  if (!isSpouse && hasField('spouses')) {
    const spouses = topology.getSpouses(person.id);
    const spouseSentences = buildSpouseSentences(
      person,
      spouses,
      topology,
      burialPlace,
    );
    sentences.push(...spouseSentences);
  }

  // ⑥ 子嗣（永不自动推断“无嗣”）
  const children = hasField('children') ? topology.getChildren(person.id) : [];
  const sons = children.filter((c) => c.sex !== 'female');
  const daughters = children.filter((c) => c.sex === 'female');
  const childSep =
    fmt?.childrenPunctuation === 'space'
      ? ' '
      : fmt?.childrenPunctuation === 'none'
        ? ''
        : '、';
  const childSegments: string[] = [];
  if (sons.length > 0) {
    const sonNames = sons
      .map((s) => formatGivenName(getPersonGivenName(s), effectiveSurname))
      .filter(Boolean);
    if (sonNames.length > 0) {
      childSegments.push(
        `生${toChineseNumber(sons.length)}子${fmt?.childrenPunctuation === 'none' ? '' : '：'}${sonNames.join(childSep)}`,
      );
    }
  }
  if (daughters.length > 0) {
    const daughterNames = daughters
      .map((d) => formatGivenName(getPersonGivenName(d), effectiveSurname))
      .filter(Boolean);
    if (daughterNames.length > 0) {
      const prefix = childSegments.length > 0 ? '' : '生';
      childSegments.push(
        `${prefix}${toChineseNumber(daughters.length)}女${fmt?.childrenPunctuation === 'none' ? '' : '：'}${daughterNames.join(childSep)}`,
      );
    }
  }
  if (childSegments.length > 0) {
    sentences.push(
      joinWithPunctuationStyle(
        childSegments,
        fmt?.childrenPunctuation,
        '；',
        '',
      ),
    );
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

import type {
  BookBiographyField,
  BookBiographyTemplate,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookEmptyBioPolicy,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import type {
  BiographyAgeConvention,
  FormattedBiographyDate,
} from './biographyChronology';
import type { PersonDto, PersonEventDto } from '../api';
import type { ReadModelTopologyLookups } from './lineageGraphIndex';
import { formatGenealogyDate } from '../../date-input';

/**
 * 人物行传基础类型、手工标记开关、标点拼接与空传策略纯基础层（ADR-0120 / P3-2B）。
 */

/** Person.extras 中用于标记传记是否已由人工编辑的布尔键。 */
export const BIOGRAPHY_MANUAL_KEY = 'biographyManual';

/** 特殊情形/生平履历通用字数预算（全场景统一，不区分详情页与谱书编译）。 */
export const DEFAULT_LIFE_FACTS_BUDGET = 80;

export const TRAILING_PUNCT_RE = /[，。；：、,.!?;:]$/;

export type BiographyProfileRole =
  | 'member'
  | 'spouse'
  | 'maleMember'
  | 'femaleMember'
  | 'maleSpouse'
  | 'femaleSpouse';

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

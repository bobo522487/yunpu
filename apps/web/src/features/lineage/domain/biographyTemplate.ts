import {
  BOOK_BIOGRAPHY_ITEM_KEYS,
  BOOK_BIOGRAPHY_SPOUSE_ITEM_KEYS,
  type BookBiographyField,
  type BookBiographyItemConfig,
  type BookBiographyItemFormat,
  type BookBiographySeparator,
  type BookBiographyItemKey,
  type BookBiographyTemplate,
  type BookBirthDateFormat,
  type BookDeathDateFormat,
  type BookLineageStyle,
  type BookPunctuationStyle,
} from '@yunpu/shared';
import { finalizeGenealogyDate } from '../../date-input';
import type { PersonDto } from '../api';
import { buildLineageGraphIndex, type LineageGraphIndex } from './lineageGraphIndex';

export type BiographyProfileRole =
  | 'member'
  | 'spouse'
  | 'maleMember'
  | 'femaleMember'
  | 'maleSpouse'
  | 'femaleSpouse';

export interface BiographyItemMeta {
  key: BookBiographyItemKey;
  label: string;
  description: string;
  prefixable: boolean;
  memberOnly: boolean;
  fixedFormatHint?: string;
}

const ACTIVE_MEMBER_ITEM_KEYS: readonly BookBiographyItemKey[] =
  BOOK_BIOGRAPHY_ITEM_KEYS.filter((k) => k !== 'common_name');
const ACTIVE_SPOUSE_ITEM_KEYS: readonly BookBiographyItemKey[] =
  BOOK_BIOGRAPHY_SPOUSE_ITEM_KEYS.filter((k) => k !== 'common_name');
const SPOUSE_ALLOWED_SET = new Set<string>(ACTIVE_SPOUSE_ITEM_KEYS);

export const BIOGRAPHY_ITEM_META: Readonly<
  Record<BookBiographyItemKey, BiographyItemMeta>
> = {
  zi: {
    key: 'zi',
    label: '字',
    description: '人物表字（称谓类型为「字」）',
    prefixable: true,
    memberOnly: false,
  },
  hao: {
    key: 'hao',
    label: '号',
    description: '人物别号（称谓类型为「号」）',
    prefixable: true,
    memberOnly: false,
  },
  common_name: {
    key: 'common_name',
    label: '常用名',
    description: '身份证名 / 常用名（称谓类型为「常用名」）',
    prefixable: true,
    memberOnly: false,
  },
  other_names: {
    key: 'other_names',
    label: '又名',
    description: '常用名、别名、曾用名、乳名等（默认前缀「又名」，多项以顿号连接）',
    prefixable: true,
    memberOnly: false,
  },
  rank: {
    key: 'rank',
    label: '排行称谓',
    description: '排行与亲属承嗣称谓（如长子、出嗣某公、开基始祖）',
    prefixable: false,
    memberOnly: true,
    fixedFormatHint: '固定称谓',
  },
  birth_date: {
    key: 'birth_date',
    label: '出生日期',
    description: '按标准纪年展示，由「出生日期格式」控制前缀',
    prefixable: false,
    memberOnly: false,
    fixedFormatHint: '由日期格式控制',
  },
  birth_place: {
    key: 'birth_place',
    label: '出生地',
    description: '出生事件记载的地点',
    prefixable: true,
    memberOnly: false,
  },
  education: {
    key: 'education',
    label: '学历求学',
    description: '学历属性与求学、毕业、学位事件',
    prefixable: true,
    memberOnly: false,
  },
  career: {
    key: 'career',
    label: '职业任职',
    description: '职业属性与任职、服役、退休事件',
    prefixable: true,
    memberOnly: false,
  },
  residence: {
    key: 'residence',
    label: '居地迁徙',
    description: '居住、迁出、迁入事件（不含敏感联系地址）',
    prefixable: true,
    memberOnly: false,
  },
  other_facts: {
    key: 'other_facts',
    label: '其他履历',
    description: '过继、其他生平事件与自定义非敏感属性',
    prefixable: true,
    memberOnly: false,
  },
  death_date: {
    key: 'death_date',
    label: '去世日期',
    description: '已故人物卒日与卒地，由「去世日期格式」控制前缀',
    prefixable: false,
    memberOnly: false,
    fixedFormatHint: '由日期格式控制',
  },
  age: {
    key: 'age',
    label: '享年',
    description: '已故人物寿数（固定输出「享年X岁」）',
    prefixable: false,
    memberOnly: false,
    fixedFormatHint: '固定格式',
  },
  posthumous: {
    key: 'posthumous',
    label: '谥号',
    description: '人物谥号（称谓类型为「谥号」）',
    prefixable: true,
    memberOnly: false,
  },
  burial_place: {
    key: 'burial_place',
    label: '安葬地',
    description: '安葬日期与葬地（同葬配偶自动输出「与夫合葬」）',
    prefixable: true,
    memberOnly: false,
  },
  spouses: {
    key: 'spouses',
    label: '配偶信息',
    description: '按「外姓配偶」模板递归生成各配偶传记',
    prefixable: false,
    memberOnly: true,
    fixedFormatHint: '按配偶模板',
  },
  children: {
    key: 'children',
    label: '子女列表',
    description: '子嗣人数与名讳（绝不自动推断「无嗣」）',
    prefixable: false,
    memberOnly: true,
    fixedFormatHint: '固定格式',
  },
};

export interface ResolvedBiographyTemplate {
  splitByGender: boolean;
  overrideManualBiography: boolean;
  customized: boolean;
  member: BookBiographyItemConfig[];
  spouse: BookBiographyItemConfig[];
  maleMember: BookBiographyItemConfig[];
  femaleMember: BookBiographyItemConfig[];
  maleSpouse: BookBiographyItemConfig[];
  femaleSpouse: BookBiographyItemConfig[];
}

export interface LegacyBiographyFormatOptions {
  birthDateFormat?: BookBirthDateFormat;
  deathDateFormat?: BookDeathDateFormat;
  biographyPunctuation?: BookPunctuationStyle;
  childrenPunctuation?: BookPunctuationStyle;
}

export function getDefaultItemFormat(
  key: BookBiographyItemKey,
): BookBiographyItemFormat | undefined {
  if (key === 'birth_date' || key === 'death_date') {
    return { dateStyle: 'three_era', includeTime: true, missingPolicy: 'mark' };
  }
  if (key === 'age') {
    return { ageConvention: 'virtual' };
  }
  if (key === 'birth_place') {
    return { placeGranularity: 'full' };
  }
  if (key === 'burial_place') {
    return { placeGranularity: 'detail_only' };
  }
  if (key === 'children') {
    return { childrenPunctuation: 'punctuation' };
  }
  return undefined;
}

/** ADR-0121：全部行传条目均支持前/后拼接词。保留导出名以兼容历史调用方。 */
export function isBiographyItemPrefixable(_key: BookBiographyItemKey): boolean {
  return true;
}

export function applyBiographyPrefix(value: string, prefix?: string): string {
  const cleanVal = value.trim();
  if (!cleanVal) return '';
  const cleanPrefix = (prefix ?? '').trim().slice(0, 12);
  if (!cleanPrefix) return cleanVal;
  if (cleanVal.startsWith(cleanPrefix)) return cleanVal;
  // 去掉前缀末尾标点做幂等对比（例如前缀「葬」与值「葬青山」、前缀「谥号：」与值「谥号：文正」）
  const barePrefix = cleanPrefix.replace(/[：:、\s]+$/, '');
  if (barePrefix && cleanVal.startsWith(barePrefix)) {
    return cleanVal;
  }
  return `${cleanPrefix}${cleanVal}`;
}

export function applyBiographySuffix(value: string, suffix?: string): string {
  const cleanVal = value.trim();
  if (!cleanVal) return '';
  const cleanSuffix = (suffix ?? '').trim().slice(0, 12);
  if (!cleanSuffix) return cleanVal;
  if (cleanVal.endsWith(cleanSuffix)) return cleanVal;
  // 若后缀仅由标点组成，直接拼接
  if (/^[，。；：、,.!?;:]+$/.test(cleanSuffix)) {
    return `${cleanVal}${cleanSuffix}`;
  }
  const bareSuffix = cleanSuffix.replace(/^[：:、\s]+|[，。；：、,.!?;:\s]+$/g, '');
  if (bareSuffix && cleanVal.endsWith(bareSuffix)) {
    const trailingPunct = cleanSuffix.slice(cleanSuffix.indexOf(bareSuffix) + bareSuffix.length);
    return `${cleanVal}${trailingPunct}`;
  }
  return `${cleanVal}${cleanSuffix}`;
}

export function applyBiographyAffixes(
  value: string,
  prefix?: string,
  suffix?: string,
): string {
  const withPrefix = applyBiographyPrefix(value, prefix);
  return applyBiographySuffix(withPrefix, suffix);
}

function buildPresetProfile(
  allowedKeys: readonly BookBiographyItemKey[],
  style: BookLineageStyle | undefined,
  spouseDefaultPrefix: string = '配',
): BookBiographyItemConfig[] {
  const isModern = style === 'modern_double';
  const prefixes: Partial<Record<BookBiographyItemKey, string>> = {
    zi: '字',
    hao: '号',
    other_names: '又名',
    birth_date: '',
    birth_place: '出生地',
    education: '',
    career: '',
    residence: '',
    death_date: '',
    age: '享年',
    posthumous: '谥',
    burial_place: isModern ? '安葬于' : '葬',
    spouses: spouseDefaultPrefix,
    other_facts: '',
  };

  const suffixes: Partial<Record<BookBiographyItemKey, string>> = {
    birth_date: '生',
    death_date: '殁',
    age: '岁',
  };

  return allowedKeys.map((key) => {
    const defaultFormat = getDefaultItemFormat(key);
    return {
      key,
      enabled: key !== 'other_facts' && key !== 'posthumous',
      prefix: prefixes[key] ?? '',
      suffix: suffixes[key] ?? '',
      separator: 'auto' as BookBiographySeparator,
      bold: false,
      ...(defaultFormat ? { format: { ...defaultFormat } } : {}),
    };
  });
}

export function getDefaultBiographyTemplate(
  style?: BookLineageStyle,
): ResolvedBiographyTemplate {
  const member = buildPresetProfile(ACTIVE_MEMBER_ITEM_KEYS, style, '配');
  const femaleMember = buildPresetProfile(ACTIVE_MEMBER_ITEM_KEYS, style, '适');
  const spouse = buildPresetProfile(ACTIVE_SPOUSE_ITEM_KEYS, style, '配');
  return {
    splitByGender: false,
    overrideManualBiography: false,
    customized: false,
    member,
    spouse,
    maleMember: member.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined })),
    femaleMember,
    maleSpouse: spouse.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined })),
    femaleSpouse: spouse.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined })),
  };
}

function normalizeProfileItems(
  raw: readonly BookBiographyItemConfig[] | undefined,
  fallback: readonly BookBiographyItemConfig[],
  isSpouseProfile: boolean,
): BookBiographyItemConfig[] {
  if (!raw || raw.length === 0) {
    return fallback.map((item) => ({ ...item }));
  }

  const fallbackByKey = new Map(fallback.map((item) => [item.key, item]));
  const seen = new Set<BookBiographyItemKey>();
  const result: BookBiographyItemConfig[] = [];

  for (const item of raw) {
    if (seen.has(item.key)) continue;
    if (isSpouseProfile && !SPOUSE_ALLOWED_SET.has(item.key)) continue;
    if (!fallbackByKey.has(item.key)) continue;
    seen.add(item.key);
    const fb = fallbackByKey.get(item.key);
    const hasCustomPrefix = item.prefix !== undefined;
    const hasCustomSuffix = item.suffix !== undefined;
    const defaultFmt = getDefaultItemFormat(item.key);
    const mergedFormat =
      defaultFmt || item.format
        ? { ...(defaultFmt ?? {}), ...(fb?.format ?? {}), ...(item.format ?? {}) }
        : undefined;
    // 兼容旧版前导 newline/space：若前一项尚为默认 auto，则迁移到前一项的 separator
    if (result.length > 0 && item.separator === undefined) {
      const prev = result[result.length - 1];
      if (prev && prev.separator === 'auto') {
        if (item.newline) prev.separator = 'newline';
        else if (item.space) prev.separator = 'space';
      }
    }
    result.push({
      key: item.key,
      enabled: Boolean(item.enabled),
      prefix: (hasCustomPrefix ? item.prefix ?? '' : fb?.prefix ?? '').slice(0, 12),
      suffix: (hasCustomSuffix ? item.suffix ?? '' : fb?.suffix ?? '').slice(0, 12),
      separator: item.separator ?? fb?.separator ?? 'auto',
      bold: Boolean(item.bold),
      ...(mergedFormat ? { format: mergedFormat } : {}),
    });
  }

  for (const def of fallback) {
    if (!seen.has(def.key)) {
      result.push({ ...def });
    }
  }

  return result;
}

function applyLegacyFieldFlags(
  items: BookBiographyItemConfig[],
  legacyFields: readonly BookBiographyField[],
): BookBiographyItemConfig[] {
  const set = new Set<BookBiographyField>(legacyFields);
  const keyToLegacy: Record<BookBiographyItemKey, BookBiographyField> = {
    zi: 'aliases',
    hao: 'aliases',
    common_name: 'aliases',
    other_names: 'aliases',
    posthumous: 'aliases',
    rank: 'rank',
    birth_date: 'birth_date',
    birth_place: 'birth_place',
    education: 'life_facts',
    career: 'life_facts',
    residence: 'life_facts',
    other_facts: 'life_facts',
    death_date: 'death_date',
    age: 'age',
    burial_place: 'burial_place',
    spouses: 'spouses',
    children: 'children',
  };
  return items.map((item) => ({
    ...item,
    enabled: item.key === 'other_facts' ? false : set.has(keyToLegacy[item.key]),
  }));
}

/**
 * 解析并规范化谱书传记模板：
 * - 若未配置 `biographyTemplate`，按当前体例生成默认模板并兼容旧版 `biographyFields` 开关；
 * - 若已配置，补全缺漏原子项并过滤配偶不允许的条目，保证结构稳定。
 */
function applyLegacyFormatMigration(
  items: BookBiographyItemConfig[],
  legacyFormat?: LegacyBiographyFormatOptions,
): BookBiographyItemConfig[] {
  if (!legacyFormat) return items;
  return items.map((item) => {
    let next = { ...item };
    if (item.key === 'birth_date' && legacyFormat.birthDateFormat) {
      if (legacyFormat.birthDateFormat === 'born_in') {
        next = { ...next, prefix: '生于', suffix: '' };
      } else if (legacyFormat.birthDateFormat === 'born_date') {
        next = { ...next, prefix: '生', suffix: '' };
      } else if (legacyFormat.birthDateFormat === 'date_born') {
        next = { ...next, prefix: '', suffix: '生' };
      }
    } else if (item.key === 'death_date' && legacyFormat.deathDateFormat) {
      if (legacyFormat.deathDateFormat === 'died_in') {
        next = { ...next, prefix: '殁于', suffix: '' };
      } else if (legacyFormat.deathDateFormat === 'zu_date') {
        next = { ...next, prefix: '卒', suffix: '' };
      } else if (legacyFormat.deathDateFormat === 'date_died') {
        next = { ...next, prefix: '', suffix: '殁' };
      }
    }
    if (legacyFormat.biographyPunctuation === 'space') {
      next = { ...next, separator: 'space' };
    }
    if (item.key === 'children' && legacyFormat.childrenPunctuation) {
      next = {
        ...next,
        format: {
          ...(next.format ?? {}),
          childrenPunctuation: legacyFormat.childrenPunctuation,
        },
      };
    }
    return next;
  });
}

export function resolveBiographyTemplate(
  template: BookBiographyTemplate | undefined,
  legacyFields: readonly BookBiographyField[] | undefined,
  style?: BookLineageStyle,
  legacyFormat?: LegacyBiographyFormatOptions,
): ResolvedBiographyTemplate {
  const defaults = getDefaultBiographyTemplate(style);

  if (!template) {
    let member = defaults.member.map((i) => ({ ...i }));
    let spouse = defaults.spouse.map((i) => ({ ...i }));
    if (legacyFields) {
      member = applyLegacyFieldFlags(member, legacyFields);
      spouse = applyLegacyFieldFlags(spouse, legacyFields);
    }
    if (legacyFormat) {
      member = applyLegacyFormatMigration(member, legacyFormat);
      spouse = applyLegacyFormatMigration(spouse, legacyFormat);
    }
    return {
      ...defaults,
      member,
      spouse,
      maleMember: member.map((i) => ({ ...i })),
      femaleMember: member.map((i) => ({ ...i })),
      maleSpouse: spouse.map((i) => ({ ...i })),
      femaleSpouse: spouse.map((i) => ({ ...i })),
    };
  }

  const member = normalizeProfileItems(template.member, defaults.member, false);
  const spouse = normalizeProfileItems(template.spouse, defaults.spouse, true);
  const maleMember = normalizeProfileItems(
    template.maleMember,
    member,
    false,
  );
  const femaleMember = normalizeProfileItems(
    template.femaleMember,
    member,
    false,
  );
  const maleSpouse = normalizeProfileItems(
    template.maleSpouse,
    spouse,
    true,
  );
  const femaleSpouse = normalizeProfileItems(
    template.femaleSpouse,
    spouse,
    true,
  );

  return {
    splitByGender: Boolean(template.splitByGender),
    overrideManualBiography: Boolean(template.overrideManualBiography),
    customized: Boolean(template.customized),
    member,
    spouse,
    maleMember,
    femaleMember,
    maleSpouse,
    femaleSpouse,
  };
}

export function selectBiographyProfile(
  template: ResolvedBiographyTemplate,
  isSpouse: boolean,
  sex?: string | null,
): BookBiographyItemConfig[] {
  if (!template.splitByGender) {
    return isSpouse ? template.spouse : template.member;
  }
  const isFemale = sex === 'female';
  if (isSpouse) {
    return isFemale ? template.femaleSpouse : template.maleSpouse;
  }
  return isFemale ? template.femaleMember : template.maleMember;
}

export function countEnabledTemplateItems(
  items: readonly BookBiographyItemConfig[],
): number {
  return items.filter((item) => item.enabled).length;
}

/** 构造用于传记模板实时预览的典型族人样本集。 */
export interface BiographyPreviewSampleSet {
  clanSurname: string;
  persons: PersonDto[];
  graphIndex: LineageGraphIndex;
  rolePersonIds: Record<BiographyProfileRole, string>;
}

function createSamplePerson(
  overrides: Partial<PersonDto> & { id: string; displayName: string },
): PersonDto {
  return {
    projectId: 'sample-proj',
    lineageId: 'sample-lineage',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    surname: '陈',
    sex: 'male',
    isLiving: false,
    birthYear: null,
    deathYear: null,
    avatarKey: null,
    avatarAssetId: null,
    generationWord: null,
    biography: null,
    notes: null,
    relationTitle: null,
    extras: null,
    version: 1,
    names: [],
    events: [],
    attributes: [],
    ...overrides,
  };
}

let cachedSampleSet: BiographyPreviewSampleSet | null = null;

export function getBiographyPreviewSampleSet(): BiographyPreviewSampleSet {
  if (cachedSampleSet) return cachedSampleSet;

  const father = createSamplePerson({
    id: 'sample-father',
    displayName: '陈德明',
    sex: 'male',
    isLiving: false,
  });

  const maleMember = createSamplePerson({
    id: 'sample-male-member',
    displayName: '陈文远',
    sex: 'male',
    isLiving: false,
    birthYear: 1938,
    deathYear: 2016,
    names: [
      {
        id: 'sn-1',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'courtesy',
        value: '子敬',
        label: '字',
        surname: null,
        isPrimary: false,
        sortOrder: 0,
      },
      {
        id: 'sn-2',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'art',
        value: '松涛',
        label: '号',
        surname: null,
        isPrimary: false,
        sortOrder: 1,
      },
      {
        id: 'sn-3',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'common',
        value: '陈安',
        label: '常用名',
        surname: null,
        isPrimary: false,
        sortOrder: 2,
      },
      {
        id: 'sn-3b',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'aka',
        value: '小远',
        label: '别名',
        surname: null,
        isPrimary: false,
        sortOrder: 3,
      },
      {
        id: 'sn-4',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'posthumous',
        value: '端敏',
        label: '谥号',
        surname: null,
        isPrimary: false,
        sortOrder: 3,
      },
    ],
    attributes: [
      {
        id: 'sa-1',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'education_level',
        label: null,
        valuePlain: '本科',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
      },
      {
        id: 'sa-2',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'occupation',
        label: null,
        valuePlain: '县中学高级教师',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 1,
      },
    ],
    events: [
      {
        id: 'se-1',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'birth',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 1938, month: 5, day: 12 },
        }),
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '遵义市',
          district: '桐梓县',
        },
        description: '毛台村祖宅',
        metadata: null,
        sortOrder: 0,
      },
      {
        id: 'se-2',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'residence',
        subType: null,
        structuredDate: null,
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '贵阳市',
        },
        description: '南明区',
        metadata: null,
        sortOrder: 1,
      },
      {
        id: 'se-3',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'death',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 2016, month: 10, day: 8 },
        }),
        structuredPlace: null,
        description: null,
        metadata: null,
        sortOrder: 2,
      },
      {
        id: 'se-4',
        projectId: 'sample-proj',
        personId: 'sample-male-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'burial',
        subType: null,
        structuredDate: null,
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '遵义市',
          district: '桐梓县',
        },
        description: '毛台青山祖茔',
        metadata: null,
        sortOrder: 3,
      },
    ],
  });

  const femaleSpouse = createSamplePerson({
    id: 'sample-female-spouse',
    surname: '李',
    displayName: '李秀兰',
    sex: 'female',
    isLiving: false,
    birthYear: 1940,
    deathYear: 2018,
    attributes: [
      {
        id: 'sa-f1',
        projectId: 'sample-proj',
        personId: 'sample-female-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'occupation',
        label: null,
        valuePlain: '卫生院医师',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
      },
    ],
    events: [
      {
        id: 'se-f1',
        projectId: 'sample-proj',
        personId: 'sample-female-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'birth',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 1940, month: 8, day: 20 },
        }),
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '遵义市',
        },
        description: '老城李家巷',
        metadata: null,
        sortOrder: 0,
      },
      {
        id: 'se-f2',
        projectId: 'sample-proj',
        personId: 'sample-female-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'death',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 2018, month: 4, day: 3 },
        }),
        structuredPlace: null,
        description: null,
        metadata: null,
        sortOrder: 1,
      },
      {
        id: 'se-f3',
        projectId: 'sample-proj',
        personId: 'sample-female-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'burial',
        subType: null,
        structuredDate: null,
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '遵义市',
          district: '桐梓县',
        },
        description: '毛台青山祖茔（与夫合葬）',
        metadata: null,
        sortOrder: 2,
      },
    ],
  });

  const femaleMember = createSamplePerson({
    id: 'sample-female-member',
    displayName: '陈静雅',
    sex: 'female',
    isLiving: true,
    birthYear: 1966,
    names: [
      {
        id: 'sn-fm1',
        projectId: 'sample-proj',
        personId: 'sample-female-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'courtesy',
        value: '清澜',
        label: '字',
        surname: null,
        isPrimary: false,
        sortOrder: 0,
      },
    ],
    attributes: [
      {
        id: 'sa-fm1',
        projectId: 'sample-proj',
        personId: 'sample-female-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'education_level',
        label: null,
        valuePlain: '硕士',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
      },
      {
        id: 'sa-fm2',
        projectId: 'sample-proj',
        personId: 'sample-female-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'occupation',
        label: null,
        valuePlain: '建筑设计师',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 1,
      },
    ],
    events: [
      {
        id: 'se-fm1',
        projectId: 'sample-proj',
        personId: 'sample-female-member',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'birth',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 1966, month: 6, day: 18 },
        }),
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '贵州省',
          city: '遵义市',
        },
        description: null,
        metadata: null,
        sortOrder: 0,
      },
    ],
  });

  const maleSpouse = createSamplePerson({
    id: 'sample-male-spouse',
    surname: '周',
    displayName: '周明轩',
    sex: 'male',
    isLiving: true,
    birthYear: 1965,
    attributes: [
      {
        id: 'sa-ms1',
        projectId: 'sample-proj',
        personId: 'sample-male-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        kind: 'occupation',
        label: null,
        valuePlain: '机械工程师',
        visibility: 'public',
        origin: 'asserted',
        validPeriod: null,
        metadata: null,
        sortOrder: 0,
      },
    ],
    events: [
      {
        id: 'se-ms1',
        projectId: 'sample-proj',
        personId: 'sample-male-spouse',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        relationId: null,
        type: 'birth',
        subType: null,
        structuredDate: finalizeGenealogyDate({
          schemaVersion: 1,
          kind: 'date',
          calendar: 'gregorian',
          qualifier: 'exact',
          precision: 'day',
          parts: { year: 1965, month: 11, day: 2 },
        }),
        structuredPlace: {
          schemaVersion: 1,
          kind: 'structured',
          country: '中国',
          province: '四川省',
          city: '成都市',
        },
        description: null,
        metadata: null,
        sortOrder: 0,
      },
    ],
  });

  const son = createSamplePerson({
    id: 'sample-son',
    displayName: '陈志强',
    sex: 'male',
    isLiving: true,
    birthYear: 1964,
  });

  const son2 = createSamplePerson({
    id: 'sample-son-2',
    displayName: '陈志明',
    sex: 'male',
    isLiving: true,
    birthYear: 1968,
  });

  const brother = createSamplePerson({
    id: 'sample-brother',
    displayName: '陈文博',
    sex: 'male',
    isLiving: false,
    birthYear: 1941,
  });

  const persons: PersonDto[] = [
    father,
    maleMember,
    brother,
    femaleSpouse,
    son,
    son2,
    femaleMember,
    maleSpouse,
  ];

  const graphIndex = buildLineageGraphIndex({
    persons,
    startGeneration: 18,
    relations: [
      {
        id: 'sr-1',
        fromPersonId: father.id,
        toPersonId: maleMember.id,
        kind: 'biological_parent',
        isPrimary: true,
        sortOrder: 0,
        fromRoleLabel: '父',
        toRoleLabel: '长子',
      },
      {
        id: 'sr-1b',
        fromPersonId: father.id,
        toPersonId: brother.id,
        kind: 'biological_parent',
        isPrimary: true,
        sortOrder: 1,
        fromRoleLabel: '父',
        toRoleLabel: '次子',
      },
      {
        id: 'sr-2',
        fromPersonId: maleMember.id,
        toPersonId: femaleSpouse.id,
        kind: 'spouse',
        isPrimary: true,
        sortOrder: 0,
        fromRoleLabel: '夫',
        toRoleLabel: '配',
      },
      {
        id: 'sr-3',
        fromPersonId: maleMember.id,
        toPersonId: son.id,
        kind: 'biological_parent',
        isPrimary: true,
        sortOrder: 0,
        fromRoleLabel: '父',
        toRoleLabel: '长子',
      },
      {
        id: 'sr-3b',
        fromPersonId: maleMember.id,
        toPersonId: son2.id,
        kind: 'biological_parent',
        isPrimary: true,
        sortOrder: 1,
        fromRoleLabel: '父',
        toRoleLabel: '次子',
      },
      {
        id: 'sr-4',
        fromPersonId: maleMember.id,
        toPersonId: femaleMember.id,
        kind: 'biological_parent',
        isPrimary: true,
        sortOrder: 2,
        fromRoleLabel: '父',
        toRoleLabel: '长女',
      },
      {
        id: 'sr-5',
        fromPersonId: femaleMember.id,
        toPersonId: maleSpouse.id,
        kind: 'spouse',
        isPrimary: true,
        sortOrder: 0,
        fromRoleLabel: '妻',
        toRoleLabel: '夫',
      },
    ],
  });

  cachedSampleSet = {
    clanSurname: '陈',
    persons,
    graphIndex,
    rolePersonIds: {
      member: maleMember.id,
      spouse: femaleSpouse.id,
      maleMember: maleMember.id,
      femaleMember: femaleMember.id,
      maleSpouse: maleSpouse.id,
      femaleSpouse: femaleSpouse.id,
    },
  };
  return cachedSampleSet;
}

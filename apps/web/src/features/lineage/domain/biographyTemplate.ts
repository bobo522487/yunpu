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

export type BiographyProfileRole =
  | 'member'
  | 'spouse'
  | 'maleMember'
  | 'femaleMember'
  | 'maleSpouse'
  | 'femaleSpouse';
export {
  type BiographyPreviewSampleSet,
  getBiographyPreviewSampleSet,
} from './biographyPreviewSamples';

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
  const rawSuffix = (suffix ?? '').slice(0, 12);
  if (!rawSuffix) return cleanVal;
  // 纯空格后缀保留原样，供渲染器转为项间空格分隔
  if (/^[ \u3000]+$/.test(rawSuffix)) {
    return `${cleanVal}${rawSuffix}`;
  }
  const trailingSpaceMatch = rawSuffix.match(/[ \u3000]+$/);
  const trailingSpace = trailingSpaceMatch ? trailingSpaceMatch[0] : '';
  const coreSuffix = rawSuffix.trim();
  if (!coreSuffix) return cleanVal;
  if (cleanVal.endsWith(coreSuffix)) return `${cleanVal}${trailingSpace}`;
  // 若后缀仅由标点组成，直接拼接
  if (/^[，。；：、,.!?;:]+$/.test(coreSuffix)) {
    return `${cleanVal}${coreSuffix}${trailingSpace}`;
  }
  const bareSuffix = coreSuffix.replace(/^[：:、\s]+|[，。；：、,.!?;:\s]+$/g, '');
  if (bareSuffix && cleanVal.endsWith(bareSuffix)) {
    const trailingPunct = coreSuffix.slice(coreSuffix.indexOf(bareSuffix) + bareSuffix.length);
    return `${cleanVal}${trailingPunct}${trailingSpace}`;
  }
  return `${cleanVal}${coreSuffix}${trailingSpace}`;
}

export function applyBiographyAffixes(
  value: string,
  prefix?: string,
  suffix?: string,
): string {
  const withPrefix = applyBiographyPrefix(value, prefix);
  return applyBiographySuffix(withPrefix, suffix);
}

export type BiographyTemplatePreset = 'classical' | 'vernacular';

function buildPresetItemFormat(
  key: BookBiographyItemKey,
  preset: BiographyTemplatePreset,
): BookBiographyItemFormat | undefined {
  const base = getDefaultItemFormat(key);
  if (!base) return undefined;
  if (preset === 'vernacular') {
    if (key === 'birth_date' || key === 'death_date') {
      return { ...base, dateStyle: 'gregorian' };
    }
    if (key === 'age') {
      return { ...base, ageConvention: 'actual' };
    }
  }
  return { ...base };
}

function buildPresetProfile(
  allowedKeys: readonly BookBiographyItemKey[],
  preset: BiographyTemplatePreset,
  spouseDefaultPrefix: string,
): BookBiographyItemConfig[] {
  const isVernacular = preset === 'vernacular';
  const prefixes: Partial<Record<BookBiographyItemKey, string>> = {
    zi: '字',
    hao: '号',
    other_names: '又名',
    birth_date: '',
    birth_place: isVernacular ? '出生地：' : '生于',
    education: '',
    career: '',
    residence: '',
    death_date: '',
    age: '享年',
    posthumous: isVernacular ? '谥号：' : '谥',
    burial_place: isVernacular ? '安葬于' : '葬于',
    spouses: spouseDefaultPrefix,
    other_facts: '',
  };

  const suffixes: Partial<Record<BookBiographyItemKey, string>> = {
    birth_date: isVernacular ? '出生' : '生',
    death_date: isVernacular ? '去世' : '殁',
    age: '岁',
  };

  return allowedKeys.map((key) => {
    const presetFormat = buildPresetItemFormat(key, preset);
    return {
      key,
      enabled: key !== 'other_facts' && key !== 'posthumous',
      prefix: prefixes[key] ?? '',
      suffix: suffixes[key] ?? '',
      separator: 'auto' as BookBiographySeparator,
      bold: false,
      ...(presetFormat ? { format: presetFormat } : {}),
    };
  });
}

export function getPresetBiographyTemplate(
  preset: BiographyTemplatePreset,
): ResolvedBiographyTemplate {
  const isVernacular = preset === 'vernacular';
  const member = buildPresetProfile(
    ACTIVE_MEMBER_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : '配',
  );
  const femaleMember = buildPresetProfile(
    ACTIVE_MEMBER_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : '适',
  );
  const spouse = buildPresetProfile(
    ACTIVE_SPOUSE_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : '配',
  );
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

export function getDefaultBiographyTemplate(
  style?: BookLineageStyle,
): ResolvedBiographyTemplate {
  return getPresetBiographyTemplate(
    style === 'modern_double' ? 'vernacular' : 'classical',
  );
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

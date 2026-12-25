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

export const ACTIVE_MEMBER_ITEM_KEYS: readonly BookBiographyItemKey[] =
  BOOK_BIOGRAPHY_ITEM_KEYS.filter((k) => k !== 'other_facts');
export const ACTIVE_SPOUSE_ITEM_KEYS: readonly BookBiographyItemKey[] = [
  ...BOOK_BIOGRAPHY_SPOUSE_ITEM_KEYS,
];
const SPOUSE_ALLOWED_SET = new Set<string>(ACTIVE_SPOUSE_ITEM_KEYS);

export const BIOGRAPHY_ITEM_META: Readonly<
  Record<BookBiographyItemKey, BiographyItemMeta>
> = {
  rank: {
    key: 'rank',
    label: '排行',
    description: '排行与亲属承嗣称谓（如长子、出嗣某公、开基始祖）',
    prefixable: true,
    memberOnly: true,
    fixedFormatHint: '固定称谓',
  },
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
  generation_word: {
    key: 'generation_word',
    label: '字辈',
    description: '人物所属字辈（默认禁用）',
    prefixable: true,
    memberOnly: true,
  },
  title: {
    key: 'title',
    label: '头衔',
    description: '人物头衔（称谓类型为「头衔」）',
    prefixable: true,
    memberOnly: false,
  },
  common_name: {
    key: 'common_name',
    label: '常用名',
    description: '身份证名 / 常用名（默认前缀「又名」；仅别名有值且无前缀时自动沿用）',
    prefixable: true,
    memberOnly: false,
  },
  other_names: {
    key: 'other_names',
    label: '别名',
    description: '别名、曾用名及其他非庙号/尊号称谓（不含乳名）',
    prefixable: true,
    memberOnly: false,
  },
  birth_date: {
    key: 'birth_date',
    label: '出生日期',
    description: '按当前体例纪年格式展示',
    prefixable: true,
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
    label: '事件-教育',
    description: '求学、毕业、学位等教育事件',
    prefixable: true,
    memberOnly: false,
  },
  career: {
    key: 'career',
    label: '事件-职业',
    description: '任职、服役、退休等职业事件',
    prefixable: true,
    memberOnly: false,
  },
  residence: {
    key: 'residence',
    label: '事件-移居',
    description: '迁居、迁出、迁入等移居事件（不含敏感联系地址）',
    prefixable: true,
    memberOnly: false,
  },
  other_facts: {
    key: 'other_facts',
    label: '其他履历',
    description: '历史兼容条目（当前已从自定义列表移除）',
    prefixable: true,
    memberOnly: false,
  },
  death_date: {
    key: 'death_date',
    label: '去世日期',
    description: '已故人物卒日与卒地',
    prefixable: true,
    memberOnly: false,
    fixedFormatHint: '由日期格式控制',
  },
  age: {
    key: 'age',
    label: '享年',
    description: '已故人物寿数',
    prefixable: true,
    memberOnly: false,
    fixedFormatHint: '固定格式',
  },
  posthumous: {
    key: 'posthumous',
    label: '谥号',
    description: '人物谥号与庙号（默认禁用）',
    prefixable: true,
    memberOnly: false,
  },
  burial_place: {
    key: 'burial_place',
    label: '事件-安葬',
    description: '已故人物安葬日期与葬地',
    prefixable: true,
    memberOnly: false,
  },
  cremation: {
    key: 'cremation',
    label: '事件-火葬',
    description: '已故人物火葬日期与地点',
    prefixable: true,
    memberOnly: false,
  },
  reburial: {
    key: 'reburial',
    label: '事件-迁葬',
    description: '已故人物迁葬日期与地点',
    prefixable: true,
    memberOnly: false,
  },
  spouses: {
    key: 'spouses',
    label: '配偶信息',
    description: '按对应性别配偶自定义规则生成各配偶行传',
    prefixable: true,
    memberOnly: true,
    fixedFormatHint: '按配偶模板',
  },
  children: {
    key: 'children',
    label: '子女列表',
    description: '子嗣人数与名讳（绝不自动推断「无嗣」）',
    prefixable: true,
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
  return undefined;
}

/** ADR-0121：全部行传条目均支持前/后拼接词。保留导出名以兼容历史调用方。 */
export function isBiographyItemPrefixable(_key: BookBiographyItemKey): boolean {
  return true;
}

export const BIOGRAPHY_AFFIX_MAX_LENGTH = 20;

/** 将前后缀中的字面 `\n` 转为真实换行符。 */
export function unescapeBiographyAffix(raw?: string): string {
  return (raw ?? '').replace(/\\n/g, '\n');
}

export interface FormattedChildPageSuffix {
  text: string;
  boxedBadgeText?: string;
}

/**
 * 解析子女后缀中的 `$page` 变量（仅在含 `$page` 且存在有效页码时返回）：
 * - 形如 `[页$page]` 时同步输出去括号的 `boxedBadgeText` 供欧式竖排细框徽章绘制；
 * - 无有效 `pageRef` 时返回 `null`，绝不露出原始 `$page`。
 */
export function formatChildPageSuffix(
  suffixTemplate: string | undefined,
  pageRef: number | undefined,
): FormattedChildPageSuffix | null {
  const unescaped = unescapeBiographyAffix(suffixTemplate)
    .replace(/^\n+|\n+$/g, '')
    .trim();
  if (!unescaped || !unescaped.includes('$page')) return null;
  if (typeof pageRef !== 'number' || !Number.isFinite(pageRef) || pageRef <= 0) {
    return null;
  }
  const pageStr = String(Math.floor(pageRef));
  const text = unescaped.replace(/\$page/g, pageStr);
  const bracketMatch = /^\[([^[\]]+)\]$/.exec(unescaped);
  if (bracketMatch) {
    return {
      text,
      boxedBadgeText: bracketMatch[1].replace(/\$page/g, pageStr),
    };
  }
  return { text };
}

function sliceAffixPreservingEscape(raw: string, maxLen: number): string {
  const sliced = raw.slice(0, maxLen);
  if (/(?<!\\)(?:\\\\)*\\$/.test(sliced) && raw.length > maxLen) {
    return sliced.slice(0, -1);
  }
  return sliced;
}

export function applyBiographyPrefix(value: string, prefix?: string): string {
  const cleanVal = value.trim();
  if (!cleanVal) return '';
  const expanded = unescapeBiographyAffix(
    sliceAffixPreservingEscape(prefix ?? '', BIOGRAPHY_AFFIX_MAX_LENGTH),
  );
  if (!expanded) return cleanVal;
  const leadingNl = expanded.match(/^\n+/)?.[0] ?? '';
  const rest = expanded.slice(leadingNl.length);
  const cleanPrefix = rest.replace(/[ \t\r]+$/g, '').trimStart();
  if (!cleanPrefix) return `${leadingNl}${cleanVal}`;
  if (cleanVal.startsWith(cleanPrefix)) return `${leadingNl}${cleanVal}`;
  // 去掉前缀末尾标点做幂等对比（例如前缀「葬」与值「葬青山」、前缀「谥号：」与值「谥号：文正」）
  const barePrefix = cleanPrefix.replace(/[：:、\s]+$/, '');
  if (barePrefix && cleanVal.startsWith(barePrefix)) {
    return `${leadingNl}${cleanVal}`;
  }
  return `${leadingNl}${cleanPrefix}${cleanVal}`;
}

export function applyBiographySuffix(value: string, suffix?: string): string {
  const valueLeadingNl = value.match(/^\n+/)?.[0] ?? '';
  const cleanVal = value.slice(valueLeadingNl.length).trim();
  if (!cleanVal) return '';
  const rawSuffix = unescapeBiographyAffix(
    sliceAffixPreservingEscape(suffix ?? '', BIOGRAPHY_AFFIX_MAX_LENGTH),
  );
  if (!rawSuffix) return `${valueLeadingNl}${cleanVal}`;
  const trailingNl = rawSuffix.match(/\n+$/)?.[0] ?? '';
  const body = rawSuffix.slice(0, rawSuffix.length - trailingNl.length);
  if (!body) return `${valueLeadingNl}${cleanVal}${trailingNl}`;
  // 纯空格后缀保留原样，供渲染器转为项间空格分隔
  if (/^[ \u3000]+$/.test(body)) {
    return `${valueLeadingNl}${cleanVal}${body}${trailingNl}`;
  }
  const trailingSpaceMatch = body.match(/[ \u3000]+$/);
  const trailingSpace = trailingSpaceMatch ? trailingSpaceMatch[0] : '';
  const coreSuffix = body.trim();
  if (!coreSuffix) return `${valueLeadingNl}${cleanVal}${trailingNl}`;
  if (cleanVal.endsWith(coreSuffix)) {
    return `${valueLeadingNl}${cleanVal}${trailingSpace}${trailingNl}`;
  }
  // 若后缀仅由标点组成，直接拼接
  if (/^[，。；：、,.!?;:]+$/.test(coreSuffix)) {
    return `${valueLeadingNl}${cleanVal}${coreSuffix}${trailingSpace}${trailingNl}`;
  }
  const bareSuffix = coreSuffix.replace(/^[：:、\s]+|[，。；：、,.!?;:\s]+$/g, '');
  if (bareSuffix && cleanVal.endsWith(bareSuffix)) {
    const trailingPunct = coreSuffix.slice(coreSuffix.indexOf(bareSuffix) + bareSuffix.length);
    return `${valueLeadingNl}${cleanVal}${trailingPunct}${trailingSpace}${trailingNl}`;
  }
  return `${valueLeadingNl}${cleanVal}${coreSuffix}${trailingSpace}${trailingNl}`;
}

export function applyBiographyAffixes(
  value: string,
  prefix?: string,
  suffix?: string,
): string {
  const withPrefix = applyBiographyPrefix(value, prefix);
  return applyBiographySuffix(withPrefix, suffix);
}

export type BiographyTemplatePreset = 'euler' | 'classical' | 'vernacular';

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
  extraOverrides?: {
    prefixes?: Partial<Record<BookBiographyItemKey, string>>;
    suffixes?: Partial<Record<BookBiographyItemKey, string>>;
  },
): BookBiographyItemConfig[] {
  const isVernacular = preset === 'vernacular';
  const prefixes: Partial<Record<BookBiographyItemKey, string>> = {
    rank: '',
    zi: '字',
    hao: '号',
    generation_word: '',
    title: '',
    common_name: '又名',
    other_names: '',
    birth_date: '',
    birth_place: isVernacular ? '出生地：' : '生于',
    education: '',
    career: '',
    residence: '',
    death_date: '',
    age: '享年',
    posthumous: isVernacular ? '谥号：' : '谥',
    burial_place: isVernacular ? '安葬于' : '葬于',
    cremation: '火葬于',
    reburial: '迁葬于',
    spouses: spouseDefaultPrefix,
    children: '',
    other_facts: '',
    ...(extraOverrides?.prefixes ?? {}),
  };

  const suffixes: Partial<Record<BookBiographyItemKey, string>> = {
    generation_word: '字辈',
    birth_date: isVernacular ? '出生' : '生',
    death_date: isVernacular ? '去世' : '殁',
    age: '岁',
    ...(extraOverrides?.suffixes ?? {}),
  };

  return allowedKeys.map((key) => {
    const presetFormat = buildPresetItemFormat(key, preset);
    return {
      key,
      enabled:
        key !== 'other_facts' &&
        key !== 'posthumous' &&
        key !== 'generation_word',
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
  const isEuler = preset === 'euler';
  const maleMember = buildPresetProfile(
    ACTIVE_MEMBER_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : isEuler ? '\\n配' : '配',
    isEuler
      ? {
          prefixes: { children: '\\n' },
          suffixes: { children: '[页$page]' },
        }
      : undefined,
  );
  const femaleMember = buildPresetProfile(
    ACTIVE_MEMBER_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : isEuler ? '\\n适' : '适',
    isEuler
      ? {
          prefixes: { children: '\\n' },
          suffixes: { children: '[页$page]' },
        }
      : undefined,
  );
  const spouseOverrides = isEuler
    ? { prefixes: { birth_date: '\\n' } }
    : undefined;
  const maleSpouse = buildPresetProfile(
    ACTIVE_SPOUSE_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : '配',
    spouseOverrides,
  );
  const femaleSpouse = buildPresetProfile(
    ACTIVE_SPOUSE_ITEM_KEYS,
    preset,
    isVernacular ? '配偶：' : '配',
    spouseOverrides,
  );
  return {
    splitByGender: true,
    overrideManualBiography: false,
    customized: false,
    member: maleMember.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    })),
    spouse: maleSpouse.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    })),
    maleMember,
    femaleMember,
    maleSpouse,
    femaleSpouse,
  };
}

export function getDefaultBiographyTemplate(
  style?: BookLineageStyle,
): ResolvedBiographyTemplate {
  return getPresetBiographyTemplate(
    style === 'modern_double'
      ? 'vernacular'
      : style === 'euler'
        ? 'euler'
        : 'classical',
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
  const rawHasCommonName = raw.some((item) => item.key === 'common_name');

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
    const rawPrefix = hasCustomPrefix ? (item.prefix ?? '') : (fb?.prefix ?? '');
    // 旧模板未拆分 common_name 时「又名」挂载在 other_names；升级后由 common_name 承载，避免重复输出
    const resolvedPrefix =
      item.key === 'other_names' &&
      !rawHasCommonName &&
      rawPrefix.trim() === '又名'
        ? ''
        : rawPrefix;
    result.push({
      key: item.key,
      enabled: Boolean(item.enabled),
      prefix: resolvedPrefix.slice(0, BIOGRAPHY_AFFIX_MAX_LENGTH),
      suffix: (hasCustomSuffix ? item.suffix ?? '' : fb?.suffix ?? '').slice(
        0,
        BIOGRAPHY_AFFIX_MAX_LENGTH,
      ),
      separator: item.separator ?? fb?.separator ?? 'auto',
      bold: Boolean(item.bold),
      ...(mergedFormat ? { format: mergedFormat } : {}),
    });
  }

  // 缺失的新增默认项按 fallback 相对顺序插回对应位置，避免追加到 children 末尾造成行传错位
  for (let fbIdx = 0; fbIdx < fallback.length; fbIdx += 1) {
    const def = fallback[fbIdx];
    if (!def || seen.has(def.key)) continue;
    let insertAt = -1;
    for (let p = fbIdx - 1; p >= 0; p -= 1) {
      const prevKey = fallback[p]?.key;
      const foundIdx = prevKey
        ? result.findIndex((r) => r.key === prevKey)
        : -1;
      if (foundIdx !== -1) {
        insertAt = foundIdx + 1;
        break;
      }
    }
    if (insertAt === -1) {
      for (let n = fbIdx + 1; n < fallback.length; n += 1) {
        const nextKey = fallback[n]?.key;
        const foundIdx = nextKey
          ? result.findIndex((r) => r.key === nextKey)
          : -1;
        if (foundIdx !== -1) {
          insertAt = foundIdx;
          break;
        }
      }
    }
    const cloned: BookBiographyItemConfig = {
      ...def,
      format: def.format ? { ...def.format } : undefined,
    };
    if (insertAt >= 0) {
      result.splice(insertAt, 0, cloned);
    } else {
      result.push(cloned);
    }
    seen.add(def.key);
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
    generation_word: 'aliases',
    title: 'aliases',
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
    cremation: 'burial_place',
    reburial: 'burial_place',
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
    let maleMember: BookBiographyItemConfig[] = defaults.maleMember.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    }));
    let femaleMember: BookBiographyItemConfig[] = defaults.femaleMember.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    }));
    let maleSpouse: BookBiographyItemConfig[] = defaults.maleSpouse.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    }));
    let femaleSpouse: BookBiographyItemConfig[] = defaults.femaleSpouse.map((i) => ({
      ...i,
      format: i.format ? { ...i.format } : undefined,
    }));
    if (legacyFields) {
      maleMember = applyLegacyFieldFlags(maleMember, legacyFields);
      femaleMember = applyLegacyFieldFlags(femaleMember, legacyFields);
      maleSpouse = applyLegacyFieldFlags(maleSpouse, legacyFields);
      femaleSpouse = applyLegacyFieldFlags(femaleSpouse, legacyFields);
    }
    if (legacyFormat) {
      maleMember = applyLegacyFormatMigration(maleMember, legacyFormat);
      femaleMember = applyLegacyFormatMigration(femaleMember, legacyFormat);
      maleSpouse = applyLegacyFormatMigration(maleSpouse, legacyFormat);
      femaleSpouse = applyLegacyFormatMigration(femaleSpouse, legacyFormat);
    }
    return {
      ...defaults,
      member: maleMember.map((i) => ({
        ...i,
        format: i.format ? { ...i.format } : undefined,
      })),
      spouse: maleSpouse.map((i) => ({
        ...i,
        format: i.format ? { ...i.format } : undefined,
      })),
      maleMember,
      femaleMember,
      maleSpouse,
      femaleSpouse,
    };
  }

  const hasExplicitSplit = Boolean(template.splitByGender);
  const member = normalizeProfileItems(
    template.member,
    defaults.member,
    false,
  );
  const spouse = normalizeProfileItems(template.spouse, defaults.spouse, true);
  const maleMember = hasExplicitSplit
    ? normalizeProfileItems(template.maleMember, member, false)
    : member.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined }));
  const femaleMemberBase = hasExplicitSplit
    ? normalizeProfileItems(template.femaleMember, defaults.femaleMember, false)
    : member.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined }));
  const defaultFemaleSpousePrefix =
    defaults.femaleMember.find((i) => i.key === 'spouses')?.prefix ?? '';
  const femaleMember =
    !hasExplicitSplit &&
    !template.customized &&
    defaultFemaleSpousePrefix.endsWith('适')
      ? femaleMemberBase.map((item) => {
          if (item.key !== 'spouses') return item;
          if (item.prefix === '配') return { ...item, prefix: '适' };
          if (item.prefix === '\\n配') return { ...item, prefix: '\\n适' };
          return item;
        })
      : femaleMemberBase;
  const maleSpouse = hasExplicitSplit
    ? normalizeProfileItems(template.maleSpouse, spouse, true)
    : spouse.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined }));
  const femaleSpouse = hasExplicitSplit
    ? normalizeProfileItems(template.femaleSpouse, spouse, true)
    : spouse.map((i) => ({ ...i, format: i.format ? { ...i.format } : undefined }));

  return {
    splitByGender: hasExplicitSplit,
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

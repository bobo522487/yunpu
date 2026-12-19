import type {
  BookBiographyAgeConvention,
  BookBiographyDateStyle,
  BookBiographyItemConfig,
  BookBiographyItemFormat,
  BookBiographyItemKey,
  BookBiographyPlaceGranularity,
  BookBiographySeparator,
  BookPunctuationStyle,
} from '@yunpu/shared';
import {
  getDefaultItemFormat,
  type BiographyProfileRole,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';

export const TWO_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'member', label: '人物行传设置' },
  { role: 'spouse', label: '配偶行传设置' },
];

export const FOUR_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'maleMember', label: '男性族人' },
  { role: 'femaleMember', label: '女性族人' },
  { role: 'maleSpouse', label: '男性配偶' },
  { role: 'femaleSpouse', label: '女性配偶' },
];

export const SEPARATOR_OPTIONS: ReadonlyArray<{
  value: BookBiographySeparator;
  label: string;
}> = [
  { value: 'auto', label: '标点' },
  { value: 'space', label: '空格' },
  { value: 'newline', label: '换行' },
  { value: 'none', label: '无' },
];

export const DATE_STYLE_OPTIONS: ReadonlyArray<{
  value: BookBiographyDateStyle;
  label: string;
}> = [
  { value: 'three_era', label: '三段纪年' },
  { value: 'gregorian', label: '纯公历' },
  { value: 'lunar', label: '农历' },
];

export const MISSING_POLICY_OPTIONS: ReadonlyArray<{
  value: 'mark' | 'omit';
  label: string;
}> = [
  { value: 'mark', label: '写明失考' },
  { value: 'omit', label: '缺项省略' },
];

export const AGE_CONVENTION_OPTIONS: ReadonlyArray<{
  value: BookBiographyAgeConvention;
  label: string;
}> = [
  { value: 'virtual', label: '虚岁' },
  { value: 'actual', label: '周岁' },
];

export const PLACE_GRANULARITY_OPTIONS: ReadonlyArray<{
  value: BookBiographyPlaceGranularity;
  label: string;
}> = [
  { value: 'full', label: '区域+说明' },
  { value: 'detail_only', label: '仅说明' },
  { value: 'region_only', label: '仅区域' },
];

export const CHILDREN_PUNCTUATION_OPTIONS: ReadonlyArray<{
  value: BookPunctuationStyle;
  label: string;
}> = [
  { value: 'punctuation', label: '顿号+句号' },
  { value: 'space', label: '空格' },
  { value: 'punctuation_no_period', label: '顿号无句号' },
  { value: 'none', label: '无标点' },
];

export const QUICK_AFFIX_PRESETS: Record<'prefix' | 'suffix', readonly string[]> = {
  prefix: ['字', '号', '又名', '出生地', '生于', '殁于', '卒', '享年', '谥', '葬', '安葬于', '配', '适', '娶'],
  suffix: ['生', '殁', '卒', '岁', '，', '。', '；', '：'],
};

export function hasTypeFormat(key: BookBiographyItemKey): boolean {
  return (
    key === 'birth_date' ||
    key === 'death_date' ||
    key === 'age' ||
    key === 'birth_place' ||
    key === 'burial_place' ||
    key === 'children'
  );
}

export function resolveItemSeparator(item: BookBiographyItemConfig): BookBiographySeparator {
  if (item.separator) return item.separator;
  if (item.newline) return 'newline';
  if (item.space) return 'space';
  return 'auto';
}

export function getEffectiveFormat(item: BookBiographyItemConfig): BookBiographyItemFormat {
  return {
    ...(getDefaultItemFormat(item.key) ?? {}),
    ...(item.format ?? {}),
  };
}

export function getFormatSummaryBadge(item: BookBiographyItemConfig): string | null {
  if (!hasTypeFormat(item.key)) return null;
  const fmt = getEffectiveFormat(item);
  if (item.key === 'birth_date' || item.key === 'death_date') {
    const styleLabel =
      DATE_STYLE_OPTIONS.find((o) => o.value === (fmt.dateStyle ?? 'three_era'))
        ?.label ?? '三段纪年';
    const extras: string[] = [];
    if (fmt.includeTime === false) extras.push('无时辰');
    if (fmt.missingPolicy === 'omit') extras.push('缺项省');
    return extras.length > 0 ? `${styleLabel}·${extras.join('·')}` : styleLabel;
  }
  if (item.key === 'age') {
    return fmt.ageConvention === 'actual' ? '周岁' : '虚岁';
  }
  if (item.key === 'birth_place' || item.key === 'burial_place') {
    const fallback: BookBiographyPlaceGranularity =
      item.key === 'burial_place' ? 'detail_only' : 'full';
    return (
      PLACE_GRANULARITY_OPTIONS.find(
        (o) => o.value === (fmt.placeGranularity ?? fallback),
      )?.label ?? '区域+说明'
    );
  }
  if (item.key === 'children') {
    return (
      CHILDREN_PUNCTUATION_OPTIONS.find(
        (o) => o.value === (fmt.childrenPunctuation ?? 'punctuation'),
      )?.label ?? '顿号+句号'
    );
  }
  return null;
}

export function isFormatCustomized(item: BookBiographyItemConfig): boolean {
  const def = getDefaultItemFormat(item.key);
  if (!def || !item.format) return false;
  const eff = getEffectiveFormat(item);
  return (Object.keys(def) as Array<keyof BookBiographyItemFormat>).some(
    (k) => eff[k] !== def[k],
  );
}

export function cloneItem(item: BookBiographyItemConfig): BookBiographyItemConfig {
  return {
    ...item,
    format: item.format ? { ...item.format } : undefined,
  };
}

export function cloneTemplate(tpl: ResolvedBiographyTemplate): ResolvedBiographyTemplate {
  return {
    splitByGender: tpl.splitByGender,
    overrideManualBiography: tpl.overrideManualBiography,
    customized: tpl.customized,
    member: tpl.member.map(cloneItem),
    spouse: tpl.spouse.map(cloneItem),
    maleMember: tpl.maleMember.map(cloneItem),
    femaleMember: tpl.femaleMember.map(cloneItem),
    maleSpouse: tpl.maleSpouse.map(cloneItem),
    femaleSpouse: tpl.femaleSpouse.map(cloneItem),
  };
}

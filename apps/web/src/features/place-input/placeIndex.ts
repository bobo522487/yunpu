import type { PersonDto } from '../lineage/api';
import type { ClanPlaceStat, GenealogyPlace } from './place.types';
import {
  getAllPlaceCountries,
  isPlaceholderCityName,
  PLACE_PINYIN_INITIALS,
} from './placeRegions';

const TRADITIONAL_TO_SIMPLIFIED_MAP: Record<string, string> = {
  國: '国',
  貴: '贵',
  陽: '阳',
  陰: '阴',
  觀: '观',
  區: '区',
  縣: '县',
  廣: '广',
  東: '东',
  漢: '汉',
  蘇: '苏',
  陝: '陕',
  蘭: '兰',
  瀋: '沈',
  龍: '龙',
  慶: '庆',
  寧: '宁',
  灣: '湾',
  門: '门',
  臺: '台',
  華: '华',
  豐: '丰',
  興: '兴',
  順: '顺',
  義: '义',
  樂: '乐',
  長: '长',
  馬: '马',
  鳳: '凤',
  嶺: '岭',
  崗: '岗',
  鎮: '镇',
  鄉: '乡',
  萬: '万',
  雲: '云',
  溫: '温',
  寶: '宝',
  開: '开',
  關: '关',
  廬: '庐',
  贛: '赣',
  閩: '闽',
  粵: '粤',
  魯: '鲁',
  晉: '晋',
  瓊: '琼',
  蒙: '蒙',
  滬: '沪',
  遼: '辽',
  齊: '齐',
  爾: '尔',
  濱: '滨',
  烏: '乌',
  澳: '澳',
  鄭: '郑',
  許: '许',
  荊: '荆',
  黃: '黄',
  嶽: '岳',
  懷: '怀',
  無: '无',
  錫: '锡',
  鹽: '盐',
  揚: '扬',
  蕪: '芜',
  銅: '铜',
  廈: '厦',
  撫: '抚',
  饒: '饶',
  青: '青',
  煙: '烟',
  濰: '潍',
  濟: '济',
  臨: '临',
  莊: '庄',
  運: '运',
  呂: '吕',
  內: '内',
  頭: '头',
  連: '连',
  營: '营',
  盤: '盘',
  雞: '鸡',
  鶴: '鹤',
  雙: '双',
  鴨: '鸭',
  達: '达',
  綿: '绵',
  瀘: '泸',
  資: '资',
  涼: '凉',
  壩: '坝',
  舊: '旧',
  磯: '矶',
  紐: '纽',
  約: '约',
  倫: '伦',
  亞: '亚',
  羅: '罗',
  來: '来',
  檳: '槟',
  法: '法',
  德: '德',
  韓: '韩',
  賓: '宾',
  畢: '毕',
  節: '节',
  麗: '丽',
  薩: '萨',
  銀: '银',
  張: '张',
  紹: '绍',
  鄧: '邓',
  鞏: '巩',
  鄒: '邹',
  榮: '荣',
  壽: '寿',
  膠: '胶',
  棗: '枣',
  瀏: '浏',
  欽: '钦',
  靈: '灵',
  蒼: '苍',
  紅: '红',
  則: '则',
  歸: '归',
  彥: '彦',
  衛: '卫',
  吳: '吴',
  諸: '诸',
  萊: '莱',
};

export function toSimplifiedPlaceText(raw: string): string {
  let out = '';
  for (const ch of raw) {
    out += TRADITIONAL_TO_SIMPLIFIED_MAP[ch] ?? ch;
  }
  return out;
}

export function normalizePlaceSearchText(raw: string): string {
  return toSimplifiedPlaceText(raw)
    .toLowerCase()
    .replace(/[，,、/·\s\-()（）]/g, '')
    .trim();
}

export function stripAdminSuffix(name: string): string {
  return name
    .replace(
      /(特别行政区|维吾尔自治区|壮族自治区|回族自治区|自治区|自治州|布依族苗族自治州|苗族侗族自治州|藏族羌族自治州|彝族自治州|土家族苗族自治州|林区|地区|省|市|县|区|州|府|盟|旗)$/g,
      ''
    )
    .trim();
}

export interface FlattenedRegionEntry {
  countryCode: string;
  country: string;
  provinceCode?: string;
  province?: string;
  cityCode?: string;
  city?: string;
  districtCode?: string;
  district?: string;
  level: 1 | 2 | 3 | 4;
  fullLabel: string;
  hierarchyMeta: string;
  leafName: string;
  leafShort: string;
  normalizedFull: string;
  normalizedLeaf: string;
  normalizedLeafShort: string;
  normalizedSegments: string[];
  pinyinInitials?: string;
  abolished?: boolean;
}

let cachedRegionIndex: FlattenedRegionEntry[] | null = null;

export function getFlattenedRegionIndex(): FlattenedRegionEntry[] {
  if (cachedRegionIndex) return cachedRegionIndex;
  const countries = getAllPlaceCountries();
  const entries: FlattenedRegionEntry[] = [];

  for (const country of countries) {
    const isChina = country.code === 'CN';
    const countryPrefix = isChina ? '' : country.name;
    const countryShort = stripAdminSuffix(country.name) || country.name;

    if (!isChina) {
      entries.push({
        countryCode: country.code,
        country: country.name,
        level: 1,
        fullLabel: country.name,
        hierarchyMeta: '国家/地区',
        leafName: country.name,
        leafShort: countryShort,
        normalizedFull: normalizePlaceSearchText(country.name),
        normalizedLeaf: normalizePlaceSearchText(country.name),
        normalizedLeafShort: normalizePlaceSearchText(countryShort),
        normalizedSegments: [normalizePlaceSearchText(country.name)],
        pinyinInitials: PLACE_PINYIN_INITIALS[country.name],
      });
    }

    for (const prov of country.provinces) {
      const pFull = `${countryPrefix}${prov.name}`;
      const pShort = stripAdminSuffix(prov.name) || prov.name;
      entries.push({
        countryCode: country.code,
        country: country.name,
        provinceCode: prov.code,
        province: prov.name,
        level: 2,
        fullLabel: pFull,
        hierarchyMeta: isChina ? '省级' : country.name,
        leafName: prov.name,
        leafShort: pShort,
        normalizedFull: normalizePlaceSearchText(pFull),
        normalizedLeaf: normalizePlaceSearchText(prov.name),
        normalizedLeafShort: normalizePlaceSearchText(pShort),
        normalizedSegments: [
          ...(isChina ? [] : [normalizePlaceSearchText(country.name)]),
          normalizePlaceSearchText(prov.name),
          normalizePlaceSearchText(pShort),
        ],
        pinyinInitials: PLACE_PINYIN_INITIALS[prov.name],
      });

      for (const city of prov.cities) {
        const isHolder = Boolean(
          city.isInternalHolder || isPlaceholderCityName(city.name)
        );
        const storedCity = isHolder ? undefined : city.name;
        const storedCityCode = isHolder ? undefined : city.code;
        if (!isHolder) {
          const cityFull = `${countryPrefix}${prov.name}${city.name}`;
          const cityShort = stripAdminSuffix(city.name) || city.name;
          entries.push({
            countryCode: country.code,
            country: country.name,
            provinceCode: prov.code,
            province: prov.name,
            cityCode: storedCityCode,
            city: storedCity,
            level: 3,
            fullLabel: cityFull,
            hierarchyMeta: isChina
              ? prov.name
              : `${country.name} · ${prov.name}`,
            leafName: city.name,
            leafShort: cityShort,
            normalizedFull: normalizePlaceSearchText(cityFull),
            normalizedLeaf: normalizePlaceSearchText(city.name),
            normalizedLeafShort: normalizePlaceSearchText(cityShort),
            normalizedSegments: [
              ...(isChina ? [] : [normalizePlaceSearchText(country.name)]),
              normalizePlaceSearchText(prov.name),
              normalizePlaceSearchText(pShort),
              normalizePlaceSearchText(city.name),
              normalizePlaceSearchText(cityShort),
            ],
            pinyinInitials: PLACE_PINYIN_INITIALS[city.name],
          });
        }

        for (const dist of city.districts) {
          const distFull = storedCity
            ? `${countryPrefix}${prov.name}${storedCity}${dist.name}`
            : `${countryPrefix}${prov.name}${dist.name}`;
          const distShort = stripAdminSuffix(dist.name) || dist.name;
          entries.push({
            countryCode: country.code,
            country: country.name,
            provinceCode: prov.code,
            province: prov.name,
            cityCode: storedCityCode,
            city: storedCity,
            districtCode: dist.code,
            district: dist.name,
            level: 4,
            fullLabel: distFull,
            hierarchyMeta: storedCity
              ? isChina
                ? `${prov.name} · ${storedCity}`
                : `${country.name} · ${prov.name} · ${storedCity}`
              : isChina
                ? prov.name
                : `${country.name} · ${prov.name}`,
            leafName: dist.name,
            leafShort: distShort,
            normalizedFull: normalizePlaceSearchText(distFull),
            normalizedLeaf: normalizePlaceSearchText(dist.name),
            normalizedLeafShort: normalizePlaceSearchText(distShort),
            normalizedSegments: [
              ...(isChina ? [] : [normalizePlaceSearchText(country.name)]),
              normalizePlaceSearchText(prov.name),
              normalizePlaceSearchText(pShort),
              ...(storedCity
                ? [
                    normalizePlaceSearchText(storedCity),
                    normalizePlaceSearchText(
                      stripAdminSuffix(storedCity) || storedCity
                    ),
                  ]
                : []),
              normalizePlaceSearchText(dist.name),
              normalizePlaceSearchText(distShort),
            ],
            abolished: dist.abolished,
          });
        }
      }
    }
  }

  cachedRegionIndex = entries;
  return entries;
}

function getPlaceAdminSegments(
  place: GenealogyPlace | null | undefined
): string[] {
  if (!place || place.kind === 'phrase') return [];
  const cityClean = isPlaceholderCityName(place.city)
    ? ''
    : place.city?.trim() || '';
  const countryClean =
    place.country?.trim() &&
    place.countryCode !== 'CN' &&
    place.country.trim() !== '中国'
      ? place.country.trim()
      : '';
  return [
    countryClean,
    place.province?.trim() || '',
    cityClean,
    place.district?.trim() || '',
  ].filter(Boolean);
}

export function formatGenealogyPlace(
  place: GenealogyPlace | null | undefined
): string {
  if (!place) return '';
  const detail = place.detail?.trim() || '';
  const base =
    place.kind === 'phrase'
      ? place.originalText?.trim() || ''
      : getPlaceAdminSegments(place).join('') || place.originalText?.trim() || '';
  if (base && detail) {
    if (detail.includes(base)) return detail;
    if (base.includes(detail)) return base;
    return `${base}${detail}`;
  }
  return base || detail;
}

/**
 * Format structured administrative levels with an explicit delimiter (e.g. ' / ' or ' ').
 * Useful for breadcrumbs, project cards, and prose seeds.
 */
export function formatPlacePath(
  place: GenealogyPlace | null | undefined,
  separator: string = ' / '
): string {
  if (!place) return '';
  if (place.kind === 'phrase') {
    return place.originalText?.trim() || '';
  }
  const segments = getPlaceAdminSegments(place);
  return segments.length > 0
    ? segments.join(separator)
    : place.originalText?.trim() || '';
}

export function cloneGenealogyPlace(place: GenealogyPlace): GenealogyPlace {
  return { ...place };
}

export function createEmptyStructuredPlace(): GenealogyPlace {
  return {
    schemaVersion: 1,
    kind: 'structured',
    countryCode: 'CN',
    country: '中国',
    provinceCode: undefined,
    province: '',
    cityCode: undefined,
    city: '',
    districtCode: undefined,
    district: '',
    originalText: null,
  };
}

export function finalizeGenealogyPlace(
  draft: GenealogyPlace
): GenealogyPlace | null {
  if (draft.kind === 'phrase') {
    const text = draft.originalText?.trim() || '';
    if (!text) return null;
    return {
      schemaVersion: 1,
      kind: 'phrase',
      originalText: text,
    };
  }

  const country = draft.country?.trim() || (draft.province?.trim() ? '中国' : '');
  const countryCode =
    draft.countryCode?.trim() || (country === '中国' ? 'CN' : undefined);
  const province = draft.province?.trim() || '';
  const city = isPlaceholderCityName(draft.city) ? '' : draft.city?.trim() || '';
  const district = draft.district?.trim() || '';
  const originalText = draft.originalText?.trim() || null;

  const isOverseasCountry = Boolean(
    country && country !== '中国' && countryCode !== 'CN'
  );
  const hasMeaningfulRegion = Boolean(
    isOverseasCountry || province || city || district
  );

  if (!hasMeaningfulRegion) {
    if (!originalText) return null;
    return {
      schemaVersion: 1,
      kind: 'phrase',
      originalText,
    };
  }

  return {
    schemaVersion: 1,
    kind: 'structured',
    countryCode: countryCode || undefined,
    country: country || undefined,
    provinceCode: draft.provinceCode?.trim() || undefined,
    province: province || undefined,
    cityCode: city ? draft.cityCode?.trim() || undefined : undefined,
    city: city || undefined,
    districtCode: district ? draft.districtCode?.trim() || undefined : undefined,
    district: district || undefined,
    originalText,
  };
}

export function extractClanPlaceStats(
  persons: PersonDto[] = []
): ClanPlaceStat[] {
  const counts = new Map<
    string,
    { count: number; structuredPlace?: GenealogyPlace | null }
  >();

  const recordPlace = (
    plainPlace?: string | null,
    structured?: GenealogyPlace | null,
  ) => {
    const clean =
      plainPlace?.trim() ||
      (structured ? formatGenealogyPlace(structured).trim() : '');
    if (!clean) return;
    const prev = counts.get(clean);
    if (prev) {
      prev.count += 1;
      if (!prev.structuredPlace && structured) {
        prev.structuredPlace = structured;
      }
    } else {
      counts.set(clean, { count: 1, structuredPlace: structured ?? null });
    }
  };

  for (const p of persons) {
    p.events?.forEach((ev) => recordPlace(ev.place, ev.structuredPlace));
  }

  return Array.from(counts.entries())
    .map(([label, meta]) => ({
      label,
      count: meta.count,
      structuredPlace: meta.structuredPlace,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'zh-Hans-CN'));
}

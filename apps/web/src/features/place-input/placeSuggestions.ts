import type {
  ClanPlaceStat,
  GenealogyPlace,
  PlaceAdminLevel,
  PlaceSuggestionItem,
} from './place.types';
import {
  getAllPlaceCountries,
  getChinaProvinces,
  isPlaceholderCityName,
  MAX_PLACE_TEXT_LENGTH,
} from './placeRegions';
import {
  cloneGenealogyPlace,
  type FlattenedRegionEntry,
  getFlattenedRegionIndex,
  normalizePlaceSearchText,
} from './placeIndex';

function scoreRegionMatch(
  entry: FlattenedRegionEntry,
  tokens: string[],
  joinedNorm: string
): number {
  if (!joinedNorm) return 0;

  if (entry.normalizedFull === joinedNorm) {
    return 1000 + entry.level * 10;
  }
  if (entry.normalizedLeaf === joinedNorm) {
    return 900 + entry.level * 10;
  }
  if (entry.normalizedLeafShort === joinedNorm) {
    return 860 + entry.level * 10;
  }

  if (tokens.length > 1) {
    const allTokensMatch = tokens.every((t) => entry.normalizedFull.includes(t));
    if (!allTokensMatch) return 0;
    const lastToken = tokens[tokens.length - 1];
    if (
      entry.normalizedLeaf === lastToken ||
      entry.normalizedLeafShort === lastToken
    ) {
      return 780 + entry.level * 10;
    }
    return 620 + entry.level * 5;
  }

  if (
    entry.normalizedLeaf.startsWith(joinedNorm) ||
    entry.normalizedLeafShort.startsWith(joinedNorm)
  ) {
    return 720 + entry.level * 10;
  }

  if (entry.pinyinInitials && /^[a-z]{2,6}$/.test(joinedNorm)) {
    if (entry.pinyinInitials === joinedNorm) {
      return 760 + entry.level * 10;
    }
    if (entry.pinyinInitials.startsWith(joinedNorm)) {
      return 580 + entry.level * 5;
    }
  }

  if (entry.normalizedFull.includes(joinedNorm)) {
    return 480 + entry.level * 5 - Math.abs(entry.normalizedFull.length - joinedNorm.length);
  }

  let cursor = 0;
  for (const ch of joinedNorm) {
    const foundAt = entry.normalizedFull.indexOf(ch, cursor);
    if (foundAt < 0) return 0;
    cursor = foundAt + 1;
  }
  const matchedSegments = entry.normalizedSegments.filter(
    (seg) => seg.length >= 2 && joinedNorm.includes(seg)
  );
  if (matchedSegments.length >= 2) {
    return 680 + matchedSegments.length * 30 + entry.level * 5;
  }
  return 0;
}

function entryToGenealogyPlace(entry: FlattenedRegionEntry): GenealogyPlace {
  return {
    schemaVersion: 1,
    kind: 'structured',
    countryCode: entry.countryCode,
    country: entry.country,
    provinceCode: entry.provinceCode,
    province: entry.province,
    cityCode: entry.cityCode,
    city: entry.city,
    districtCode: entry.districtCode,
    district: entry.district,
    originalText: null,
  };
}

export function matchRegionFromText(raw: string): GenealogyPlace | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const normJoined = normalizePlaceSearchText(trimmed);
  if (!normJoined) return null;
  const cleanNorm = normJoined.startsWith('中国')
    ? normJoined.slice(2)
    : normJoined;
  if (!cleanNorm) return null;

  const entries = getFlattenedRegionIndex();
  const exact = entries.find((e) => e.normalizedFull === cleanNorm);
  if (exact) {
    return entryToGenealogyPlace(exact);
  }

  return null;
}

export interface GeneratePlaceSuggestionsOptions {
  clanPlaces?: ClanPlaceStat[];
  maxResults?: number;
}

export function generatePlaceSuggestions(
  raw: string,
  options: GeneratePlaceSuggestionsOptions = {}
): PlaceSuggestionItem[] {
  const { clanPlaces = [], maxResults = 7 } = options;
  const trimmed = raw.trim();
  if (!trimmed) return [];

  const rawTokens = trimmed
    .split(/[\s/,，、]+/)
    .map((t) => normalizePlaceSearchText(t))
    .filter(Boolean);
  const joinedNorm = normalizePlaceSearchText(trimmed);

  const suggestions: PlaceSuggestionItem[] = [];
  const seenLabels = new Set<string>();

  const pushItem = (item: Omit<PlaceSuggestionItem, 'id'>) => {
    if (seenLabels.has(item.primaryLabel)) return;
    seenLabels.add(item.primaryLabel);
    suggestions.push({
      id: `place-opt-${suggestions.length}`,
      ...item,
    });
  };

  // 1. Clan frequent places matching query
  if (clanPlaces.length > 0 && joinedNorm) {
    const matchedClan = clanPlaces
      .map((cp) => {
        const cpNorm = normalizePlaceSearchText(cp.label);
        const hit =
          rawTokens.length > 1
            ? rawTokens.every((t) => cpNorm.includes(t))
            : cpNorm.includes(joinedNorm);
        return { cp, cpNorm, hit };
      })
      .filter((x) => x.hit)
      .sort((a, b) => {
        const aExact = a.cpNorm === joinedNorm ? 1 : 0;
        const bExact = b.cpNorm === joinedNorm ? 1 : 0;
        if (aExact !== bExact) return bExact - aExact;
        return b.cp.count - a.cp.count;
      })
      .slice(0, 3);

    for (const { cp } of matchedClan) {
      const value: GenealogyPlace = cp.structuredPlace
        ? cloneGenealogyPlace(cp.structuredPlace)
        : matchRegionFromText(cp.label) ?? {
            schemaVersion: 1,
            kind: 'phrase',
            originalText: cp.label,
          };
      pushItem({
        kind: 'clan',
        primaryLabel: cp.label,
        metaLabel: cp.count > 1 ? `本族常用 · 已用${cp.count}次` : '本族已录地点',
        value,
      });
    }
  }

  // 2. Multi-level administrative region search
  const entries = getFlattenedRegionIndex();
  const regionJoinedNorm =
    joinedNorm.startsWith('中国') && joinedNorm.length > 2
      ? joinedNorm.slice(2)
      : joinedNorm;
  const regionTokens =
    rawTokens[0] === '中国'
      ? rawTokens.slice(1)
      : rawTokens.length > 0 &&
          rawTokens[0].startsWith('中国') &&
          rawTokens[0].length > 2
        ? [rawTokens[0].slice(2), ...rawTokens.slice(1)]
        : rawTokens;

  if (regionJoinedNorm) {
    const scoredRegions: Array<{ entry: FlattenedRegionEntry; score: number }> = [];
    for (const entry of entries) {
      if (entry.countryCode !== 'CN') continue;
      const score = scoreRegionMatch(entry, regionTokens, regionJoinedNorm);
      if (score > 0) {
        scoredRegions.push({ entry, score });
      }
    }
    scoredRegions.sort(
      (a, b) => b.score - a.score || a.entry.fullLabel.length - b.entry.fullLabel.length
    );

    for (const { entry } of scoredRegions) {
      if (suggestions.length >= maxResults) break;
      const adminLevel: PlaceAdminLevel =
        entry.level === 1
          ? 'country'
          : entry.level === 2
            ? 'province'
            : entry.level === 3
              ? 'city'
              : 'district';
      pushItem({
        kind: 'region',
        primaryLabel: entry.fullLabel,
        displayName: entry.leafName,
        parentPath: entry.level <= 2 && entry.countryCode === 'CN' ? '' : entry.hierarchyMeta,
        level: adminLevel,
        abolished: entry.abolished,
        metaLabel: entry.abolished
          ? `已撤销 · ${entry.hierarchyMeta}`
          : `标准区划 · ${entry.hierarchyMeta}`,
        value: entryToGenealogyPlace(entry),
      });
    }
  }

  // 3. Original phrase fallback (always available at bottom)
  if (trimmed.length <= MAX_PLACE_TEXT_LENGTH) {
    const phrasePlace: GenealogyPlace = {
      schemaVersion: 1,
      kind: 'phrase',
      originalText: trimmed,
    };
    pushItem({
      kind: 'phrase',
      primaryLabel: trimmed,
      metaLabel:
        suggestions.length === 0 ? '原始记载 · 仅原文保存' : '按原始文本保存 · 不作标准化',
      value: phrasePlace,
    });
  }

  return suggestions;
}

export function isLosslessPlaceCarry(
  rawQuery: string,
  candidate: PlaceSuggestionItem
): boolean {
  const rawNorm = normalizePlaceSearchText(rawQuery);
  const qNorm =
    rawNorm.startsWith('中国') && rawNorm.length > 2 ? rawNorm.slice(2) : rawNorm;
  if (!qNorm) return true;
  const candNorm = normalizePlaceSearchText(candidate.primaryLabel);
  if (candNorm.includes(qNorm)) return true;

  const rawTokens = rawQuery
    .split(/[\s/,，、]+/)
    .map((t) => normalizePlaceSearchText(t))
    .filter(Boolean);
  const tokens =
    rawTokens[0] === '中国'
      ? rawTokens.slice(1)
      : rawTokens.length > 0 &&
          rawTokens[0].startsWith('中国') &&
          rawTokens[0].length > 2
        ? [rawTokens[0].slice(2), ...rawTokens.slice(1)]
        : rawTokens;
  return tokens.length > 0 && tokens.every((t) => candNorm.includes(t));
}


const HOT_CITY_NAMES = ['北京市', '上海市', '杭州市', '深圳市', '成都市', '贵阳市'];

export function getDefaultPlaceSuggestions(
  clanPlaces: ClanPlaceStat[] = []
): PlaceSuggestionItem[] {
  const results: PlaceSuggestionItem[] = [];
  const seen = new Set<string>();

  for (const cp of clanPlaces.slice(0, 4)) {
    if (seen.has(cp.label)) continue;
    seen.add(cp.label);
    const value: GenealogyPlace = cp.structuredPlace
      ? cloneGenealogyPlace(cp.structuredPlace)
      : matchRegionFromText(cp.label) ?? {
          schemaVersion: 1,
          kind: 'phrase',
          originalText: cp.label,
        };
    results.push({
      id: `place-default-${results.length}`,
      kind: 'clan',
      primaryLabel: cp.label,
      displayName: cp.label,
      metaLabel: cp.count > 1 ? `本族常用 · ${cp.count}次` : '本族已录',
      value,
    });
  }

  const entries = getFlattenedRegionIndex();
  for (const name of HOT_CITY_NAMES) {
    const entry = entries.find(
      (e) => e.countryCode === 'CN' && e.leafName === name && (e.level === 2 || e.level === 3)
    );
    if (!entry || seen.has(entry.fullLabel)) continue;
    seen.add(entry.fullLabel);
    results.push({
      id: `place-default-${results.length}`,
      kind: 'region',
      primaryLabel: entry.fullLabel,
      displayName: entry.leafName,
      parentPath: entry.level === 3 ? entry.hierarchyMeta : '',
      level: entry.level === 2 ? 'province' : 'city',
      metaLabel: `标准区划 · ${entry.hierarchyMeta}`,
      value: entryToGenealogyPlace(entry),
    });
  }

  return results;
}

export function getPlaceRefineChildren(
  place: GenealogyPlace | null | undefined
): PlaceSuggestionItem[] {
  if (!place || place.kind !== 'structured') return [];
  if (place.district?.trim()) return [];

  const countries = getAllPlaceCountries();
  const country =
    countries.find(
      (c) =>
        (place.countryCode && c.code === place.countryCode) ||
        (place.country && c.name === place.country)
    ) ?? countries[0];
  if (!country) return [];

  const isChina = country.code === 'CN';
  const countryPrefix = isChina ? '' : country.name;

  // 1. 仅选到国家（海外）-> 返回州/省
  if (!place.province?.trim()) {
    if (isChina) return [];
    return country.provinces.map((prov, i) => ({
      id: `refine-p-${i}`,
      kind: 'region',
      primaryLabel: `${countryPrefix}${prov.name}`,
      displayName: prov.name,
      parentPath: country.name,
      level: 'province',
      metaLabel: country.name,
      value: {
        schemaVersion: 1,
        kind: 'structured',
        countryCode: country.code,
        country: country.name,
        provinceCode: prov.code,
        province: prov.name,
        originalText: null,
      },
    }));
  }

  const prov = country.provinces.find(
    (pr) =>
      (place.provinceCode && pr.code === place.provinceCode) ||
      pr.name === place.province
  );
  if (!prov) return [];

  // 2. 选到省但未选市 -> 若为直辖市/特区直接返回区县，否则返回地级市
  const cleanCity = isPlaceholderCityName(place.city) ? '' : place.city?.trim() || '';
  if (!cleanCity) {
    const nonHolderCities = prov.cities.filter(
      (c) => !c.isInternalHolder && !isPlaceholderCityName(c.name)
    );
    if (nonHolderCities.length > 0) {
      return nonHolderCities.map((city, i) => ({
        id: `refine-c-${i}`,
        kind: 'region',
        primaryLabel: `${countryPrefix}${prov.name}${city.name}`,
        displayName: city.name,
        parentPath: isChina ? prov.name : `${country.name} · ${prov.name}`,
        level: 'city',
        metaLabel: prov.name,
        value: {
          schemaVersion: 1,
          kind: 'structured',
          countryCode: country.code,
          country: country.name,
          provinceCode: prov.code,
          province: prov.name,
          cityCode: city.code,
          city: city.name,
          originalText: null,
        },
      }));
    }
    // 直辖市 / 港澳特区直接展开区县
    const holderDistricts = prov.cities.flatMap((c) => c.districts);
    return holderDistricts.map((dist, i) => ({
      id: `refine-d-${i}`,
      kind: 'region',
      primaryLabel: `${countryPrefix}${prov.name}${dist.name}`,
      displayName: dist.name,
      parentPath: prov.name,
      level: 'district',
      abolished: dist.abolished,
      metaLabel: dist.abolished ? `已撤销 · ${prov.name}` : prov.name,
      value: {
        schemaVersion: 1,
        kind: 'structured',
        countryCode: country.code,
        country: country.name,
        provinceCode: prov.code,
        province: prov.name,
        districtCode: dist.code,
        district: dist.name,
        originalText: null,
      },
    }));
  }

  // 3. 选到省 + 市 -> 返回区县
  const city = prov.cities.find(
    (c) => (place.cityCode && c.code === place.cityCode) || c.name === cleanCity
  );
  if (!city || city.districts.length === 0) return [];

  return city.districts.map((dist, i) => ({
    id: `refine-d-${i}`,
    kind: 'region',
    primaryLabel: `${countryPrefix}${prov.name}${city.name}${dist.name}`,
    displayName: dist.name,
    parentPath: isChina
      ? `${prov.name} · ${city.name}`
      : `${country.name} · ${prov.name} · ${city.name}`,
    level: 'district',
    abolished: dist.abolished,
    metaLabel: dist.abolished ? `已撤销 · ${city.name}` : city.name,
    value: {
      schemaVersion: 1,
      kind: 'structured',
      countryCode: country.code,
      country: country.name,
      provinceCode: prov.code,
      province: prov.name,
      cityCode: city.code,
      city: city.name,
      districtCode: dist.code,
      district: dist.name,
      originalText: null,
    },
  }));
}


/** 国内 34 个省级行政区浏览候选项（不含海外）。 */
export function getChinaProvinceBrowseOptions(): PlaceSuggestionItem[] {
  return getChinaProvinces().map((prov, idx) => ({
    id: `browse-p-${idx}`,
    kind: 'region',
    primaryLabel: prov.name,
    displayName: prov.name,
    parentPath: '',
    level: 'province',
    metaLabel: '省',
    value: {
      schemaVersion: 1,
      kind: 'structured',
      countryCode: 'CN',
      country: '中国',
      provinceCode: prov.code,
      province: prov.name,
      originalText: null,
    },
  }));
}

/** 指定国内省份下的地级市候选项；直辖市/港澳特区无地级市时返回空数组。 */
export function getChinaCityBrowseOptions(
  provinceNameOrCode?: string | null
): PlaceSuggestionItem[] {
  if (!provinceNameOrCode) return [];
  const prov = getChinaProvinces().find(
    (pr) => pr.code === provinceNameOrCode || pr.name === provinceNameOrCode
  );
  if (!prov) return [];
  const nonHolderCities = prov.cities.filter(
    (c) => !c.isInternalHolder && !isPlaceholderCityName(c.name)
  );
  return nonHolderCities.map((city, idx) => ({
    id: `browse-c-${idx}`,
    kind: 'region',
    primaryLabel: `${prov.name}${city.name}`,
    displayName: city.name,
    parentPath: prov.name,
    level: 'city',
    metaLabel: prov.name,
    value: {
      schemaVersion: 1,
      kind: 'structured',
      countryCode: 'CN',
      country: '中国',
      provinceCode: prov.code,
      province: prov.name,
      cityCode: city.code,
      city: city.name,
      originalText: null,
    },
  }));
}

/** 指定国内省/市下的区县候选项（直辖市/港澳特区可省略 city 参数，含已撤销历史区县）。 */
export function getChinaDistrictBrowseOptions(
  provinceNameOrCode?: string | null,
  cityNameOrCode?: string | null
): PlaceSuggestionItem[] {
  if (!provinceNameOrCode) return [];
  const prov = getChinaProvinces().find(
    (pr) => pr.code === provinceNameOrCode || pr.name === provinceNameOrCode
  );
  if (!prov) return [];

  if (!cityNameOrCode) {
    const holderDistricts = prov.cities
      .filter((c) => c.isInternalHolder || isPlaceholderCityName(c.name))
      .flatMap((c) => c.districts);
    return holderDistricts.map((dist, idx) => ({
      id: `browse-d-${idx}`,
      kind: 'region',
      primaryLabel: `${prov.name}${dist.name}`,
      displayName: dist.name,
      parentPath: prov.name,
      level: 'district',
      abolished: dist.abolished,
      metaLabel: dist.abolished ? `已撤销 · ${prov.name}` : prov.name,
      value: {
        schemaVersion: 1,
        kind: 'structured',
        countryCode: 'CN',
        country: '中国',
        provinceCode: prov.code,
        province: prov.name,
        districtCode: dist.code,
        district: dist.name,
        originalText: null,
      },
    }));
  }

  const city = prov.cities.find(
    (c) => c.code === cityNameOrCode || c.name === cityNameOrCode
  );
  if (!city) return [];
  return city.districts.map((dist, idx) => ({
    id: `browse-d-${idx}`,
    kind: 'region',
    primaryLabel: `${prov.name}${city.name}${dist.name}`,
    displayName: dist.name,
    parentPath: `${prov.name} · ${city.name}`,
    level: 'district',
    abolished: dist.abolished,
    metaLabel: dist.abolished ? `已撤销 · ${city.name}` : city.name,
    value: {
      schemaVersion: 1,
      kind: 'structured',
      countryCode: 'CN',
      country: '中国',
      provinceCode: prov.code,
      province: prov.name,
      cityCode: city.code,
      city: city.name,
      districtCode: dist.code,
      district: dist.name,
      originalText: null,
    },
  }));
}

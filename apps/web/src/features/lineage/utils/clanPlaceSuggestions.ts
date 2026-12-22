import type { PersonDto } from '../api';
import { resolveEventPlaceText } from './personDisplay';

export interface ClanPlaceSuggestion {
  label: string;
  count: number;
}

/**
 * 聚合当前家族全部人物事件中已录入的高频地点（优先读取 `place`，回退 `structuredPlace`），
 * 按「使用次数降序 → 拼音字典序」排序，支持前缀优先过滤。
 */
export function collectClanPlaceCounts(
  persons: readonly Pick<PersonDto, 'events'>[],
): ClanPlaceSuggestion[] {
  const counts = new Map<string, number>();

  for (const person of persons) {
    if (!person.events?.length) continue;
    for (const ev of person.events) {
      const label = resolveEventPlaceText(ev);
      if (!label) continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort(
      (a, b) =>
        b.count - a.count || a.label.localeCompare(b.label, 'zh-Hans-CN'),
    );
}

/**
 * 聚合当前家族全部人物事件中已录入的高频出处文本（`source`），
 * 按「使用次数降序 → 拼音字典序」排序，便于修谱考证时一键复用同卷老谱或碑刻出处。
 */
export function collectClanSourceCounts(
  persons: readonly Pick<PersonDto, 'events'>[],
): ClanPlaceSuggestion[] {
  const counts = new Map<string, number>();

  for (const person of persons) {
    if (!person.events?.length) continue;
    for (const ev of person.events) {
      const label = ev.source?.trim();
      if (!label) continue;
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([label, count]) => ({ label, count }))
    .sort(
      (a, b) =>
        b.count - a.count || a.label.localeCompare(b.label, 'zh-Hans-CN'),
    );
}

export function filterClanPlaceSuggestions(
  allPlaces: readonly ClanPlaceSuggestion[],
  query: string,
  limit = 8,
): ClanPlaceSuggestion[] {
  if (allPlaces.length === 0 || limit <= 0) return [];
  const clean = query.trim().toLowerCase();
  if (!clean) {
    return allPlaces.slice(0, limit);
  }

  const prefixMatches: ClanPlaceSuggestion[] = [];
  const containsMatches: ClanPlaceSuggestion[] = [];

  for (const item of allPlaces) {
    const lower = item.label.toLowerCase();
    if (lower === clean) continue;
    if (lower.startsWith(clean)) {
      prefixMatches.push(item);
    } else if (lower.includes(clean)) {
      containsMatches.push(item);
    }
  }

  return [...prefixMatches, ...containsMatches].slice(0, limit);
}

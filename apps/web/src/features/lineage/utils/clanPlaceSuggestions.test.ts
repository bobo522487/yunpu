import assert from 'node:assert/strict';
import { describe, test } from 'vitest';
import type { PersonDto } from '../api';
import {
  collectClanPlaceCounts,
  collectClanSourceCounts,
  filterClanPlaceSuggestions,
} from './clanPlaceSuggestions';

function makePersonWithEvents(
  id: string,
  events: Array<{
    place?: string | null;
    structuredPlace?: { schemaVersion: 1; kind: 'phrase'; originalText: string } | null;
    source?: string | null;
  }>,
): Pick<PersonDto, 'events'> {
  return {
    events: events.map((ev, idx) => ({
      id: `${id}-ev-${idx}`,
      projectId: 'proj-1',
      personId: id,
      relationId: null,
      type: 'birth',
      subType: null,
      structuredDate: null,
      sortDate: null,
      place: ev.place ?? null,
      structuredPlace: ev.structuredPlace ?? null,
      cause: null,
      agency: null,
      source: ev.source ?? null,
      description: null,
      sortOrder: idx,
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    })),
  };
}

describe('clanPlaceSuggestions', () => {
  test('按使用频次降序聚合 place 与存量 structuredPlace', () => {
    const persons = [
      makePersonWithEvents('p1', [
        { place: '贵州桐梓毛台' },
        { place: '贵阳市' },
      ]),
      makePersonWithEvents('p2', [
        { place: '贵州桐梓毛台' },
        { structuredPlace: { schemaVersion: 1, kind: 'phrase', originalText: '贵州桐梓毛台' } },
      ]),
      makePersonWithEvents('p3', [
        { place: '  遵义市  ' },
        { place: '' },
      ]),
    ];

    const counts = collectClanPlaceCounts(persons);
    assert.deepEqual(counts, [
      { label: '贵州桐梓毛台', count: 3 },
      { label: '贵阳市', count: 1 },
      { label: '遵义市', count: 1 },
    ]);
  });

  test('空输入返回高频列表，有输入时前缀优先并排除完全一致项', () => {
    const allPlaces = [
      { label: '贵州桐梓毛台', count: 5 },
      { label: '贵州贵阳', count: 4 },
      { label: '桐梓县城', count: 2 },
      { label: '桐梓', count: 1 },
    ];

    assert.deepEqual(
      filterClanPlaceSuggestions(allPlaces, '', 2).map((x) => x.label),
      ['贵州桐梓毛台', '贵州贵阳'],
    );

    assert.deepEqual(
      filterClanPlaceSuggestions(allPlaces, '桐梓', 8).map((x) => x.label),
      ['桐梓县城', '贵州桐梓毛台'],
    );
  });

  test('按使用频次降序聚合事件出处 source', () => {
    const persons = [
      makePersonWithEvents('p1', [
        { source: '民国二十四年老谱卷三' },
        { source: '毛台老坟墓碑拓片' },
      ]),
      makePersonWithEvents('p2', [
        { source: '  民国二十四年老谱卷三  ' },
        { source: '' },
      ]),
    ];

    assert.deepEqual(collectClanSourceCounts(persons), [
      { label: '民国二十四年老谱卷三', count: 2 },
      { label: '毛台老坟墓碑拓片', count: 1 },
    ]);
  });
});

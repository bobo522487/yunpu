import type { LayoutFixture } from './types'

/** F1：顶层夫妻均无父辈时，由世系投影决定主脉锚点，UUID 字典序不得决定夫妻归属（#236）。 */
export const topWifeUuidFixture: LayoutFixture = {
  meta: {
    name: 'F1 顶层妻 UUID 小于夫',
    note: '无父辈夫妻按「有投影者为主脉」判定锚点，妻不得因 UUID 更小而成为主脉',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'a1-wang', displayName: '王氏', surname: '王', sex: 'female' },
    { id: 'z9-zhang', displayName: '张守义', surname: '张', sex: 'male' },
    {
      id: 'm5-son',
      displayName: '张德明',
      surname: '张',
      sex: 'male',
      birthYear: 1920,
      deathYear: 1990,
    },
  ],
  relations: [
    { fromPersonId: 'z9-zhang', toPersonId: 'a1-wang', kind: 'spouse', sortOrder: 50 },
    {
      fromPersonId: 'z9-zhang',
      toPersonId: 'm5-son',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
  ],
  projections: [
    { personId: 'z9-zhang', generation: 0 },
    { personId: 'm5-son', generation: 1 },
  ],
  expected: {
    vertical: {
      'z9-zhang': [1, 0, 0, 0, null, false, true],
      'a1-wang': [1, 0, 1, 1, 'z9-zhang', true, false],
      'm5-son': [2, 1, 2, 0, null, false, false],
    },
    horizontal: {
      'z9-zhang': [1, 0, 0, 0, null, false, true],
      'a1-wang': [1, 1, 0, 0, 'z9-zhang', true, false],
      'm5-son': [2, 2, 1, 0, null, false, false],
    },
    edges: [
      ['z9-zhang', 'a1-wang', 'marriage'],
      ['z9-zhang', 'm5-son', 'bloodline'],
    ],
  },
}
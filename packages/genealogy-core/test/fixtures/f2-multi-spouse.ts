import type { LayoutFixture } from './types'

/**
 * F2：一夫多配偶。
 * 子女子树顺序固定为「生母不详子女 → 各配偶所出子女（按配偶序）」，避免连线交叉。
 */
export const multiSpouseFixture: LayoutFixture = {
  meta: {
    name: 'F2 多配偶分房',
    note: '生母不详子女优先排布，其后按配偶顺序排布各房子女；连边从生母连出',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'p-hus', displayName: '张世昌', surname: '张', sex: 'male' },
    { id: 'p-wa', displayName: '王氏', surname: '王', sex: 'female' },
    { id: 'p-wb', displayName: '李氏', surname: '李', sex: 'female' },
    { id: 'p-ka', displayName: '张伯谦', surname: '张', sex: 'male' },
    { id: 'p-kb', displayName: '张仲谦', surname: '张', sex: 'male' },
    { id: 'p-ku', displayName: '张季谦', surname: '张', sex: 'male' },
  ],
  relations: [
    { fromPersonId: 'p-hus', toPersonId: 'p-wa', kind: 'spouse', sortOrder: 1 },
    { fromPersonId: 'p-hus', toPersonId: 'p-wb', kind: 'spouse', sortOrder: 2 },
    {
      fromPersonId: 'p-hus',
      toPersonId: 'p-ka',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
    { fromPersonId: 'p-wa', toPersonId: 'p-ka', kind: 'biological_parent', isPrimary: false },
    {
      fromPersonId: 'p-hus',
      toPersonId: 'p-kb',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 2,
    },
    { fromPersonId: 'p-wb', toPersonId: 'p-kb', kind: 'biological_parent', isPrimary: false },
    {
      fromPersonId: 'p-hus',
      toPersonId: 'p-ku',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 3,
    },
  ],
  projections: [
    { personId: 'p-hus', generation: 0 },
    { personId: 'p-ka', generation: 1 },
    { personId: 'p-kb', generation: 1 },
    { personId: 'p-ku', generation: 1 },
  ],
  expected: {
    vertical: {
      'p-hus': [1, 0, 0, 0, null, false, true],
      'p-wa': [1, 0, 1, 1, 'p-hus', true, false],
      'p-wb': [1, 0, 2, 2, 'p-hus', true, false],
      'p-ku': [2, 1, 3, 0, null, false, false],
      'p-ka': [2, 1, 4, 1, null, false, false],
      'p-kb': [2, 1, 5, 2, null, false, false],
    },
    horizontal: {
      'p-hus': [1, 0, 0, 0, null, false, true],
      'p-wa': [1, 1, 0, 0, 'p-hus', true, false],
      'p-ka': [2, 2, 1, 0, null, false, false],
      'p-wb': [1, 3, 0, 0, 'p-hus', true, false],
      'p-kb': [2, 4, 1, 0, null, false, false],
      'p-ku': [2, 5, 1, 0, null, false, false],
    },
    edges: [
      ['p-hus', 'p-wa', 'marriage'],
      ['p-hus', 'p-wb', 'marriage'],
      ['p-hus', 'p-ku', 'bloodline'],
      ['p-wa', 'p-ka', 'bloodline'],
      ['p-wb', 'p-kb', 'bloodline'],
    ],
  },
}
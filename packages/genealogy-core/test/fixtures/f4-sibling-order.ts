import type { LayoutFixture } from './types'

/** F4：同世次兄弟按亲子关系 sortOrder 排序，ID 字典序仅作兜底。 */
export const siblingOrderFixture: LayoutFixture = {
  meta: {
    name: 'F4 同世次兄弟排序',
    note: 'sortOrder 优先于 ID：z-son-first(sort=1) 必须排在 a-son-second(sort=2) 之前',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'd-fa', displayName: '张万山', surname: '张', sex: 'male' },
    { id: 'z-son-first', displayName: '张伯', surname: '张', sex: 'male' },
    { id: 'a-son-second', displayName: '张仲', surname: '张', sex: 'male' },
    { id: 'm-dau', displayName: '张秀', surname: '张', sex: 'female' },
  ],
  relations: [
    {
      fromPersonId: 'd-fa',
      toPersonId: 'z-son-first',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
    {
      fromPersonId: 'd-fa',
      toPersonId: 'a-son-second',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 2,
    },
    {
      fromPersonId: 'd-fa',
      toPersonId: 'm-dau',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 3,
    },
  ],
  projections: [
    { personId: 'd-fa', generation: 0 },
    { personId: 'z-son-first', generation: 1 },
    { personId: 'a-son-second', generation: 1 },
    { personId: 'm-dau', generation: 1 },
  ],
  expected: {
    vertical: {
      'd-fa': [1, 0, 0, 0, null, false, true],
      'z-son-first': [2, 1, 1, 0, null, false, false],
      'a-son-second': [2, 1, 2, 1, null, false, false],
      'm-dau': [2, 1, 3, 2, null, false, false],
    },
    horizontal: {
      'd-fa': [1, 0, 0, 0, null, false, true],
      'z-son-first': [2, 1, 1, 0, null, false, false],
      'a-son-second': [2, 2, 1, 0, null, false, false],
      'm-dau': [2, 3, 1, 0, null, false, false],
    },
    edges: [
      ['d-fa', 'z-son-first', 'bloodline'],
      ['d-fa', 'a-son-second', 'bloodline'],
      ['d-fa', 'm-dau', 'bloodline'],
    ],
  },
}
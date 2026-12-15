import type { LayoutFixture } from './types'

/** F3：入赘（外来男性无本支父辈）作为依附配偶，世次继承主脉伴侣。 */
export const marriedInFixture: LayoutFixture = {
  meta: {
    name: 'F3 入赘/入嫁本人',
    note: '无父辈且无投影的一方必须继承伴侣的真实世次，不得被判为第 1 世始祖',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'c-fa', displayName: '张老太爷', surname: '张', sex: 'male' },
    { id: 'c-dau', displayName: '张秀英', surname: '张', sex: 'female' },
    { id: 'c-hus', displayName: '李上门', surname: '李', sex: 'male' },
    { id: 'c-child', displayName: '张承嗣', surname: '张', sex: 'male' },
  ],
  relations: [
    {
      fromPersonId: 'c-fa',
      toPersonId: 'c-dau',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
    { fromPersonId: 'c-hus', toPersonId: 'c-dau', kind: 'spouse', sortOrder: 50 },
    {
      fromPersonId: 'c-dau',
      toPersonId: 'c-child',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
    { fromPersonId: 'c-hus', toPersonId: 'c-child', kind: 'biological_parent', isPrimary: false },
  ],
  projections: [
    { personId: 'c-fa', generation: 0 },
    { personId: 'c-dau', generation: 1 },
    { personId: 'c-child', generation: 2 },
  ],
  expected: {
    vertical: {
      'c-fa': [1, 0, 0, 0, null, false, true],
      'c-dau': [2, 1, 1, 0, null, false, false],
      'c-hus': [2, 1, 2, 1, 'c-dau', true, false],
      'c-child': [3, 2, 3, 0, null, false, false],
    },
    horizontal: {
      'c-fa': [1, 0, 0, 0, null, false, true],
      'c-dau': [2, 1, 1, 0, null, false, false],
      'c-hus': [2, 2, 1, 0, 'c-dau', true, false],
      'c-child': [3, 3, 2, 0, null, false, false],
    },
    edges: [
      ['c-fa', 'c-dau', 'bloodline'],
      ['c-dau', 'c-hus', 'marriage'],
      ['c-hus', 'c-child', 'bloodline'],
    ],
  },
}
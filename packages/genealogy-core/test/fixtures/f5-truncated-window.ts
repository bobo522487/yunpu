import type { LayoutFixture } from './types'

/**
 * F5：`limit` 窗口截断后的子图。
 * 锚点人物在图谱内没有父辈边，但 `parentCounts` 表明图谱外仍有父辈，因此不是真始祖。
 */
export const truncatedWindowFixture: LayoutFixture = {
  meta: {
    name: 'F5 limit 截断窗口',
    note: 'parentCounts>0 的窗口锚点不得标记为开基始祖；其配偶仍按外部父辈优先判定归属',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'e-anchor', displayName: '张承祖', surname: '张', sex: 'male' },
    { id: 'e-wife', displayName: '赵氏', surname: '赵', sex: 'female' },
    { id: 'e-son', displayName: '张继祖', surname: '张', sex: 'male' },
  ],
  relations: [
    { fromPersonId: 'e-anchor', toPersonId: 'e-wife', kind: 'spouse', sortOrder: 50 },
    {
      fromPersonId: 'e-anchor',
      toPersonId: 'e-son',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
  ],
  projections: [
    { personId: 'e-anchor', generation: 0 },
    { personId: 'e-son', generation: 1 },
  ],
  parentCounts: { 'e-anchor': 1 },
  expected: {
    vertical: {
      'e-anchor': [1, 0, 0, 0, null, false, false],
      'e-wife': [1, 0, 1, 1, 'e-anchor', true, false],
      'e-son': [2, 1, 2, 0, null, false, false],
    },
    horizontal: {
      'e-anchor': [1, 0, 0, 0, null, false, false],
      'e-wife': [1, 1, 0, 0, 'e-anchor', true, false],
      'e-son': [2, 2, 1, 0, null, false, false],
    },
    edges: [
      ['e-anchor', 'e-wife', 'marriage'],
      ['e-anchor', 'e-son', 'bloodline'],
    ],
  },
}
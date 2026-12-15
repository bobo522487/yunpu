import type { LayoutFixture } from './types'

/**
 * F6：`viewer` 可见性降级。
 * 查看者拿到的人物已被剔除高敏字段（无证件/手机/住址），且可能缺少姓氏与生卒年；
 * 布局与卡片文案必须仍能稳定输出（不因字段缺失而错位或空白）。
 */
export const viewerVisibilityFixture: LayoutFixture = {
  meta: {
    name: 'F6 viewer 可见性降级',
    note: '敏感字段剔除后布局不变，卡片名省略宗族姓氏、生卒年缺省留空',
  },
  clanSurname: '张',
  lineage: { startGeneration: 1 },
  persons: [
    { id: 'v-me', displayName: '张小明', sex: 'male' },
    { id: 'v-wife', displayName: '王丽', sex: 'female' },
    { id: 'v-child', displayName: '张小雨', sex: 'female', birthYear: 2010 },
  ],
  relations: [
    { fromPersonId: 'v-me', toPersonId: 'v-wife', kind: 'spouse', sortOrder: 50 },
    {
      fromPersonId: 'v-me',
      toPersonId: 'v-child',
      kind: 'biological_parent',
      isPrimary: true,
      sortOrder: 1,
    },
  ],
  projections: [
    { personId: 'v-me', generation: 0 },
    { personId: 'v-child', generation: 1 },
  ],
  display: {
    'v-me': '小明',
    'v-wife': '王丽',
    'v-child': '小雨',
  },
  expected: {
    vertical: {
      'v-me': [1, 0, 0, 0, null, false, true],
      'v-wife': [1, 0, 1, 1, 'v-me', true, false],
      'v-child': [2, 1, 2, 0, null, false, false],
    },
    horizontal: {
      'v-me': [1, 0, 0, 0, null, false, true],
      'v-wife': [1, 1, 0, 0, 'v-me', true, false],
      'v-child': [2, 2, 1, 0, null, false, false],
    },
    edges: [
      ['v-me', 'v-wife', 'marriage'],
      ['v-me', 'v-child', 'bloodline'],
    ],
  },
}
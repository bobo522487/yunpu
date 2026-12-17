import { describe, expect, it } from 'vitest'
import { railItems } from './project-mini-rail-items'

describe('项目内图标导航条入口（Seam B）', () => {
  it('首项为「家族」且目标是 /projects', () => {
    expect(railItems[0].label).toBe('家族')
    expect(railItems[0].to).toBe('/projects')
  })

  it('「谱系」位于「家族」之下且目标是 /projects/:projectId/lineage', () => {
    expect(railItems[1].key).toBe('lineage')
    expect(railItems[1].label).toBe('谱系')
    expect(railItems[1].to).toBe('/projects/:projectId/lineage')
    expect(railItems[2].key).toBe('articles')
  })

  it('「采丁」位于「谱书」之下、管理之上且目标是 /projects/:projectId/census', () => {
    const census = railItems.find((item) => item.key === 'census')
    expect(census?.label).toBe('采丁')
    expect(census?.to).toBe('/projects/:projectId/census')
    expect(railItems[railItems.length - 2].key).toBe('census')
  })

  it('末项视觉标签为「管理」、无障碍名称为「家族管理」且目标是 /projects/:projectId/settings', () => {
    const last = railItems[railItems.length - 1]
    expect(last.label).toBe('管理')
    expect(last.accessibleLabel).toBe('家族管理')
    expect(last.to).toBe('/projects/:projectId/settings')
  })

  it('入口顺序为家族、谱系、谱文、谱书、采丁、管理且均为两汉字（ADR-0085）', () => {
    expect(railItems.map((item) => item.label)).toEqual([
      '家族',
      '谱系',
      '谱文',
      '谱书',
      '采丁',
      '管理',
    ])
    for (const item of railItems) {
      expect(Array.from(item.label)).toHaveLength(2)
    }
  })
})

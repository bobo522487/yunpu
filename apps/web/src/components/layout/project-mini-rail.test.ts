import { describe, expect, it } from 'vitest'
import { railItems } from './project-mini-rail-items'

describe('项目内图标导航条入口（ADR-0194 / ADR-0221）', () => {
  it('首项为「世系」且目标是 /projects/:projectId/lineage（已移除首页图标）', () => {
    expect(railItems[0].key).toBe('lineage')
    expect(railItems[0].label).toBe('世系')
    expect(railItems[0].to).toBe('/projects/:projectId/lineage')
    expect(railItems.some((item) => item.key === 'home')).toBe(false)
  })

  it('第二项为「谱文」，第三项为「谱书」', () => {
    expect(railItems[1].key).toBe('articles')
    expect(railItems[1].label).toBe('谱文')
    expect(railItems[2].key).toBe('books')
    expect(railItems[2].label).toBe('谱书')
  })

  it('末项为「设置」且目标是 /projects/:projectId/settings', () => {
    const last = railItems[railItems.length - 1]
    expect(last.key).toBe('settings')
    expect(last.label).toBe('设置')
    expect(last.to).toBe('/projects/:projectId/settings')
  })

  it('入口顺序为世系、谱文、谱书、设置且均为两汉字（ADR-0221）', () => {
    expect(railItems.map((item) => item.label)).toEqual([
      '世系',
      '谱文',
      '谱书',
      '设置',
    ])
    for (const item of railItems) {
      expect(Array.from(item.label)).toHaveLength(2)
    }
  })
})

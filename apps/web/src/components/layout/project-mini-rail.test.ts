import { describe, expect, it } from 'vitest'
import { railItems } from './project-mini-rail-items'

describe('项目内图标导航条入口（Seam B / ADR-0174 / ADR-0180 / ADR-0194）', () => {
  it('首项为「首页」且目标是 /projects/:projectId（切换家族已收口为顶部弹窗）', () => {
    expect(railItems[0].key).toBe('home')
    expect(railItems[0].label).toBe('首页')
    expect(railItems[0].to).toBe('/projects/:projectId')
  })

  it('第二项为「世系」且目标是 /projects/:projectId/lineage', () => {
    expect(railItems[1].key).toBe('lineage')
    expect(railItems[1].label).toBe('世系')
    expect(railItems[1].to).toBe('/projects/:projectId/lineage')
    expect(railItems[2].key).toBe('articles')
  })

  it('末项为「设置」且目标是 /projects/:projectId/settings（ADR-0194）', () => {
    const last = railItems[railItems.length - 1]
    expect(last.key).toBe('settings')
    expect(last.label).toBe('设置')
    expect(last.to).toBe('/projects/:projectId/settings')
  })

  it('入口顺序为首页、世系、谱文、谱书、设置且均为两汉字（ADR-0180 / ADR-0194）', () => {
    expect(railItems.map((item) => item.label)).toEqual([
      '首页',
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

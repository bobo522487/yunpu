import { describe, expect, it } from 'vitest'
import { railItems } from './project-mini-rail-items'

describe('项目内图标导航条入口（Seam B / ADR-0174 / ADR-0180）', () => {
  it('首项为「首页」且目标是 /projects/:projectId（切换家族已收口为顶部弹窗）', () => {
    expect(railItems[0].key).toBe('home')
    expect(railItems[0].label).toBe('首页')
    expect(railItems[0].to).toBe('/projects/:projectId')
  })

  it('第二项为「谱系」且目标是 /projects/:projectId/lineage', () => {
    expect(railItems[1].key).toBe('lineage')
    expect(railItems[1].label).toBe('谱系')
    expect(railItems[1].to).toBe('/projects/:projectId/lineage')
    expect(railItems[2].key).toBe('articles')
  })

  it('末项为「谱书」且目标是 /projects/:projectId/books（采丁已并入家族管理-采丁管理）', () => {
    const last = railItems[railItems.length - 1]
    expect(last.key).toBe('books')
    expect(last.label).toBe('谱书')
    expect(last.to).toBe('/projects/:projectId/books')
  })

  it('入口顺序为首页、谱系、谱文、谱书且均为两汉字（ADR-0180）', () => {
    expect(railItems.map((item) => item.label)).toEqual([
      '首页',
      '谱系',
      '谱文',
      '谱书',
    ])
    for (const item of railItems) {
      expect(Array.from(item.label)).toHaveLength(2)
    }
  })
})

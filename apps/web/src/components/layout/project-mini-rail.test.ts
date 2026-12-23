import { describe, expect, it } from 'vitest'
import { railItems } from './project-mini-rail-items'

describe('项目内图标导航条入口（Seam B / ADR-0174）', () => {
  it('首项为「家族」且目标是 /projects', () => {
    expect(railItems[0].label).toBe('家族')
    expect(railItems[0].to).toBe('/projects')
  })

  it('第二项为「首页」且目标是 /projects/:projectId（单家族总览，ADR-0174）', () => {
    expect(railItems[1].key).toBe('home')
    expect(railItems[1].label).toBe('首页')
    expect(railItems[1].to).toBe('/projects/:projectId')
  })

  it('「谱系」位于「首页」之下且目标是 /projects/:projectId/lineage', () => {
    expect(railItems[2].key).toBe('lineage')
    expect(railItems[2].label).toBe('谱系')
    expect(railItems[2].to).toBe('/projects/:projectId/lineage')
    expect(railItems[3].key).toBe('articles')
  })

  it('末项为「采丁」且目标是 /projects/:projectId/census（管理已并入我的设置）', () => {
    const last = railItems[railItems.length - 1]
    expect(last.key).toBe('census')
    expect(last.label).toBe('采丁')
    expect(last.to).toBe('/projects/:projectId/census')
  })

  it('入口顺序为家族、首页、谱系、谱文、谱书、采丁且均为两汉字（ADR-0085 / ADR-0143 / ADR-0174）', () => {
    expect(railItems.map((item) => item.label)).toEqual([
      '家族',
      '首页',
      '谱系',
      '谱文',
      '谱书',
      '采丁',
    ])
    for (const item of railItems) {
      expect(Array.from(item.label)).toHaveLength(2)
    }
  })
})

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 人物详情四段式与世次文案守护（ADR-0085 / GLOSSARY「界面用词规范」）：
 * ① 身份卡 → ② 直系亲属 → ③ 行传 → ④ 基本资料与生卒纪事。
 * 用源码断言替代浏览器快照，防止段落名与废弃用词回退。
 */
describe('人物详情四段式（ADR-0085）', () => {
  const panelSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonDetailPanel.tsx'),
    'utf8'
  )
  const factsSrc = readFileSync(
    path.resolve(import.meta.dirname, 'PersonFactsSection.tsx'),
    'utf8'
  )
  const rulerSrc = readFileSync(
    path.resolve(import.meta.dirname, '../canvas/components/GenerationRuler.tsx'),
    'utf8'
  )

  it('段落顺序为 直系亲属 → 行传 → 基本资料与生卒纪事', () => {
    const family = panelSrc.indexOf('<span>直系亲属</span>')
    const biography = panelSrc.indexOf('<span>行传</span>')
    const profile = panelSrc.indexOf('<PersonFactsSection')

    expect(family).toBeGreaterThan(-1)
    expect(biography).toBeGreaterThan(family)
    expect(profile).toBeGreaterThan(biography)
    expect(factsSrc).toContain('<span>基本资料与生卒纪事</span>')
  })

  it('不再出现「传记」「关系」「事实」等旧段落名', () => {
    for (const legacy of [
      '<span>传记</span>',
      '<span>关系</span>',
      '暂无传记',
      '添加传记',
      '编辑传记',
    ]) {
      expect(panelSrc, legacy).not.toContain(legacy)
    }
    expect(factsSrc).not.toContain('<span>事实</span>')
  })

  it('基本资料与生卒纪事段包含性别 / 字辈 / 排行·称谓三项基本资料', () => {
    for (const label of ['性别', '字辈', '排行 / 称谓']) {
      expect(factsSrc, label).toContain(label)
    }
  })

  it('世次标尺文案统一为「第 X 世」而非「X世」', () => {
    expect(rulerSrc).toContain('第 {gen} 世')
    expect(rulerSrc).not.toContain('{gen}世')
  })
})
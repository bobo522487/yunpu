import { describe, expect, it } from 'vitest'
import {
  formatGenerationLabel,
  formatLifespan,
  formatYear,
  isOnOrAfterModernCutoff,
  resolveCardName,
  resolvePersonTone,
  resolveSealChar,
  toChineseNumber,
} from '../src'
import { viewerVisibilityFixture } from './fixtures'

describe('世次文案', () => {
  it('中文数字与规范世次', () => {
    expect(toChineseNumber(1)).toBe('一')
    expect(toChineseNumber(10)).toBe('十')
    expect(toChineseNumber(12)).toBe('十二')
    expect(toChineseNumber(20)).toBe('二十')
    expect(formatGenerationLabel(12)).toBe('第 12 世')
    expect(formatGenerationLabel(1)).toBe('第 1 世')
    expect(formatGenerationLabel(0)).toBe('')
  })
})

describe('公历生卒年文案', () => {
  it('四种组合与已故兜底', () => {
    expect(formatLifespan({ birthYear: 1950, deathYear: 2020 })).toBe('1950–2020')
    expect(formatLifespan({ birthYear: 1985 })).toBe('1985–')
    expect(formatLifespan({ deathYear: 2010 })).toBe('–2010')
    expect(formatLifespan({ isLiving: false })).toBe('歿')
    expect(formatLifespan({ isLiving: true })).toBe('')
  })

  it('公元前年份', () => {
    expect(formatYear(-221)).toBe('公元前221')
    expect(formatYear(null)).toBe('')
  })

  it('1949-10-01 分界', () => {
    expect(isOnOrAfterModernCutoff(1949, 10, 1)).toBe(true)
    expect(isOnOrAfterModernCutoff(1949, 9, 30)).toBe(false)
    expect(isOnOrAfterModernCutoff(1950)).toBe(true)
  })
})

describe('卡片名与印章（viewer 降级视图）', () => {
  const clanSurname = viewerVisibilityFixture.clanSurname ?? ''

  it('主脉人物省略宗族姓氏，依附配偶保留自身姓名', () => {
    const me = viewerVisibilityFixture.persons.find((person) => person.id === 'v-me')
    const wife = viewerVisibilityFixture.persons.find((person) => person.id === 'v-wife')
    expect(me && resolveCardName(me, false, clanSurname).displayName).toBe('小明')
    expect(wife && resolveCardName(wife, true, clanSurname).displayName).toBe('王丽')
  })

  it('金样本中的卡片名全部命中', () => {
    for (const [personId, expectedName] of Object.entries(
      viewerVisibilityFixture.display ?? {},
    )) {
      const person = viewerVisibilityFixture.persons.find((item) => item.id === personId)
      if (!person) throw new Error(`fixture 缺少人物 ${personId}`)
      const isAttachedSpouse = personId === 'v-wife'
      expect(resolveCardName(person, isAttachedSpouse, clanSurname).displayName).toBe(
        expectedName,
      )
    }
  })

  it('印章取末字，空名回退「族」', () => {
    expect(resolveSealChar('张小明')).toBe('明')
    expect(resolveSealChar('')).toBe('族')
  })

  it('性别色调不再因已故灰化', () => {
    expect(resolvePersonTone('male')).toBe('male')
    expect(resolvePersonTone('female')).toBe('female')
    expect(resolvePersonTone(null)).toBe('unknown')
  })
})
import { describe, expect, it } from 'vitest'
import {
  FIELD_CONTROL_CLASS,
  FIELD_CONTROL_FOCUS_CLASS,
  FIELD_CONTROL_INVALID_CLASS,
} from './field-styles'

function extractCssBlock(css: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(css)
  if (!match) {
    throw new Error(`CSS block not found for pattern: ${headerPattern}`)
  }
  const start = match.index + match[0].length
  let depth = 1
  let cursor = start
  while (cursor < css.length && depth > 0) {
    const ch = css[cursor]
    if (ch === '{') depth += 1
    else if (ch === '}') depth -= 1
    cursor += 1
  }
  return css.slice(start, cursor - 1)
}

describe('表单控件语义令牌与原语样式契约（ADR-0039）', () => {

  it('共享样式常量不叠加 ring-[3px] 或画布 --shadow-focus-halo', () => {
    expect(FIELD_CONTROL_FOCUS_CLASS).toContain('--shadow-field-focus')
    expect(FIELD_CONTROL_INVALID_CLASS).toContain('--shadow-field-focus-error')
    expect(FIELD_CONTROL_CLASS).not.toContain('ring-[3px]')
    expect(FIELD_CONTROL_CLASS).not.toContain('--shadow-focus-halo')
  })

})

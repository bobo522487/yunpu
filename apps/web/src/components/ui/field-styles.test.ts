import { readFileSync } from 'node:fs'
import path from 'node:path'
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
  it('theme.css 四套预设均定义 --shadow-field-focus / --shadow-field-focus-error 并保留 --shadow-focus-halo', () => {
    const themeCssPath = path.resolve(import.meta.dirname, '../../styles/theme.css')
    const themeCss = readFileSync(themeCssPath, 'utf8')

    const presetBlocks = [
      extractCssBlock(themeCss, /:root,\s*\[data-preset='default'\]\s*\{/),
      extractCssBlock(themeCss, /\.dark,\s*\.dark\[data-preset='default'\]\s*\{/),
      extractCssBlock(themeCss, /(?<!\.dark)\[data-preset='solar-dusk'\]\s*\{/),
      extractCssBlock(themeCss, /\.dark\[data-preset='solar-dusk'\]\s*\{/),
    ]

    for (const block of presetBlocks) {
      expect(block).toContain('--shadow-field-focus:')
      expect(block).toContain('--shadow-field-focus-error:')
      expect(block).toContain('--shadow-focus-halo:')
      expect(block).toMatch(/--shadow-field-focus:\s*0 0 0 2px\s+rgb\(/)
      expect(block).toMatch(/--shadow-field-focus-error:\s*0 0 0 2px\s+rgb\(/)
      expect(block).toMatch(/--shadow-focus-halo:\s*0 0 0 2px\s+rgb\(/)
    }
  })

  it('共享样式常量不叠加 ring-[3px] 或画布 --shadow-focus-halo', () => {
    expect(FIELD_CONTROL_FOCUS_CLASS).toContain('--shadow-field-focus')
    expect(FIELD_CONTROL_INVALID_CLASS).toContain('--shadow-field-focus-error')
    expect(FIELD_CONTROL_CLASS).not.toContain('ring-[3px]')
    expect(FIELD_CONTROL_CLASS).not.toContain('--shadow-focus-halo')
  })

  it('核心表单原语均统一收敛至 --shadow-field-focus，无遗留 3px 粗环或双层光晕', () => {
    const formControlFiles = [
      'input.tsx',
      'textarea.tsx',
      'native-select.tsx',
      'select.tsx',
      'checkbox.tsx',
      'radio-group.tsx',
      'switch.tsx',
      'input-otp.tsx',
      '../password-input.tsx',
      '../../features/date-input/components/DateInput.tsx',
      '../../features/place-input/components/PlaceInput.tsx',
      '../../features/lineage/canvas/nodes/PersonNode.tsx',
      '../../features/lineage/canvas/nodes/HorizontalPersonNode.tsx',
      '../../features/lineage/canvas/nodes/CollapseToggleButton.tsx',
    ]

    for (const relPath of formControlFiles) {
      const fullPath = path.resolve(import.meta.dirname, relPath)
      const content = readFileSync(fullPath, 'utf8')
      expect(content, `${relPath} 不应保留 ring-[3px]`).not.toContain('ring-[3px]')
      expect(content, `${relPath} 不应复用画布 --shadow-focus-halo`).not.toContain(
        '--shadow-focus-halo'
      )
      expect(
        content.includes('FIELD_CONTROL') || content.includes('--shadow-field-focus'),
        `${relPath} 应使用统一表单焦点令牌`
      ).toBe(true)
    }
  })
})

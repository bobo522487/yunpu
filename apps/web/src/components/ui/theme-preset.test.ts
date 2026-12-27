import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

interface OklchColor {
  l: number;
  c: number;
  h: number;
}

function extractCssBlock(css: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(css);
  if (!match) {
    throw new Error(`CSS block not found for pattern: ${headerPattern}`);
  }
  const start = match.index + match[0].length;
  let depth = 1;
  let cursor = start;
  while (cursor < css.length && depth > 0) {
    const ch = css[cursor];
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
    cursor += 1;
  }
  return css.slice(start, cursor - 1);
}

function readOklchToken(block: string, token: string): OklchColor {
  const match = new RegExp(
    `${token}:\\s*oklch\\(([\\d.]+)\\s+([\\d.]+)\\s+([\\d.]+)(?:\\s*/\\s*[\\d.]+%?)?\\)`
  ).exec(block);
  if (!match) {
    throw new Error(`Token ${token} not found as oklch() in CSS block`);
  }
  return {
    l: Number(match[1]),
    c: Number(match[2]),
    h: Number(match[3]),
  };
}

function oklchToSrgb({ l, c, h }: OklchColor): [number, number, number] {
  const hRad = (h * Math.PI) / 180;
  const a = c * Math.cos(hRad);
  const b = c * Math.sin(hRad);

  const l_ = l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = l - 0.0894841775 * a - 1.291485548 * b;

  const l3 = l_ ** 3;
  const m3 = m_ ** 3;
  const s3 = s_ ** 3;

  const r = 4.0767416621 * l3 - 3.3077115913 * m3 + 0.2309699292 * s3;
  const g = -1.2684380046 * l3 + 2.6097574011 * m3 - 0.3413193965 * s3;
  const bLin = -0.0041960863 * l3 - 0.7034186147 * m3 + 1.707614701 * s3;

  const toSrgb = (v: number): number => {
    const clamped = Math.max(0, Math.min(1, v));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };

  return [toSrgb(r), toSrgb(g), toSrgb(bLin)];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const linearize = (v: number): number =>
    v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

function contrastRatio(c1: OklchColor, c2: OklchColor): number {
  const l1 = relativeLuminance(oklchToSrgb(c1));
  const l2 = relativeLuminance(oklchToSrgb(c2));
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

const SHARED_COOL_NEUTRAL_TOKENS = [
  '--background',
  '--foreground',
  '--secondary',
  '--muted',
  '--muted-foreground',
  '--accent',
  '--surface-subtle',
  '--surface-hover',
  '--surface-active',
  '--surface-rail',
  '--sidebar',
  '--lineage-canvas-bg',
] as const;

function expectCoolSlateHueRange(
  block: string,
  tokens: readonly string[],
  mode: 'light' | 'dark'
): void {
  for (const token of tokens) {
    const color = readOklchToken(block, token);
    expect(color.h, `${mode} ${token} hue=${color.h}`).toBeGreaterThanOrEqual(
      215
    );
    expect(color.h, `${mode} ${token} hue=${color.h}`).toBeLessThanOrEqual(276);
  }
}

describe('青灰（default）主题令牌与对比度契约（ADR-0023 / ADR-0151）', () => {
  const themeCssPath = path.resolve(import.meta.dirname, '../../styles/theme.css');
  const themeCss = readFileSync(themeCssPath, 'utf8');
  const defaultLight = extractCssBlock(
    themeCss,
    /:root,\s*\[data-preset='default'\]\s*\{/
  );
  const defaultDark = extractCssBlock(
    themeCss,
    /\.dark,\s*\.dark\[data-preset='default'\]\s*\{/
  );

  it('浅色主色对齐 NocoDB 品牌蓝 #3366FF（260°–270°），与 --lineage-male 色相区分且通过 WCAG AA ≥ 4.5:1', () => {
    const primary = readOklchToken(defaultLight, '--primary');
    const primaryFg = readOklchToken(defaultLight, '--primary-foreground');
    const card = readOklchToken(defaultLight, '--card');
    const background = readOklchToken(defaultLight, '--background');
    const male = readOklchToken(defaultLight, '--lineage-male');
    const mutedFg = readOklchToken(defaultLight, '--muted-foreground');
    const accent = readOklchToken(defaultLight, '--accent');
    const accentFg = readOklchToken(defaultLight, '--accent-foreground');

    expect(primary.h).toBeGreaterThanOrEqual(260);
    expect(primary.h).toBeLessThanOrEqual(270);
    expect(male.h).toBe(220);
    // --primary（NocoDB 皇室蓝 ~265°）与 --lineage-male（青蓝 220°）色相拉开 40°+ 清晰区分
    expect(Math.abs(primary.h - male.h)).toBeGreaterThanOrEqual(40);

    // WCAG AA (NocoDB #3366FF 与纯白对比度 4.68:1 >= 4.5:1)
    expect(contrastRatio(primaryFg, primary)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(primary, card)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(accentFg, accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(mutedFg, background)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(mutedFg, card)).toBeGreaterThanOrEqual(4.5);
  });

  it('浅色 --background 与纯白 --card 拉开图底层次，且中性灰阶收口到冷青灰体系（215°–268°）', () => {
    const background = readOklchToken(defaultLight, '--background');
    const card = readOklchToken(defaultLight, '--card');

    expect(card.l).toBe(1);
    expect(background.l).toBeLessThan(card.l);
    expect(background.c).toBeGreaterThan(0);

    expectCoolSlateHueRange(
      defaultLight,
      [...SHARED_COOL_NEUTRAL_TOKENS, '--border'],
      'light'
    );
  });

  it('深色主色与低饱和暗灰表面收口到冷青灰体系（215°–268°），核心文字与主色对比度满足 WCAG AA', () => {
    const primary = readOklchToken(defaultDark, '--primary');
    const primaryFg = readOklchToken(defaultDark, '--primary-foreground');
    const background = readOklchToken(defaultDark, '--background');
    const card = readOklchToken(defaultDark, '--card');
    const foreground = readOklchToken(defaultDark, '--foreground');
    const mutedFg = readOklchToken(defaultDark, '--muted-foreground');
    const accent = readOklchToken(defaultDark, '--accent');
    const accentFg = readOklchToken(defaultDark, '--accent-foreground');
    const male = readOklchToken(defaultDark, '--lineage-male');

    expect(primary.h).toBeGreaterThanOrEqual(260);
    expect(primary.h).toBeLessThanOrEqual(272);
    expect(male.h).toBe(218);
    expect(primary.l).toBeGreaterThan(male.l);
    expect(card.l).toBeGreaterThan(background.l);

    expect(contrastRatio(primaryFg, primary)).toBeGreaterThanOrEqual(6.0);
    expect(contrastRatio(primary, card)).toBeGreaterThanOrEqual(5.5);
    expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(12);
    expect(contrastRatio(accentFg, accent)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(mutedFg, card)).toBeGreaterThanOrEqual(4.5);

    expectCoolSlateHueRange(
      defaultDark,
      [...SHARED_COOL_NEUTRAL_TOKENS, '--card', '--popover'],
      'dark'
    );
  });
});

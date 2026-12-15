import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulerPath = path.resolve(import.meta.dirname, 'GenerationRuler.tsx');
const canvasPath = path.resolve(import.meta.dirname, '../GenealogyCanvas.tsx');
const rulerSrc = readFileSync(rulerPath, 'utf8');
const canvasSrc = readFileSync(canvasPath, 'utf8');

describe('GenerationRuler 统一世次悬浮标尺回归守护', () => {
  it('画布不应为偶数列渲染覆盖全画布的灰色交替蒙版', () => {
    expect(rulerSrc).not.toContain('bg-foreground/[0.018]');
    expect(rulerSrc).not.toContain('GenerationColumnsBackdrop');
    expect(canvasSrc).not.toContain('GenerationColumnsBackdrop');
  });

  it('横向与竖向共用统一悬浮胶囊标尺，无通栏底条且采用 translate3d 定位', () => {
    expect(rulerSrc).toContain('direction: LineageViewDirection');
    expect(rulerSrc).toContain('translate3d(');
    expect(rulerSrc).toContain('pointer-events-none');
    expect(rulerSrc).toContain('print:hidden');
    expect(rulerSrc).not.toMatch(/\bborder-b\b/);
    expect(canvasSrc).toContain('<GenerationRuler');
    expect(canvasSrc).toContain('direction={viewDirection}');
  });

  it('严格遵循「第 X 世」规范且去除人数统计', () => {
    expect(rulerSrc).toContain('第 {gen} 世');
    expect(rulerSrc).not.toContain('generationCounts');
    expect(rulerSrc).not.toContain('memberCount');
    expect(canvasSrc).not.toContain('generationCounts');
  });
});

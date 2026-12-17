import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const rulerPath = path.resolve(import.meta.dirname, 'GenerationRuler.tsx');
const canvasPath = path.resolve(import.meta.dirname, '../GenealogyCanvas.tsx');
const rulerSrc = readFileSync(rulerPath, 'utf8');
const canvasSrc = readFileSync(canvasPath, 'utf8');

describe('GenerationRuler 统一连贯世次标尺回归守护', () => {
  it('画布不应为偶数列渲染覆盖全画布的灰色交替蒙版', () => {
    expect(rulerSrc).not.toContain('bg-foreground/[0.018]');
    expect(rulerSrc).not.toContain('GenerationColumnsBackdrop');
    expect(canvasSrc).not.toContain('GenerationColumnsBackdrop');
  });

  it('横向顶部与竖向左侧共用连贯通栏标尺，竖向采用竖排直立数字并支持 translate3d 定位', () => {
    expect(rulerSrc).toContain('direction: LineageViewDirection');
    expect(rulerSrc).toContain('translate3d(');
    expect(rulerSrc).toContain('pointer-events-none');
    expect(rulerSrc).toContain('print:hidden');
    expect(rulerSrc).toContain('bg-transparent');
    expect(rulerSrc).not.toContain('bg-card');
    expect(rulerSrc).not.toContain('backdrop-blur');
    expect(rulerSrc).toContain('[writing-mode:vertical-rl]');
    expect(rulerSrc).toContain('[text-combine-upright:all]');
    expect(canvasSrc).toContain('<GenerationRuler');
    expect(canvasSrc).toContain('direction={viewDirection}');
  });

  it('严格遵循「X世」紧凑规范且去除人数统计', () => {
    expect(rulerSrc).toContain('{gen}世');
    expect(rulerSrc).not.toContain('第 {gen} 世');
    expect(rulerSrc).not.toContain('<span>第</span>');
    expect(rulerSrc).not.toContain('generationCounts');
    expect(rulerSrc).not.toContain('memberCount');
    expect(canvasSrc).not.toContain('generationCounts');
  });
});

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('GenerationRuler & 横向画布无全屏灰色蒙版回归守护', () => {
  it('横向画布不应为偶数列（2世、4世）渲染覆盖全画布的灰色交替蒙版', () => {
    const rulerPath = path.resolve(import.meta.dirname, 'GenerationRuler.tsx');
    const canvasPath = path.resolve(
      import.meta.dirname,
      '../GenealogyCanvas.tsx'
    );
    const rulerSrc = readFileSync(rulerPath, 'utf8');
    const canvasSrc = readFileSync(canvasPath, 'utf8');

    expect(rulerSrc).not.toContain('bg-foreground/[0.018]');
    expect(rulerSrc).not.toContain('GenerationColumnsBackdrop');
    expect(canvasSrc).not.toContain('GenerationColumnsBackdrop');
  });
});

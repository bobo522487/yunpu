import { describe, expect, it, vi } from 'vitest';
import { drawPdfGenerationTitlePlaque } from './pdfGenerationPlaque';
import type { WebBookDrawContext } from './recordingDrawContext';
import type { GenerationPlaqueImageStyleId } from './generationPlaqueAssets';

function createMockCtx() {
  const drawImage = vi.fn();
  const fillText = vi.fn();
  const fillRect = vi.fn();
  const strokeRect = vi.fn();
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    beginPath: vi.fn(),
    closePath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    arc: vi.fn(),
    quadraticCurveTo: vi.fn(),
    drawImage,
    fillText,
    fillRect,
    strokeRect,
    font: '',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    textAlign: 'left',
    textBaseline: 'alphabetic',
  } as unknown as WebBookDrawContext;
  return { ctx, drawImage, fillText, fillRect, strokeRect };
}

const IMAGE_STYLES: readonly GenerationPlaqueImageStyleId[] = [
  'style_2',
  'style_3',
  'style_4',
  'style_5',
  'style_6',
  'style_7',
];

describe('drawPdfGenerationTitlePlaque (9-slice PNG border assets)', () => {
  it('emits 9-slice drawImage calls for style_2..style_7 when borderImage is provided', () => {
    const fakeImg = {
      naturalWidth: 54,
      naturalHeight: 150,
      width: 54,
      height: 150,
    } as unknown as HTMLImageElement;

    for (const styleId of IMAGE_STYLES) {
      const { ctx, drawImage, fillText } = createMockCtx();
      drawPdfGenerationTitlePlaque(ctx, {
        styleId,
        label: '第一世',
        x: 10,
        y: 20,
        w: 36,
        h: 100,
        orientation: 'vertical',
        fontFamily: 'serif',
        fontSize: 12,
        borderImage: fakeImg,
      });

      // 4 corners + at least 4 edges = >= 8 calls
      expect(drawImage.mock.calls.length).toBeGreaterThanOrEqual(8);
      for (const call of drawImage.mock.calls) {
        expect(call[0]).toBe(fakeImg);
        expect(call).toHaveLength(9);
      }
      expect(fillText).toHaveBeenCalledTimes(3);
    }
  });

  it('skips 9-slice drawImage safely for degenerate image or box dimensions', () => {
    const zeroImg = {
      naturalWidth: 0,
      naturalHeight: 0,
      width: 0,
      height: 0,
    } as unknown as HTMLImageElement;
    const validImg = {
      naturalWidth: 54,
      naturalHeight: 150,
      width: 54,
      height: 150,
    } as unknown as HTMLImageElement;

    const a = createMockCtx();
    drawPdfGenerationTitlePlaque(a.ctx, {
      styleId: 'style_2',
      label: '第一世',
      x: 0,
      y: 0,
      w: 36,
      h: 100,
      orientation: 'vertical',
      fontFamily: 'serif',
      fontSize: 12,
      borderImage: zeroImg,
    });
    expect(a.drawImage).not.toHaveBeenCalled();

    const b = createMockCtx();
    drawPdfGenerationTitlePlaque(b.ctx, {
      styleId: 'style_7',
      label: '第一世',
      x: 0,
      y: 0,
      w: 0,
      h: 100,
      orientation: 'vertical',
      fontFamily: 'serif',
      fontSize: 12,
      borderImage: validImg,
    });
    expect(b.drawImage).not.toHaveBeenCalled();
  });

  it('uses stretch (8 calls) for style_7 and tiled round (>8 calls) for style_2 on tall boxes', () => {
    const validImg = {
      naturalWidth: 54,
      naturalHeight: 150,
      width: 54,
      height: 150,
    } as unknown as HTMLImageElement;

    const s7 = createMockCtx();
    drawPdfGenerationTitlePlaque(s7.ctx, {
      styleId: 'style_7',
      label: '第一世',
      x: 0,
      y: 0,
      w: 36,
      h: 120,
      orientation: 'vertical',
      fontFamily: 'serif',
      fontSize: 12,
      borderImage: validImg,
    });
    expect(s7.drawImage).toHaveBeenCalledTimes(8);

    const s2 = createMockCtx();
    drawPdfGenerationTitlePlaque(s2.ctx, {
      styleId: 'style_2',
      label: '第一世',
      x: 0,
      y: 0,
      w: 36,
      h: 260,
      orientation: 'vertical',
      fontFamily: 'serif',
      fontSize: 12,
      borderImage: validImg,
    });
    expect(s2.drawImage.mock.calls.length).toBeGreaterThan(8);
  });

  it('renders vector styles style_1, style_8, and none without drawImage', () => {
    for (const styleId of ['style_1', 'style_8', 'none'] as const) {
      const { ctx, drawImage, fillText } = createMockCtx();
      drawPdfGenerationTitlePlaque(ctx, {
        styleId,
        label: '第一世',
        x: 0,
        y: 0,
        w: 96,
        h: 28,
        orientation: 'horizontal',
        fontFamily: 'serif',
        fontSize: 12,
      });
      expect(drawImage).not.toHaveBeenCalled();
      expect(fillText).toHaveBeenCalledTimes(1);
    }
  });

  it('falls back to minimal double-line frame without throwing when borderImage is absent', () => {
    for (const styleId of IMAGE_STYLES) {
      const { ctx, drawImage, fillText } = createMockCtx();
      drawPdfGenerationTitlePlaque(ctx, {
        styleId,
        label: '第一世',
        x: 0,
        y: 0,
        w: 96,
        h: 28,
        orientation: 'horizontal',
        fontFamily: 'serif',
        fontSize: 12,
      });

      expect(drawImage).not.toHaveBeenCalled();
      expect(fillText).toHaveBeenCalledTimes(1);
    }
  });
});

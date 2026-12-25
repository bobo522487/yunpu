import { describe, expect, it } from 'vitest';
import {
  compressDisplayListToBase64,
  createEmptyDisplayList,
  RecordingDrawContext,
} from './recordingDrawContext';

function makeFakeMeasureCtx(): Pick<
  CanvasRenderingContext2D,
  'font' | 'measureText'
> {
  return {
    font: '12px serif',
    measureText(text: string) {
      return { width: text.length * 10 } as TextMetrics;
    },
  };
}

describe('RecordingDrawContext (ADR-0152 Slice B)', () => {
  it('converts canvas pixels to TrimBox pt and auto-tags full-page cover rects with extendToBleed', () => {
    const pixelW = 1000;
    const pixelH = 1400;
    const trimWidthPt = 500; // exact 0.5 pt/px scale
    const ctx = new RecordingDrawContext(
      makeFakeMeasureCtx(),
      pixelW,
      pixelH,
      trimWidthPt,
      true,
    );

    ctx.fillStyle = '#1e3a5f';
    ctx.fillRect(0, 0, pixelW, pixelH);

    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 2;
    ctx.strokeRect(40, 60, 200, 300);

    ctx.fillStyle = '#111111';
    ctx.font = 'bold 28px "Source Han Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('陈氏宗谱', 500, 200);

    const ops = ctx.getOps();
    expect(ops).toHaveLength(3);
    expect(ops[0]).toMatchObject({
      op: 'rect',
      x: 0,
      y: 0,
      w: 500,
      h: 700,
      fill: '#1e3a5f',
      extendToBleed: true,
    });
    expect(ops[1]).toMatchObject({
      op: 'rect',
      x: 20,
      y: 30,
      w: 100,
      h: 150,
      stroke: '#1a1a1a',
      lineWidth: 1,
    });
    expect(ops[2]).toMatchObject({
      op: 'text',
      text: '陈氏宗谱',
      x: 250,
      y: 100,
      fontRole: 'hei',
      fontSizePt: 14,
      bold: true,
      align: 'center',
      baseline: 'middle',
    });
  });

  it('records vector paths, save/restore, and image references with crop coordinates', () => {
    const ctx = new RecordingDrawContext(
      makeFakeMeasureCtx(),
      400,
      600,
      400,
      false,
    );

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(10, 20);
    ctx.lineTo(100, 20);
    ctx.lineTo(100, 80);
    ctx.strokeStyle = '#c81e1e';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const fakeImg = {
      currentSrc: '/api/media/projects/p1/avatar.jpg',
      naturalWidth: 200,
      naturalHeight: 240,
    } as unknown as CanvasImageSource;
    ctx.drawImage(fakeImg, 10, 20, 100, 120, 50, 60, 80, 96);
    ctx.restore();

    const ops = ctx.getOps();
    expect(ops[0]).toEqual({ op: 'save' });
    expect(ops[1]).toMatchObject({
      op: 'path',
      stroke: '#c81e1e',
      lineWidth: 1.5,
      cmds: [
        { t: 'M', x: 10, y: 20 },
        { t: 'L', x: 100, y: 20 },
        { t: 'L', x: 100, y: 80 },
      ],
    });
    expect(ops[2]).toMatchObject({
      op: 'image',
      imageRef: '/api/media/projects/p1/avatar.jpg',
      sx: 10,
      sy: 20,
      sw: 100,
      sh: 120,
      x: 50,
      y: 60,
      w: 80,
      h: 96,
    });
    expect(ops[3]).toEqual({ op: 'restore' });
  });

  it('encodes DisplayList into non-empty base64 payload', async () => {
    const dl = createEmptyDisplayList(185, 260);
    dl.pages.push({ pageNo: 1, kind: 'cover', ops: [] });
    const b64 = await compressDisplayListToBase64(dl);
    expect(typeof b64).toBe('string');
    expect(b64.length).toBeGreaterThan(10);
  });

  it('records cubic Bezier curve commands (bezierCurveTo) as { t: "C" } in pt coordinates', () => {
    const ctx = new RecordingDrawContext(
      makeFakeMeasureCtx(),
      1000,
      1400,
      500,
      true,
    );
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 60);
    ctx.bezierCurveTo(25, 25, 50, 25, 75, 60);
    ctx.stroke();

    expect(ctx.getOps()).toEqual([
      {
        op: 'path',
        stroke: '#ffffff',
        lineWidth: 1,
        cmds: [
          { t: 'M', x: 0, y: 30 },
          { t: 'C', cp1x: 12.5, cp1y: 12.5, cp2x: 25, cp2y: 12.5, x: 37.5, y: 30 },
        ],
      },
    ]);
  });

  it('tracks translate/rotate transforms and emits rotateDeg on rotated text ops', () => {
    const ctx = new RecordingDrawContext(
      makeFakeMeasureCtx(),
      1000,
      1400,
      500,
      false,
    );
    ctx.save();
    ctx.translate(200, 400);
    ctx.rotate(Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1c1815';
    ctx.font = '400 24px "Source Han Serif SC", serif';
    ctx.fillText('70', 0, 0);
    ctx.restore();
    ctx.fillText('字', 100, 100);

    const texts = ctx
      .getOps()
      .filter(
        (op): op is Extract<ReturnType<typeof ctx.getOps>[number], { op: 'text' }> =>
          op.op === 'text',
      );
    expect(texts[0]).toMatchObject({
      text: '70',
      x: 100,
      y: 200,
      align: 'center',
      baseline: 'middle',
      rotateDeg: 90,
    });
    expect(texts[1]).toMatchObject({ text: '字', x: 50, y: 50 });
    expect(texts[1]?.rotateDeg).toBeUndefined();
  });
});

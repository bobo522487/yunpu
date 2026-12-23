import type { BookRecord, CompiledPage } from '../types';
import {
  getFrontMatterFontStack,
  resolveFieldTypography,
} from './bookCover';
import {
  computeClassicalCoverSceneGeometry,
  resolveFrontMatterScene,
} from './frontMatterScene';
import {
  buildFieldCanvasFont,
  drawImageCover,
  drawSpacedHorizontalText,
  drawVerticalColumn,
  loadImage,
  wrapHorizontalLines,
} from './pdfCanvasPrimitives';

import { drawCoverPatternOverlay, drawSquareSeal, isLightHex } from './pdfFrontMatterCover';
export { drawCoverPage } from './pdfFrontMatterCover';

/** Canvas PDF 封面、封底、扉页正面与版权页绘制器（消费统一 `FrontMatterScene` IR）。 */

export async function warmFrontMatterFonts(
  book: BookRecord,
  pages: CompiledPage[],
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  const fontSet = document.fonts;
  const tasks: Promise<unknown>[] = [];
  const seen = new Set<string>();

  const queue = (fontStack: string, sampleText: string) => {
    const text = sampleText.trim();
    if (!text) return;
    const primaryFamily = fontStack.split(',')[0]?.trim() || fontStack;
    const families = primaryFamily.includes('QIJIC')
      ? ['"QIJIC"', '"QIJIFALLBACK"', primaryFamily]
      : [primaryFamily];
    for (const fam of families) {
      const key = `${fam}::${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      tasks.push(fontSet.load(`400 36px ${fam}`, text));
    }
  };

  for (const page of pages) {
    if (
      page.type !== 'cover' &&
      page.type !== 'title_page' &&
      page.type !== 'copyright'
    ) {
      continue;
    }
    const scene = resolveFrontMatterScene({ page, book });
    if (scene.kind === 'cover') {
      const pairs: Array<[string, string]> = [
        ['cover.title', scene.title],
        ['cover.subtitle', scene.subtitle],
        ['cover.junwang', scene.junwang],
        ['cover.hall', scene.hallName],
        ['cover.volume', scene.volumeNo],
      ];
      for (const [key, val] of pairs) {
        if (!val) continue;
        const typo = resolveFieldTypography(
          key,
          scene.coverStyle,
          scene.fieldStyles,
        );
        queue(getFrontMatterFontStack(typo.fontFamily), val);
      }
    } else if (scene.kind === 'title_page') {
      const pairs: Array<[string, string]> = [
        ['title.title', scene.title],
        ['title.subtitle', scene.subtitle],
        ['title.junwang', scene.junwang],
        ['title.hall', scene.hallName],
        ['title.volume', scene.volumeNo],
        ['title.compilationDate', scene.compilationDate],
      ];
      for (const [key, val] of pairs) {
        if (!val) continue;
        const typo = resolveFieldTypography(
          key,
          scene.titleStyle,
          scene.fieldStyles,
        );
        queue(getFrontMatterFontStack(typo.fontFamily), val);
      }
    } else if (scene.kind === 'copyright') {
      const pairs: Array<[string, string]> = [
        ['title.title', scene.title],
        ['title.editor', scene.editor],
        ['title.responsibleEditor', scene.responsibleEditor],
      ];
      for (const [key, val] of pairs) {
        if (!val) continue;
        const typo = resolveFieldTypography(
          key,
          scene.titleStyle,
          scene.fieldStyles,
        );
        queue(getFrontMatterFontStack(typo.fontFamily), val);
      }
    }
  }

  if (tasks.length > 0) {
    await Promise.allSettled(tasks);
  }
  await Promise.race([
    fontSet.ready,
    new Promise((resolve) => setTimeout(resolve, 1200)),
  ]);
}

export async function drawTitlePage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
): Promise<void> {
  const scene = resolveFrontMatterScene({ page, book, resolvedHall });
  if (scene.kind !== 'title_page') return;

  const {
    titleStyle,
    visual,
    isModern,
    junwang,
    hallName: hall,
    eyebrowText: sceneEyebrowText,
    title,
    subtitle,
    volumeNo,
    compilationDate: dateStr,
    fieldStyles,
  } = scene;
  const scale = w / 560;

  if (!isModern) {
    ctx.fillStyle = visual.titlePaperBg;
    ctx.fillRect(0, 0, w, h);

    if (visual.bgImageUrl) {
      const bgImg = await loadImage(visual.bgImageUrl);
      if (bgImg) {
        drawImageCover(ctx, bgImg, 0, 0, w, h);
      }
    } else {
      ctx.strokeStyle = '#3b332c';
      ctx.lineWidth = Math.max(3, 2.5 * scale);
      ctx.strokeRect(w * 0.065, h * 0.05, w * 0.87, h * 0.9);
      ctx.lineWidth = Math.max(1.2, 1 * scale);
      ctx.strokeRect(w * 0.078, h * 0.062, w * 0.844, h * 0.876);

      ctx.strokeStyle = 'rgba(59,51,44,0.35)';
      ctx.lineWidth = Math.max(1, 0.9 * scale);
      ctx.beginPath();
      ctx.moveTo(w * 0.41, h * 0.062);
      ctx.lineTo(w * 0.41, h * 0.938);
      ctx.moveTo(w * 0.59, h * 0.062);
      ctx.lineTo(w * 0.59, h * 0.938);
      ctx.stroke();
    }

    if (title) {
      const tChars = Array.from(title);
      const maxTitlePx = Math.floor(
        (h * 0.72) / Math.max(4, tChars.length) / 1.12,
      );
      const titleTypo = buildFieldCanvasFont(
        'title.title',
        titleStyle,
        fieldStyles,
        scale,
        { maxFontPx: maxTitlePx },
      );
      const stepY =
        titleTypo.fontSize + Math.max(3 * scale, titleTypo.letterSpacing);
      const totalH = tChars.length * stepY;
      ctx.fillStyle = '#1A1816';
      ctx.font = titleTypo.fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawVerticalColumn(
        ctx,
        title,
        w / 2,
        (h - totalH) / 2 + titleTypo.fontSize * 0.88,
        stepY,
        h * 0.88,
      );
    }

    if (subtitle) {
      const subTypo = buildFieldCanvasFont(
        'title.subtitle',
        titleStyle,
        fieldStyles,
        scale,
      );
      const subX = visual.insetFrame ? w * (1 - 0.115) : w * (1 - 0.095);
      const subY = visual.insetFrame ? h * 0.115 : h * 0.075;
      ctx.fillStyle = '#2C2824';
      ctx.font = subTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        subtitle,
        subX,
        subY + subTypo.fontSize,
        subTypo.fontSize + Math.max(2 * scale, subTypo.letterSpacing),
        h * 0.65,
      );
    }

    const rightMetaParts = [
      sceneEyebrowText,
      volumeNo,
    ].filter(Boolean);
    if (rightMetaParts.length > 0 || Boolean(dateStr)) {
      const baseLeftX = visual.insetFrame ? w * 0.115 : w * 0.095;
      const baseBotY = visual.insetFrame ? h * (1 - 0.1) : h * (1 - 0.075);
      const colGap = Math.round(24 * scale);

      const metaTypo = buildFieldCanvasFont(
        junwang ? 'title.junwang' : hall ? 'title.hall' : 'title.volume',
        titleStyle,
        fieldStyles,
        scale,
      );
      const dateTypo = buildFieldCanvasFont(
        'title.compilationDate',
        titleStyle,
        fieldStyles,
        scale,
      );

      const metaStr = rightMetaParts.join('\u3000');
      const metaStep =
        metaTypo.fontSize + Math.max(1.5 * scale, metaTypo.letterSpacing);
      const dateStep =
        dateTypo.fontSize + Math.max(1.5 * scale, dateTypo.letterSpacing);
      const metaH = Array.from(metaStr).length * metaStep;
      const dateH = Array.from(dateStr).length * dateStep;
      const maxColH = Math.max(metaH, dateH);

      if (visual.insetFrame) {
        const bgPad = Math.round(8 * scale);
        const colsW =
          (metaStr && dateStr ? colGap : 0) +
          Math.max(metaTypo.fontSize, dateTypo.fontSize) +
          bgPad * 2;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
        ctx.fillRect(
          baseLeftX - Math.max(metaTypo.fontSize, dateTypo.fontSize) / 2 - bgPad,
          baseBotY - maxColH - bgPad,
          colsW,
          maxColH + bgPad * 2,
        );
      }

      ctx.fillStyle = '#2E2A26';
      ctx.textAlign = 'center';
      if (dateStr) {
        ctx.font = dateTypo.fontCss;
        drawVerticalColumn(
          ctx,
          dateStr,
          baseLeftX,
          baseBotY - dateH + dateTypo.fontSize * 0.88,
          dateStep,
          baseBotY + 4,
        );
      }
      if (metaStr) {
        const rightMetaX = dateStr ? baseLeftX + colGap : baseLeftX;
        ctx.font = metaTypo.fontCss;
        drawVerticalColumn(
          ctx,
          metaStr,
          rightMetaX,
          baseBotY - metaH + metaTypo.fontSize * 0.88,
          metaStep,
          baseBotY + 4,
        );
      }
    }
    return;
  }

  ctx.fillStyle = visual.titlePaperBg;
  ctx.fillRect(0, 0, w, h);

  const padX = Math.round(w * 0.09);
  const topLineY = Math.round(h * 0.08);
  const botLineY = Math.round(h * 0.92);
  ctx.strokeStyle = 'rgba(31, 41, 51, 0.75)';
  ctx.lineWidth = Math.max(1.5, 1.2 * scale);
  ctx.beginPath();
  ctx.moveTo(padX, topLineY);
  ctx.lineTo(w - padX, topLineY);
  ctx.moveTo(padX, botLineY);
  ctx.lineTo(w - padX, botLineY);
  ctx.stroke();

  ctx.textAlign = 'center';
  const eyebrow = sceneEyebrowText;
  if (eyebrow) {
    const ebTypo = buildFieldCanvasFont(
      'title.hall',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#52606D';
    ctx.font = ebTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      eyebrow,
      w / 2,
      topLineY + 48 * scale,
      ebTypo.letterSpacing,
    );
  }

  if (title) {
    const titleTypo = buildFieldCanvasFont(
      'title.title',
      'modern',
      fieldStyles,
      scale,
      { boldIfNonCalligraphy: true },
    );
    ctx.fillStyle = '#1F2933';
    ctx.font = titleTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      title,
      w / 2,
      h * 0.48,
      titleTypo.letterSpacing,
    );
  }
  if (subtitle) {
    const subTypo = buildFieldCanvasFont(
      'title.subtitle',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#52606D';
    ctx.font = subTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      subtitle,
      w / 2,
      h * 0.56,
      subTypo.letterSpacing,
    );
  }
  if (volumeNo) {
    const volTypo = buildFieldCanvasFont(
      'title.volume',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#52606D';
    ctx.font = volTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      volumeNo,
      w / 2,
      botLineY - 56 * scale,
      volTypo.letterSpacing,
    );
  }
  if (dateStr) {
    const dtTypo = buildFieldCanvasFont(
      'title.compilationDate',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#52606D';
    ctx.font = dtTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      dateStr,
      w / 2,
      botLineY - 28 * scale,
      dtTypo.letterSpacing,
    );
  }
}

export async function drawCopyrightPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
): Promise<void> {
  const scene = resolveFrontMatterScene({ page, book, resolvedHall });
  if (scene.kind !== 'copyright') return;

  const {
    titleStyle,
    visual,
    isModern,
    title: titleText,
    editor,
    responsibleEditor: respEditor,
    hallName: hall,
    compilationDate: dateStr,
    qrSrc,
    custodyNote,
    footerNote,
    fieldStyles,
  } = scene;
  const scale = w / 560;
  const bodyFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  ctx.fillStyle = visual.copyrightPaperBg;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = isModern ? 'rgba(31,41,51,0.4)' : '#5c4b3c';
  ctx.lineWidth = Math.max(1.8, 1.4 * scale);
  ctx.strokeRect(w * 0.085, h * 0.065, w * 0.83, h * 0.87);

  if (qrSrc) {
    const qrImg = await loadImage(qrSrc);
    const qrSize = Math.round(w * 0.24);
    const qrX = (w - qrSize) / 2;
    const qrY = h * 0.2;

    ctx.save();
    ctx.strokeStyle = 'rgba(139, 30, 30, 0.28)';
    ctx.lineWidth = Math.max(2, 1.8 * scale);
    ctx.beginPath();
    ctx.arc(w / 2, qrY + qrSize / 2, qrSize * 0.68, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    if (qrImg) {
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);
    } else {
      ctx.strokeStyle = '#9ca3af';
      ctx.strokeRect(qrX, qrY, qrSize, qrSize);
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = '#6b635b';
    ctx.font = `400 ${Math.round(w * 0.017)}px ${bodyFont}`;
    ctx.fillText(
      '微信扫码 · 随时查阅电子家谱',
      w / 2,
      qrY + qrSize + Math.round(30 * scale),
    );
  } else {
    ctx.textAlign = 'center';
  }

  const titleTypo = buildFieldCanvasFont(
    'title.title',
    titleStyle,
    fieldStyles,
    scale,
    { boldIfNonCalligraphy: true, maxFontPx: Math.round(w * 0.044) },
  );
  ctx.fillStyle = '#1f1a17';
  ctx.font = titleTypo.fontCss;
  if (titleText) {
    ctx.fillText(titleText, w / 2, h * 0.56);
  }

  ctx.strokeStyle = '#d6cfc7';
  ctx.lineWidth = Math.max(1.2, 1 * scale);
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.585);
  ctx.lineTo(w * 0.78, h * 0.585);
  ctx.stroke();

  const rows: Array<[string, string]> =
    scene.copyrightRows.length > 0
      ? scene.copyrightRows.map((row) => [row.label, row.value])
      : [
          ...(hall ? [['堂\u3000\u3000号', hall] as [string, string]] : []),
          ...(editor ? [['编\u3000\u3000纂', editor] as [string, string]] : []),
          ...(respEditor ? [['责任编辑', respEditor] as [string, string]] : []),
          ...(dateStr ? [['出版时间', dateStr] as [string, string]] : []),
          ['典藏说明', custodyNote],
        ];

  const editorTypo = buildFieldCanvasFont(
    'title.editor',
    titleStyle,
    fieldStyles,
    scale,
    { maxFontPx: Math.round(w * 0.022) },
  );
  ctx.font = editorTypo.fontCss;
  ctx.textAlign = 'left';
  let y = h * 0.635;
  for (const [label, value] of rows) {
    ctx.fillStyle = '#6b635b';
    ctx.fillText(`${label}：`, w * 0.2, y);
    ctx.fillStyle = '#1f1a17';
    const wrapped = wrapHorizontalLines(ctx, value, w * 0.46);
    for (const line of wrapped) {
      ctx.fillText(line, w * 0.36, y);
      y += editorTypo.fontSize * 1.65;
    }
    y += editorTypo.fontSize * 0.35;
  }

  ctx.textAlign = 'center';
  ctx.fillStyle = '#6b635b';
  ctx.font = `400 ${Math.round(w * 0.017)}px ${bodyFont}`;
  ctx.fillText(footerNote, w / 2, h * 0.89);
}

export function drawBackCoverPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
): void {
  const scene = resolveFrontMatterScene({ page, book });
  if (scene.kind !== 'back_cover') return;

  const {
    palette,
    isThreadBound,
    isThreadBinding,
    spineSide,
    eyebrow,
    custodyNote,
    sealText,
    coverPattern,
  } = scene;
  const scale = w / 560;
  const bodyFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';
  if (isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);
    drawCoverPatternOverlay(ctx, w, h, coverPattern, isLightHex(palette.clothBg) ? '#1F2933' : '#FFFFFF', scale);
    const backScene = computeClassicalCoverSceneGeometry(w, h, spineSide);
    const backSpineOnLeft = spineSide === 'left';
    if (isThreadBinding) {
      const stitchX = backScene.stitchLineX;
      const edgeX = backSpineOnLeft ? 0 : w;
      ctx.strokeStyle = palette.threadColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(stitchX, 0);
      ctx.lineTo(stitchX, h);
      ctx.stroke();
      for (const hy of backScene.stitchHoleYs) {
        ctx.beginPath();
        ctx.moveTo(stitchX, hy);
        ctx.lineTo(edgeX, hy);
        ctx.stroke();
      }
    } else {
      const creaseX = Math.round(w * (backSpineOnLeft ? 0.04 : 0.96));
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(creaseX, 0);
      ctx.lineTo(creaseX, h);
      ctx.stroke();
    }
    if (eyebrow) {
      ctx.save();
      ctx.globalAlpha = 0.86;
      ctx.fillStyle = isLightHex(palette.clothBg) ? '#1F2933' : palette.slipBg;
      ctx.font = `400 ${Math.round(12 * scale)}px ${bodyFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawSpacedHorizontalText(ctx, eyebrow, w / 2, h * 0.11, 2.8 * scale);
      ctx.restore();
    }
    if (sealText) {
      const sealSize = Math.round(34 * scale);
      drawSquareSeal(ctx, sealText, (w - sealSize) / 2, h * 0.8 - sealSize, sealSize, palette.sealBg);
    }
    if (custodyNote) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = isLightHex(palette.clothBg) ? '#1F2933' : palette.slipBg;
      ctx.font = `400 ${Math.round(11 * scale)}px ${bodyFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawSpacedHorizontalText(ctx, custodyNote, w / 2, h * 0.91, 2.6 * scale);
      ctx.restore();
    }
    return;
  }
  ctx.fillStyle = palette.clothBg;
  ctx.fillRect(0, 0, w, h);
  drawCoverPatternOverlay(ctx, w, h, coverPattern, isLightHex(palette.clothBg) ? '#1F2933' : '#FFFFFF', scale);
  ctx.strokeStyle = 'rgba(31,41,51,0.75)';
  ctx.lineWidth = Math.max(1.5, 1.2 * scale);
  ctx.beginPath();
  ctx.moveTo(w * 0.1, h * 0.1);
  ctx.lineTo(w * 0.9, h * 0.1);
  ctx.moveTo(w * 0.1, h * 0.9);
  ctx.lineTo(w * 0.9, h * 0.9);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#52606D';
  ctx.font = `400 ${Math.round(12 * scale)}px ${bodyFont}`;
  if (eyebrow) {
    drawSpacedHorizontalText(ctx, eyebrow, w / 2, h * 0.2, 2.8 * scale);
  }
  if (sealText) {
    const sealSize = Math.round(38 * scale);
    drawSquareSeal(ctx, sealText, (w - sealSize) / 2, h * 0.78 - sealSize, sealSize, palette.sealBg);
  }
  if (custodyNote) {
    ctx.save();
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = isLightHex(palette.clothBg) ? '#52606D' : 'rgba(253,251,247,0.82)';
    ctx.font = `400 ${Math.round(11 * scale)}px ${bodyFont}`;
    drawSpacedHorizontalText(ctx, custodyNote, w / 2, h * 0.92, 2.8 * scale);
    ctx.restore();
  }
}

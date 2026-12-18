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

export function drawCoverPage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  page: CompiledPage,
  book: BookRecord,
  resolvedHall: string,
): void {
  const scene = resolveFrontMatterScene({ page, book, resolvedHall });
  if (scene.kind !== 'cover') return;

  const {
    coverStyle,
    palette,
    isThreadBound,
    isThreadBinding,
    spineSide,
    junwang,
    fallbackEyebrow,
    eyebrowText: sceneEyebrowText,
    title,
    subtitle,
    volumeNo,
    sealText,
    fieldStyles,
  } = scene;
  const scale = w / 560;
  const sealFont = '"Songti SC", "STSong", "SimSun", "Noto Serif SC", serif';

  if (isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);

    const grad = ctx.createRadialGradient(
      w * 0.68,
      h * 0.36,
      0,
      w * 0.68,
      h * 0.36,
      Math.max(w, h) * 0.78,
    );
    grad.addColorStop(0, 'rgba(255,255,255,0.045)');
    grad.addColorStop(1, 'rgba(0,0,0,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const coverScene = computeClassicalCoverSceneGeometry(w, h, spineSide);
    const coverSpineOnRight = spineSide === 'right';
    if (isThreadBinding) {
      const stitchX = coverScene.stitchLineX;
      const edgeX = coverSpineOnRight ? w : 0;
      ctx.strokeStyle = palette.threadColor;
      ctx.lineWidth = Math.max(1.8, 1.5 * scale);
      ctx.beginPath();
      ctx.moveTo(stitchX, 0);
      ctx.lineTo(stitchX, h);
      ctx.stroke();

      for (const hy of coverScene.stitchHoleYs) {
        ctx.beginPath();
        ctx.moveTo(edgeX, hy);
        ctx.lineTo(stitchX, hy);
        ctx.stroke();
        ctx.fillStyle = palette.threadColor;
        ctx.beginPath();
        ctx.arc(stitchX, hy, Math.max(3, 2.5 * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const creaseX = Math.round(w * (coverSpineOnRight ? 0.96 : 0.04));
      ctx.strokeStyle = 'rgba(0,0,0,0.2)';
      ctx.lineWidth = Math.max(1, 1 * scale);
      ctx.beginPath();
      ctx.moveTo(creaseX, 0);
      ctx.lineTo(creaseX, h);
      ctx.stroke();
    }

    const { x: slipX, y: slipY, w: slipW, h: slipH } = coverScene.titleSlipRect;

    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 18 * scale;
    ctx.shadowOffsetY = 6 * scale;
    ctx.fillStyle = palette.slipBg;
    ctx.fillRect(slipX, slipY, slipW, slipH);
    ctx.restore();

    const padOuter = Math.round(7 * scale);
    const padInner = Math.round(12 * scale);
    ctx.strokeStyle = palette.slipBorder;
    ctx.lineWidth = Math.max(2, 2 * scale);
    ctx.strokeRect(
      slipX + padOuter,
      slipY + padOuter,
      slipW - padOuter * 2,
      slipH - padOuter * 2,
    );
    ctx.lineWidth = Math.max(1, 1 * scale);
    ctx.strokeRect(
      slipX + padInner,
      slipY + padInner,
      slipW - padInner * 2,
      slipH - padInner * 2,
    );

    const innerTop = slipY + padInner + Math.round(14 * scale);
    const innerBot = slipY + slipH - padInner - Math.round(14 * scale);
    const innerH = innerBot - innerTop;

    if (title) {
      const titleChars = Array.from(title);
      const maxFitSize = Math.floor(
        (innerH - 16 * scale) / Math.max(4, titleChars.length) / 1.12,
      );
      const titleTypo = buildFieldCanvasFont(
        'cover.title',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: maxFitSize },
      );
      const stepY =
        titleTypo.fontSize + Math.max(2 * scale, titleTypo.letterSpacing);
      const totalH = titleChars.length * stepY;
      ctx.fillStyle = palette.slipText;
      ctx.font = titleTypo.fontCss;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      drawVerticalColumn(
        ctx,
        title,
        slipX + slipW / 2,
        innerTop + (innerH - totalH) / 2 + titleTypo.fontSize * 0.88,
        stepY,
        innerBot,
      );
    }

    const rightColX = slipX + slipW - padInner - Math.round(16 * scale);
    const eyebrowText = sceneEyebrowText || fallbackEyebrow;
    if (eyebrowText) {
      const eyebrowTypo = buildFieldCanvasFont(
        junwang ? 'cover.junwang' : 'cover.hall',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      ctx.fillStyle = palette.slipText;
      ctx.font = eyebrowTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        eyebrowText,
        rightColX,
        innerTop + eyebrowTypo.fontSize,
        eyebrowTypo.fontSize +
          Math.max(1.5 * scale, eyebrowTypo.letterSpacing),
        innerTop + innerH * 0.65,
      );
    }
    if (volumeNo) {
      const volTypo = buildFieldCanvasFont(
        'cover.volume',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.14) },
      );
      const volStep =
        volTypo.fontSize + Math.max(1.5 * scale, volTypo.letterSpacing);
      const volH = Array.from(volumeNo).length * volStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = volTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        volumeNo,
        rightColX,
        innerBot - volH + volTypo.fontSize * 0.88,
        volStep,
        innerBot + 4,
      );
    }

    const leftColX = slipX + padInner + Math.round(16 * scale);
    const sealSize = Math.round(Math.min(slipW * 0.16, 24 * scale));
    if (subtitle) {
      const subTypo = buildFieldCanvasFont(
        'cover.subtitle',
        coverStyle,
        fieldStyles,
        scale,
        { maxFontPx: Math.round(slipW * 0.13) },
      );
      const subStep =
        subTypo.fontSize + Math.max(1.5 * scale, subTypo.letterSpacing);
      const subMaxY = innerBot - sealSize - 16 * scale;
      const subTotalH = Array.from(subtitle).length * subStep;
      ctx.fillStyle = palette.slipText;
      ctx.font = subTypo.fontCss;
      ctx.textAlign = 'center';
      drawVerticalColumn(
        ctx,
        subtitle,
        leftColX,
        Math.max(
          innerTop + subTypo.fontSize,
          subMaxY - subTotalH + subTypo.fontSize * 0.88,
        ),
        subStep,
        subMaxY,
      );
    }

    const sealX = leftColX - sealSize / 2;
    const sealY = innerBot - sealSize;
    ctx.fillStyle = palette.sealBg;
    ctx.fillRect(sealX, sealY, sealSize, sealSize);
    ctx.fillStyle = '#fff8f0';
    const sealCharFont = Math.round(sealSize * 0.4);
    ctx.font = `700 ${sealCharFont}px ${sealFont}`;
    ctx.textAlign = 'center';
    const sChars = Array.from(sealText).slice(0, 4);
    if (sChars.length >= 2) {
      ctx.fillText(
        sChars[0],
        sealX + sealSize * 0.72,
        sealY + sealSize * 0.44,
      );
      ctx.fillText(
        sChars[1],
        sealX + sealSize * 0.72,
        sealY + sealSize * 0.84,
      );
      if (sChars[2]) {
        ctx.fillText(
          sChars[2],
          sealX + sealSize * 0.28,
          sealY + sealSize * 0.44,
        );
      }
      if (sChars[3]) {
        ctx.fillText(
          sChars[3],
          sealX + sealSize * 0.28,
          sealY + sealSize * 0.84,
        );
      }
    }
    return;
  }

  ctx.fillStyle = palette.clothBg;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(31,41,51,0.75)';
  ctx.lineWidth = Math.max(2, 1.5 * scale);
  ctx.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
  ctx.lineWidth = Math.max(1, 0.8 * scale);
  ctx.strokeRect(w * 0.092, h * 0.072, w * 0.816, h * 0.856);

  ctx.textAlign = 'center';
  const eyebrowText = sceneEyebrowText;
  if (eyebrowText) {
    const ebTypo = buildFieldCanvasFont(
      'cover.hall',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#52606D';
    ctx.font = ebTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      eyebrowText,
      w / 2,
      h * 0.22,
      ebTypo.letterSpacing,
    );
  }

  if (title) {
    const titleTypo = buildFieldCanvasFont(
      'cover.title',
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
      h * 0.46,
      titleTypo.letterSpacing,
    );
  }

  if (subtitle) {
    const subTypo = buildFieldCanvasFont(
      'cover.subtitle',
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
      h * 0.54,
      subTypo.letterSpacing,
    );
  }
  if (volumeNo) {
    const volTypo = buildFieldCanvasFont(
      'cover.volume',
      'modern',
      fieldStyles,
      scale,
    );
    ctx.fillStyle = '#8b1e1e';
    ctx.font = volTypo.fontCss;
    drawSpacedHorizontalText(
      ctx,
      volumeNo,
      w / 2,
      h * 0.64,
      volTypo.letterSpacing,
    );
  }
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
        ctx.fillStyle = 'rgba(246, 240, 224, 0.78)';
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

  const rows: Array<[string, string]> = [];
  if (hall) rows.push(['堂\u3000\u3000号', hall]);
  if (editor) rows.push(['编\u3000\u3000纂', editor]);
  if (respEditor) rows.push(['责任编辑', respEditor]);
  if (dateStr) rows.push(['编修时间', dateStr]);
  rows.push(['典藏说明', custodyNote]);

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

  const { palette, isThreadBound, isThreadBinding, spineSide } = scene;
  if (isThreadBound) {
    ctx.fillStyle = palette.clothBg;
    ctx.fillRect(0, 0, w, h);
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
    return;
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#8b1e1e';
  ctx.lineWidth = 2;
  ctx.strokeRect(w * 0.08, h * 0.06, w * 0.84, h * 0.88);
}

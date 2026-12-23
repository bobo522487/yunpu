import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import type {
  BookFrontMatterStyle,
  BookRecord,
  CompiledPage,
} from '../types';
import {
  buildSealText,
  resolveCoverTitleSlipPalette,
  type CoverTitleSlipStyle,
  COVER_PALETTE_BY_STYLE,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveFieldTypography,
  sanitizeQrImageDataUrl,
  TITLE_TEMPLATE_VISUALS,
  type CoverPatternId,
  type CoverTemplatePalette,
  type NormalizedCoverStyle,
  type NormalizedTitleStyle,
  type TitleTemplateVisual,
} from './bookCover';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
  type FrontMatterPageType,
} from './bookFrontMatter';
import { resolveBookLayoutOptions } from './bookLayoutPresets';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './bookMiniProgramQr';

/**
 * 封面组与扉页组的跨端/双适配器场景 IR（DOM 渲染器 `FrontMatterPage` 与 Canvas PDF 渲染器共用）：
 * - 包含四眼线装几何比率；
 * - 统一收敛封面/封底/扉页/版权页的模板规范化、空值保护与文案回退逻辑（ADR-0102 / ADR-0122）。
 */

export const COVER_STITCH_HOLE_RATIOS = [0.16, 0.39, 0.61, 0.84] as const;

export const COVER_SPINE_LINE_X_RATIO = {
  left: 0.072,
  right: 0.928,
} as const;

export const COVER_TITLE_SLIP_RATIOS = {
  top: 0.075,
  side: 0.095,
  width: 0.295,
  height: 0.585,
} as const;

export interface NormalizedRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClassicalCoverSceneGeometry {
  spineSide: 'left' | 'right';
  stitchLineX: number;
  stitchHoleYs: number[];
  titleSlipRect: NormalizedRect;
}

export function computeClassicalCoverSceneGeometry(
  width: number,
  height: number,
  spineSide: 'left' | 'right',
): ClassicalCoverSceneGeometry {
  const stitchLineX = Math.round(
    width *
      (spineSide === 'right'
        ? COVER_SPINE_LINE_X_RATIO.right
        : COVER_SPINE_LINE_X_RATIO.left),
  );
  const stitchHoleYs = COVER_STITCH_HOLE_RATIOS.map((ratio) => height * ratio);
  const slipW = Math.round(width * COVER_TITLE_SLIP_RATIOS.width);
  const slipH = Math.round(height * COVER_TITLE_SLIP_RATIOS.height);
  const slipX =
    spineSide === 'right'
      ? Math.round(width * COVER_TITLE_SLIP_RATIOS.side)
      : Math.round(width * (1 - COVER_TITLE_SLIP_RATIOS.side) - slipW);
  const slipY = Math.round(height * COVER_TITLE_SLIP_RATIOS.top);

  return {
    spineSide,
    stitchLineX,
    stitchHoleYs,
    titleSlipRect: { x: slipX, y: slipY, w: slipW, h: slipH },
  };
}

export interface CoverScene {
  kind: 'cover';
  coverStyle: NormalizedCoverStyle;
  palette: CoverTemplatePalette;
  isThreadBound: boolean;
  isThreadBinding: boolean;
  spineSide: 'left' | 'right';
  payload: CoreFrontMatterPayload;
  junwang: string;
  hallName: string;
  fallbackEyebrow: string;
  eyebrowText: string;
  title: string;
  subtitle: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  sealText: string;
  coverPattern: CoverPatternId;
  coverTitleSlipStyle: CoverTitleSlipStyle;
  fieldStyles: CoreFrontMatterPayload['fieldStyles'];
}

export interface BackCoverScene {
  kind: 'back_cover';
  coverStyle: NormalizedCoverStyle;
  palette: CoverTemplatePalette;
  isThreadBound: boolean;
  isThreadBinding: boolean;
  spineSide: 'left' | 'right';
  payload: CoreFrontMatterPayload;
  eyebrow: string;
  custodyNote: string;
  sealText: string;
  coverPattern: CoverPatternId;
}

export interface TitlePageScene {
  kind: 'title_page';
  titleStyle: NormalizedTitleStyle;
  visual: TitleTemplateVisual;
  isModern: boolean;
  payload: CoreFrontMatterPayload;
  junwang: string;
  hallName: string;
  eyebrowText: string;
  title: string;
  subtitle: string;
  volumeNo: string;
  compilationDate: string;
  receiptNo: string;
  fieldStyles: CoreFrontMatterPayload['fieldStyles'];
}

export interface CopyrightPageScene {
  kind: 'copyright';
  titleStyle: NormalizedTitleStyle;
  visual: TitleTemplateVisual;
  isModern: boolean;
  payload: CoreFrontMatterPayload;
  title: string;
  editor: string;
  responsibleEditor: string;
  hallName: string;
  compilationDate: string;
  receiptNo: string;
  copyrightRows: NonNullable<CoreFrontMatterPayload['copyrightRows']>;
  qrSrc?: string;
  custodyNote: string;
  footerNote: string;
  titleFontFamily: ReturnType<typeof resolveFieldTypography>['fontFamily'];
  titleFontWeight: 400 | 600;
  fieldStyles: CoreFrontMatterPayload['fieldStyles'];
}

export type FrontMatterScene =
  | CoverScene
  | BackCoverScene
  | TitlePageScene
  | CopyrightPageScene;

function resolveMergedFrontMatterPayload(
  page: CompiledPage,
  book: BookRecord,
  resolvedHall?: string,
  qrImageDataUrl?: string,
): { payload: CoreFrontMatterPayload; style: BookFrontMatterStyle } {
  const built = buildFrontMatterPages(book, { resolvedHall, qrImageDataUrl });
  const map: Record<FrontMatterPageType, CompiledPage> = {
    cover: built.coverSpread[0],
    back_cover: built.coverSpread[1],
    title_page: built.titleSpread[0],
    copyright: built.titleSpread[1],
  };
  const fallbackPage =
    map[page.type as FrontMatterPageType] ?? built.coverSpread[0];
  const fallbackPayload = fallbackPage.frontMatter ?? { style: 'pine_gold' };

  const hideQr = book.layoutConfig.publishingMeta?.showCopyrightQr === false;
  const customQrUrl = sanitizeQrImageDataUrl(
    book.layoutConfig.publishingMeta?.copyrightQrImageUrl,
  );
  if (!page.frontMatter) {
    return {
      payload: {
        ...fallbackPayload,
        qrImageDataUrl: hideQr
          ? undefined
          : (customQrUrl ??
            sanitizeQrImageDataUrl(
              fallbackPayload.qrImageDataUrl ?? qrImageDataUrl,
            )),
      },
      style: page.pageTemplate ?? fallbackPage.pageTemplate ?? 'pine_gold',
    };
  }

  // page.frontMatter 字段优先（即使显式设为空串 "" 也不再用 fallback 填充）
  const raw = page.frontMatter;
  const merged: CoreFrontMatterPayload = {
    ...fallbackPayload,
    ...raw,
    fieldStyles: raw.fieldStyles ?? fallbackPayload.fieldStyles,
    qrImageDataUrl: hideQr
      ? undefined
      : (customQrUrl ??
        sanitizeQrImageDataUrl(
          raw.qrImageDataUrl !== undefined
            ? raw.qrImageDataUrl
            : (qrImageDataUrl ?? fallbackPayload.qrImageDataUrl),
        )),
  };
  return {
    payload: merged,
    style:
      page.pageTemplate ?? raw.style ?? fallbackPage.pageTemplate ?? 'pine_gold',
  };
}

export function resolveFrontMatterScene(options: {
  page: CompiledPage;
  book: BookRecord;
  resolvedHall?: string;
  qrImageDataUrl?: string;
}): FrontMatterScene {
  const { page, book, resolvedHall, qrImageDataUrl } = options;
  const { payload, style } = resolveMergedFrontMatterPayload(
    page,
    book,
    resolvedHall,
    qrImageDataUrl,
  );
  const openDirection = resolveBookLayoutOptions(book.layoutConfig).openDirection;
  const isThreadBinding = book.layoutConfig.bindingStyle === 'thread';
  const fieldStyles =
    payload.fieldStyles ?? book.layoutConfig.publishingMeta?.fieldStyles;

  const isModernPreset = book.layoutConfig.lineageStyle === 'modern_double';
  const coverPattern: CoverPatternId =
    payload.coverPattern ??
    book.layoutConfig.publishingMeta?.coverPattern ??
    book.layoutConfig.coverPattern ??
    'none';
  const coverTitleSlipStyle: CoverTitleSlipStyle =
    payload.coverTitleSlipStyle ??
    book.layoutConfig.publishingMeta?.coverTitleSlipStyle ??
    book.layoutConfig.coverTitleSlipStyle ??
    'white';

  if (page.type === 'cover') {
    const coverStyle = normalizeCoverStyle(style);
    const palette = resolveCoverTitleSlipPalette(COVER_PALETTE_BY_STYLE[coverStyle], coverTitleSlipStyle);
    const effectiveThreadBound =
      book.layoutConfig.lineageStyle !== undefined
        ? !isModernPreset
        : palette.isThreadBound;
    const junwang = (payload.junwang ?? '').trim();
    const hallName = (payload.hallName ?? '').trim();
    const fallbackEyebrow =
      !junwang && !hallName ? (payload.eyebrow ?? '').trim() : '';
    const eyebrowText = [junwang, hallName].filter(Boolean).join(
      effectiveThreadBound ? '·' : ' · ',
    );
    return {
      kind: 'cover',
      coverStyle,
      palette,
      isThreadBound: effectiveThreadBound,
      isThreadBinding,
      spineSide: openDirection === 'right' ? 'right' : 'left',
      payload,
      junwang,
      hallName,
      fallbackEyebrow,
      eyebrowText,
      title: (payload.title ?? '').trim(),
      subtitle: (payload.subtitle ?? '').trim(),
      volumeNo: (payload.volumeNo ?? '').trim(),
      editor: (payload.editor ?? '').trim(),
      compilationDate: (payload.compilationDate ?? '').trim(),
      sealText: payload.sealText || buildSealText(hallName),
      coverPattern,
      coverTitleSlipStyle,
      fieldStyles,
    };
  }

  if (page.type === 'back_cover') {
    const coverStyle = normalizeCoverStyle(style);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];
    const effectiveThreadBound =
      book.layoutConfig.lineageStyle !== undefined
        ? !isModernPreset
        : palette.isThreadBound;
    return {
      kind: 'back_cover',
      coverStyle,
      palette,
      isThreadBound: effectiveThreadBound,
      isThreadBinding,
      spineSide: openDirection === 'right' ? 'left' : 'right',
      payload,
      eyebrow: (payload.eyebrow ?? '').trim(),
      custodyNote: (payload.custodyNote ?? '').trim(),
      sealText: (payload.sealText ?? '').trim(),
      coverPattern,
    };
  }

  const titleStyle = normalizeTitleStyle(style);
  const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
  const isModern = titleStyle === 'modern';

  if (page.type === 'title_page') {
    const junwang = (payload.junwang ?? '').trim();
    const hallName = (payload.hallName ?? '').trim();
    return {
      kind: 'title_page',
      titleStyle,
      visual,
      isModern,
      payload,
      junwang,
      hallName,
      eyebrowText: [junwang, hallName].filter(Boolean).join(isModern ? ' · ' : '·'),
      title: (payload.title ?? '').trim(),
      subtitle: (payload.subtitle ?? '').trim(),
      volumeNo: (payload.volumeNo ?? '').trim(),
      compilationDate: (payload.compilationDate ?? '').trim(),
      receiptNo: (payload.receiptNo ?? '').trim(),
      fieldStyles,
    };
  }

  const titleTypo = resolveFieldTypography('title.title', titleStyle, fieldStyles);
  return {
    kind: 'copyright',
    titleStyle,
    visual,
    isModern,
    payload,
    title: (payload.title ?? '').trim(),
    editor: (payload.editor ?? '').trim(),
    responsibleEditor: (payload.responsibleEditor ?? '').trim(),
    hallName: (payload.hallName ?? '').trim(),
    compilationDate: (payload.compilationDate ?? '').trim(),
    receiptNo: (payload.receiptNo ?? '').trim(),
    copyrightRows: payload.copyrightRows ?? [],
    qrSrc:
      book.layoutConfig.publishingMeta?.showCopyrightQr === false
        ? undefined
        : (sanitizeQrImageDataUrl(
            book.layoutConfig.publishingMeta?.copyrightQrImageUrl,
          ) ??
          sanitizeQrImageDataUrl(payload.qrImageDataUrl) ??
          BOOK_MINIPROGRAM_QR_DATA_URL),
    custodyNote: payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE,
    footerNote: payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER,
    titleFontFamily: titleTypo.fontFamily,
    titleFontWeight: titleTypo.fontFamily === 'qijic' || titleTypo.fontFamily === 'zhaohua' ? 400 : 600,
    fieldStyles,
  };
}

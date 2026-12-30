import {
  COVER_SPINE_LINE_X_RATIO,
  COVER_STITCH_HOLE_RATIOS,
  COVER_TITLE_SLIP_RATIOS,
} from '@yunpu/book-engine';
import type { CoreFrontMatterPayload } from '@yunpu/genealogy-core';
import type {
  BookFrontMatterStyle,
  BookRecord,
  BookWidgetInstance,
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

export {
  COVER_SPINE_LINE_X_RATIO,
  COVER_STITCH_HOLE_RATIOS,
  COVER_TITLE_SLIP_RATIOS,
};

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

export function isLightColor(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return r * 0.299 + g * 0.587 + b * 0.114 > 170;
}

export type FrontMatterBackground =
  | { kind: 'custom_image'; url: string; fallbackColor: string }
  | { kind: 'template_image'; url: string; fallbackColor: string }
  | {
      kind: 'cloth';
      color: string;
      pattern: CoverPatternId;
      isLight: boolean;
      patternInk: string;
    }
  | { kind: 'solid'; color: string; isLight: boolean };

export interface ModernFrontMatterPalette {
  ink: string;
  subInk: string;
  border: string;
}

export interface CoverInsideScene {
  kind: 'cover_inside' | 'back_cover_inside';
  payload: CoreFrontMatterPayload;
  background: FrontMatterBackground;
  customWidgets?: readonly BookWidgetInstance[];
}

export interface CoverScene {
  kind: 'cover';
  coverStyle: NormalizedCoverStyle;
  palette: CoverTemplatePalette;
  modernPalette: ModernFrontMatterPalette;
  background: FrontMatterBackground;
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
  customWidgets?: readonly BookWidgetInstance[];
}

export interface BackCoverScene {
  kind: 'back_cover';
  coverStyle: NormalizedCoverStyle;
  palette: CoverTemplatePalette;
  modernPalette: ModernFrontMatterPalette;
  custodyInk: string;
  background: FrontMatterBackground;
  isThreadBound: boolean;
  isThreadBinding: boolean;
  spineSide: 'left' | 'right';
  payload: CoreFrontMatterPayload;
  eyebrow: string;
  custodyNote: string;
  sealText: string;
  coverPattern: CoverPatternId;
  customWidgets?: readonly BookWidgetInstance[];
}

export interface TitlePageScene {
  kind: 'title_page';
  titleStyle: NormalizedTitleStyle;
  visual: TitleTemplateVisual;
  isModern: boolean;
  background: FrontMatterBackground;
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
  customWidgets?: readonly BookWidgetInstance[];
}

export interface CopyrightPageScene {
  kind: 'copyright';
  titleStyle: NormalizedTitleStyle;
  visual: TitleTemplateVisual;
  isModern: boolean;
  background: FrontMatterBackground;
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
  customWidgets?: readonly BookWidgetInstance[];
}

export type FrontMatterScene =
  | CoverScene
  | CoverInsideScene
  | BackCoverScene
  | TitlePageScene
  | CopyrightPageScene;

export type FrontMatterScenePageType = FrontMatterScene['kind'];

export function isFrontMatterScenePageType(
  type: CompiledPage['type'] | undefined,
): type is FrontMatterScenePageType {
  return (
    type === 'cover' ||
    type === 'cover_inside' ||
    type === 'title_page' ||
    type === 'copyright' ||
    type === 'back_cover_inside' ||
    type === 'back_cover'
  );
}

function resolveCoverModernPalette(
  isLight: boolean,
  coverTitleSlipStyle: CoverTitleSlipStyle,
): ModernFrontMatterPalette {
  const isGoldSlip = coverTitleSlipStyle === 'gold';
  return {
    ink: isLight
      ? isGoldSlip
        ? '#8C6209'
        : '#1F2933'
      : isGoldSlip
        ? '#F4DA6B'
        : '#FDFBF7',
    subInk: isLight
      ? '#52606D'
      : isGoldSlip
        ? 'rgba(244,218,107,0.9)'
        : 'rgba(253,251,247,0.82)',
    border: isLight
      ? isGoldSlip
        ? '#B38528'
        : 'rgba(31,41,51,0.65)'
      : isGoldSlip
        ? 'rgba(244,218,107,0.78)'
        : 'rgba(253,251,247,0.5)',
  };
}

function resolveBackCoverModernPalette(
  isLight: boolean,
  slipBg: string,
): ModernFrontMatterPalette {
  return {
    ink: isLight ? '#1F2933' : slipBg,
    subInk: isLight ? '#52606D' : 'rgba(250,245,235,0.82)',
    border: isLight ? 'rgba(31,41,51,0.75)' : 'rgba(244,218,107,0.55)',
  };
}

function resolveClothBackground(
  color: string,
  pattern: CoverPatternId,
  customBgUrl?: string,
): FrontMatterBackground {
  if (customBgUrl) {
    return { kind: 'custom_image', url: customBgUrl, fallbackColor: color };
  }
  const isLight = isLightColor(color);
  return {
    kind: 'cloth',
    color,
    pattern,
    isLight,
    patternInk: isLight ? '#1F2933' : '#FFFFFF',
  };
}

function resolvePaperBackground(
  fallbackColor: string,
  customBgUrl?: string,
  templateBgUrl?: string,
): FrontMatterBackground {
  if (customBgUrl) {
    return { kind: 'custom_image', url: customBgUrl, fallbackColor };
  }
  if (templateBgUrl) {
    return { kind: 'template_image', url: templateBgUrl, fallbackColor };
  }
  return {
    kind: 'solid',
    color: fallbackColor,
    isLight: isLightColor(fallbackColor),
  };
}

function resolveCopyrightQrSrc(
  book: BookRecord,
  candidate?: string,
  fallback?: string,
): string | undefined {
  const pub = book.layoutConfig.publishingMeta;
  if (pub?.showCopyrightQr === false) {
    return undefined;
  }
  return (
    sanitizeQrImageDataUrl(pub?.copyrightQrImageUrl) ??
    sanitizeQrImageDataUrl(candidate) ??
    sanitizeQrImageDataUrl(fallback)
  );
}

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

  if (!page.frontMatter) {
    return {
      payload: {
        ...fallbackPayload,
        qrImageDataUrl: resolveCopyrightQrSrc(
          book,
          fallbackPayload.qrImageDataUrl,
          qrImageDataUrl,
        ),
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
    qrImageDataUrl: resolveCopyrightQrSrc(
      book,
      raw.qrImageDataUrl !== undefined ? raw.qrImageDataUrl : qrImageDataUrl,
      fallbackPayload.qrImageDataUrl,
    ),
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

  if (page.type === 'cover_inside' || page.type === 'back_cover_inside') {
    const payload = page.frontMatter ?? { style: 'modern' };
    return {
      kind: page.type,
      payload,
      background: resolvePaperBackground(
        payload.backgroundColor || '#FFFFFF',
        payload.backgroundImageUrl,
      ),
      customWidgets:
        book.layoutConfig.publishingMeta?.customPageWidgets?.[page.type],
    };
  }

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
    const palette = resolveCoverTitleSlipPalette(
      COVER_PALETTE_BY_STYLE[coverStyle],
      coverTitleSlipStyle,
    );
    const isNoneCover = coverStyle === 'none';
    const effectiveCoverBg = payload.backgroundColor || palette.clothBg;
    const isLight = isLightColor(effectiveCoverBg);
    const effectiveThreadBound = isNoneCover
      ? false
      : book.layoutConfig.bindingStyle !== undefined
        ? isThreadBinding
        : palette.isThreadBound;
    const junwang = (payload.junwang ?? '').trim();
    const hallName = (payload.hallName ?? '').trim();
    const fallbackEyebrow =
      !junwang && !hallName ? (payload.eyebrow ?? '').trim() : '';
    const eyebrowText = [junwang, hallName]
      .filter(Boolean)
      .join(effectiveThreadBound ? '·' : ' · ');
    return {
      kind: 'cover',
      coverStyle,
      palette,
      modernPalette: resolveCoverModernPalette(isLight, coverTitleSlipStyle),
      background: isNoneCover
        ? resolvePaperBackground(effectiveCoverBg, payload.backgroundImageUrl)
        : resolveClothBackground(
            effectiveCoverBg,
            coverPattern,
            payload.backgroundImageUrl,
          ),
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
      customWidgets: book.layoutConfig.publishingMeta?.customPageWidgets?.cover,
    };
  }

  if (page.type === 'back_cover') {
    const coverStyle = normalizeCoverStyle(style);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];
    const isNoneBackCover = coverStyle === 'none';
    const effectiveBackBg = payload.backgroundColor || palette.clothBg;
    const isLight = isLightColor(effectiveBackBg);
    const effectiveThreadBound = isNoneBackCover
      ? false
      : book.layoutConfig.bindingStyle !== undefined
        ? isThreadBinding
        : palette.isThreadBound;
    return {
      kind: 'back_cover',
      coverStyle,
      palette,
      modernPalette: resolveBackCoverModernPalette(isLight, palette.slipBg),
      custodyInk: isLight ? '#1F2933' : palette.slipBg,
      background: isNoneBackCover
        ? resolvePaperBackground(effectiveBackBg, payload.backgroundImageUrl)
        : resolveClothBackground(
            effectiveBackBg,
            coverPattern,
            payload.backgroundImageUrl,
          ),
      isThreadBound: effectiveThreadBound,
      isThreadBinding,
      spineSide: openDirection === 'right' ? 'left' : 'right',
      payload,
      eyebrow: (payload.eyebrow ?? '').trim(),
      custodyNote: (payload.custodyNote ?? '').trim(),
      sealText: (payload.sealText ?? '').trim(),
      coverPattern,
      customWidgets:
        book.layoutConfig.publishingMeta?.customPageWidgets?.back_cover,
    };
  }

  const titleStyle = normalizeTitleStyle(style);
  const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
  const isModern = titleStyle === 'modern' || titleStyle === 'none';

  if (page.type === 'title_page') {
    const junwang = (payload.junwang ?? '').trim();
    const hallName = (payload.hallName ?? '').trim();
    return {
      kind: 'title_page',
      titleStyle,
      visual,
      isModern,
      background: resolvePaperBackground(
        payload.backgroundColor || visual.titlePaperBg,
        payload.backgroundImageUrl,
        payload.backgroundColor || isModern ? undefined : visual.bgImageUrl,
      ),
      payload,
      junwang,
      hallName,
      eyebrowText: [junwang, hallName]
        .filter(Boolean)
        .join(isModern ? ' · ' : '·'),
      title: (payload.title ?? '').trim(),
      subtitle: (payload.subtitle ?? '').trim(),
      volumeNo: (payload.volumeNo ?? '').trim(),
      compilationDate: (payload.compilationDate ?? '').trim(),
      receiptNo: (payload.receiptNo ?? '').trim(),
      fieldStyles,
      customWidgets:
        book.layoutConfig.publishingMeta?.customPageWidgets?.title_page,
    };
  }

  const titleTypo = resolveFieldTypography('title.title', titleStyle, fieldStyles);
  const editor = (payload.editor ?? '').trim();
  const receiptNo = (payload.receiptNo ?? '').trim();
  const rawRows = payload.copyrightRows ?? [];
  const copyrightRows =
    rawRows.length > 0
      ? rawRows
      : [
          ...(editor
            ? [{ key: 'editor', label: '编者', value: editor, fieldKey: 'title.editor' }]
            : []),
          ...(receiptNo
            ? [{ key: 'receiptNo', label: '领谱字号', value: receiptNo, fieldKey: 'title.archiveCode' }]
            : []),
        ];
  return {
    kind: 'copyright',
    titleStyle,
    visual,
    isModern,
    background: resolvePaperBackground(
      payload.backgroundColor || (isModern ? '#FFFFFF' : visual.copyrightPaperBg),
      payload.backgroundImageUrl,
    ),
    payload,
    title: (payload.title ?? '').trim(),
    editor,
    responsibleEditor: (payload.responsibleEditor ?? '').trim(),
    hallName: (payload.hallName ?? '').trim(),
    compilationDate: (payload.compilationDate ?? '').trim(),
    receiptNo,
    copyrightRows,
    qrSrc:
      resolveCopyrightQrSrc(book, payload.qrImageDataUrl) ??
      (book.layoutConfig.publishingMeta?.showCopyrightQr === false
        ? undefined
        : BOOK_MINIPROGRAM_QR_DATA_URL),
    custodyNote: payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE,
    footerNote: payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER,
    titleFontFamily: titleTypo.fontFamily,
    titleFontWeight:
      titleTypo.fontFamily === 'qijic' || titleTypo.fontFamily === 'zhaohua'
        ? 400
        : 600,
    fieldStyles,
    customWidgets:
      book.layoutConfig.publishingMeta?.customPageWidgets?.copyright,
  };
}

import {
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from '@yunpu/book-engine';
import {
  resolveCoverVisibilityFlags,
  type TitlePageVisibilityKey,
} from '@yunpu/shared';
import type {
  CoreFrontMatterCopyrightRow,
  CoreFrontMatterPayload,
} from '@yunpu/genealogy-core';
import type { BookRecord, CompiledPage } from '../types';
import {
  hasEnabledFixedPage,
  isFixedSubPageEnabled,
  resolveFixedLabel,
} from './bookCatalogNormalize';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './bookMiniProgramQr';
import {
  isCoverBgPresetToken,
  resolveCoverBgImageUrl,
} from './bookCoverBgPresets';
import {
  buildEyebrow,
  buildSealText,
  formatChineseYearMonth,
  normalizeCoverStyle,
  normalizeTitleStyle,
  sanitizeQrImageDataUrl,
  resolveCoverSubtitle,
  type CoverTitleSlipStyle,
  type NormalizedCoverStyle,
  type NormalizedTitleStyle,
} from './bookCover';

export type CoverFrontVisibilityKey =
  | 'showCoverBookName'
  | 'showCoverVolumeNo'
  | 'showCoverVolumeTitle'
  | 'showCoverCompilationDate'
  | 'showCoverEditionRound';

export const COVER_VISIBILITY_OPTIONS: ReadonlyArray<{
  key: CoverFrontVisibilityKey;
  label: string;
}> = [
  { key: 'showCoverBookName', label: '谱名' },
  { key: 'showCoverVolumeNo', label: '卷号' },
  { key: 'showCoverVolumeTitle', label: '卷名' },
  { key: 'showCoverCompilationDate', label: '编纂日期' },
  { key: 'showCoverEditionRound', label: '修次' },
];

export const TITLE_PAGE_VISIBILITY_OPTIONS: ReadonlyArray<{
  key: TitlePageVisibilityKey;
  label: string;
}> = [
  { key: 'showTitlePageBookName', label: '谱名' },
  { key: 'showTitlePageVolumeTitle', label: '卷名' },
  { key: 'showTitlePageVolumeNo', label: '卷号' },
  { key: 'showTitlePageJunwang', label: '郡望' },
  { key: 'showTitlePageHallName', label: '堂号' },
];

export type FrontMatterUnit = 'cover' | 'title';
export type FrontMatterPageType =
  | 'cover'
  | 'back_cover'
  | 'title_page'
  | 'copyright';

export type BlankLinerPageType =
  | 'cover_inside'
  | 'back_cover_inside'
  | 'blank_spacer';

export { FRONT_MATTER_COPYRIGHT_FOOTER, FRONT_MATTER_CUSTODY_NOTE };
export const FRONT_MATTER_RECEIPT_NO_BLANK = '____字第____号';

export interface BuildFrontMatterOptions {
  /** 仅在 book.hallName 未显式设置（undefined）时作为家族堂号兜底；若用户清空为 ""，保持隐藏 */
  resolvedHall?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
}

export interface FrontMatterBuildResult {
  coverStyle: NormalizedCoverStyle;
  titleStyle: NormalizedTitleStyle;
  showCoverPage: boolean;
  showTitlePage: boolean;
  /** 始终返回 2 页（封一 + 封四），供配置器并排预览 */
  coverSpread: [CompiledPage, CompiledPage];
  /** 始终返回 2 页（封二 + 封三），供配置器并排预览 */
  insideSpread: [CompiledPage, CompiledPage];
  /** 始终返回 2 页（扉页正面 + 扉页背面版权页），供配置器并排预览 */
  titleSpread: [CompiledPage, CompiledPage];
  /** 按开关过滤后的书首前置页（封面、封面内页、扉页正面、扉页背面） */
  frontPages: CompiledPage[];
  /** 按开关过滤后的书末页（封底内页、封底） */
  backPages: CompiledPage[];
  /** 封面视图独立切片固定 6 页（封面、封面内页、扉页正面、扉页版权、封底内页、封底） */
  fullFrontBackPages: CompiledPage[];
}

export function resolveFrontMatterStyle(
  book: BookRecord,
  unit: 'cover',
): NormalizedCoverStyle;
export function resolveFrontMatterStyle(
  book: BookRecord,
  unit: 'title',
): NormalizedTitleStyle;
export function resolveFrontMatterStyle(
  book: BookRecord,
  unit: FrontMatterUnit,
): NormalizedCoverStyle | NormalizedTitleStyle {
  const style = book.layoutConfig.publishingMeta?.pageTemplates?.[unit];
  if (unit === 'cover') {
    return normalizeCoverStyle(style);
  }
  return normalizeTitleStyle(style);
}

/**
 * 四页前置/封底页唯一真相源（ADR-0102 + ADR-0103）：
 * - 封面组：封面（封一） + 封底（封四）共享 `pageTemplates.cover`（3 套四眼线装 + 现代素雅）
 * - 扉页组：扉页正面 + 扉页背面（版权页）共享 `pageTemplates.title`（古籍雅韵 + 现代素雅）
 * - 严格遵守「输入框为空即不显示」（无复选框开关），绝不输出假默认占位。
 */
export function buildFrontMatterPages(
  book: BookRecord,
  options?: BuildFrontMatterOptions,
): FrontMatterBuildResult {
  const layout = book.layoutConfig;
  const pub = layout.publishingMeta;
  const coverStyle = resolveFrontMatterStyle(book, 'cover');
  const titleStyle = resolveFrontMatterStyle(book, 'title');
  const showCoverPage =
    pub?.showCoverPage !== false && hasEnabledFixedPage(book.sections, 'cover');
  const showTitlePage =
    pub?.showTitlePage !== false &&
    hasEnabledFixedPage(book.sections, 'title_page');
  const showBackCoverPage =
    pub?.showCoverPage !== false &&
    hasEnabledFixedPage(book.sections, 'back_cover');

  const bookName = (book.bookName ?? '').trim();
  const headerTitle = (book.headerName || bookName).trim();
  // 若 book.hallName 显式为空字符串（用户已清空），不回退到 resolvedHall，保证清空即隐藏
  const rawHall =
    book.hallName !== undefined ? book.hallName : (options?.resolvedHall ?? '');
  const hallName = (rawHall ?? '').trim();
  const junwang = (pub?.junwang ?? '').trim();
  const volumeNo = (book.volumeNo ?? '').trim();
  const volumeTitle = (pub?.volumeTitle ?? '').trim();
  const subtitle = resolveCoverSubtitle(pub, book.compilationDate);
  const editionRound = (pub?.editionRound ?? '').trim();
  const editor = (book.editor ?? '').trim();
  const responsibleEditor = (pub?.responsibleEditor ?? '').trim();
  const compilationDateRaw = (book.compilationDate ?? '').trim();
  const compilationDateText = formatChineseYearMonth(compilationDateRaw);
  const coverYearText =
    pub?.coverYear !== undefined
      ? pub.coverYear.trim()
      : compilationDateText;
  const eyebrow = buildEyebrow(junwang, hallName);
  const proseTypo = layout.proseTypography;
  const derivedFrontMatterFieldStyles = proseTypo
    ? {
        ...(proseTypo.h1?.fontFamily
          ? {
              'cover.title': { fontFamily: proseTypo.h1.fontFamily },
              'title.title': { fontFamily: proseTypo.h1.fontFamily },
            }
          : {}),
        ...(proseTypo.h2?.fontFamily
          ? {
              'cover.junwang': { fontFamily: proseTypo.h2.fontFamily },
              'cover.hall': { fontFamily: proseTypo.h2.fontFamily },
              'cover.volume': { fontFamily: proseTypo.h2.fontFamily },
              'title.junwang': { fontFamily: proseTypo.h2.fontFamily },
              'title.hall': { fontFamily: proseTypo.h2.fontFamily },
              'title.volume': { fontFamily: proseTypo.h2.fontFamily },
            }
          : {}),
        ...(proseTypo.h3?.fontFamily
          ? {
              'cover.subtitle': { fontFamily: proseTypo.h3.fontFamily },
              'title.subtitle': { fontFamily: proseTypo.h3.fontFamily },
            }
          : {}),
        ...(proseTypo.body?.fontFamily
          ? {
              'title.compilationDate': { fontFamily: proseTypo.body.fontFamily },
              'title.editor': { fontFamily: proseTypo.body.fontFamily },
              'title.responsibleEditor': { fontFamily: proseTypo.body.fontFamily },
              'title.archiveCode': { fontFamily: proseTypo.body.fontFamily },
            }
          : {}),
      }
    : {};
  const fieldStyles: NonNullable<CoreFrontMatterPayload['fieldStyles']> = {
    ...derivedFrontMatterFieldStyles,
  };
  if (pub?.fieldStyles) {
    for (const [key, override] of Object.entries(pub.fieldStyles)) {
      if (!override) continue;
      fieldStyles[key] = {
        ...(fieldStyles[key] ?? {}),
        ...override,
      };
    }
  }
  const coverPattern = pub?.coverPattern ?? layout.coverPattern ?? 'none';
  const coverTitleSlipStyle: CoverTitleSlipStyle =
    pub?.coverTitleSlipStyle ?? layout.coverTitleSlipStyle ?? 'white';
  const resolveBgUrl = (key: 'cover' | 'cover_inside' | 'back_cover_inside' | 'back_cover' | 'title_page' | 'copyright') => {
    const mode = pub?.customPageBgModes?.[key] ?? 'default';
    const raw = (pub?.customPageImages?.[key] ?? '').trim();
    if (!raw) return undefined;
    if (mode !== 'custom' && !isCoverBgPresetToken(raw)) return undefined;
    return resolveCoverBgImageUrl(raw);
  };
  const coverBgUrl = resolveBgUrl('cover');
  const coverInsideBgUrl = resolveBgUrl('cover_inside');
  const backCoverInsideBgUrl = resolveBgUrl('back_cover_inside');
  const backCoverBgUrl = resolveBgUrl('back_cover');
  const titlePageBgUrl = resolveBgUrl('title_page');
  const copyrightBgUrl = resolveBgUrl('copyright');
  const resolveBgColor = (
    key: 'cover' | 'cover_inside' | 'back_cover_inside' | 'back_cover' | 'title_page' | 'copyright',
  ) => {
    const raw = (pub?.customPageBackgroundColors?.[key] ?? '').trim();
    return raw || undefined;
  };
  const resolvePageDir = (
    key: 'cover' | 'cover_inside' | 'back_cover_inside' | 'back_cover' | 'title_page' | 'copyright',
  ) => pub?.customPageDirections?.[key];
  const coverBgColor = resolveBgColor('cover');
  const coverInsideBgColor = resolveBgColor('cover_inside');
  const backCoverInsideBgColor = resolveBgColor('back_cover_inside');
  const backCoverBgColor = resolveBgColor('back_cover');
  const titlePageBgColor = resolveBgColor('title_page');
  const copyrightBgColor = resolveBgColor('copyright');
  const coverDir = resolvePageDir('cover');
  const coverInsideDir = resolvePageDir('cover_inside');
  const backCoverInsideDir = resolvePageDir('back_cover_inside');
  const backCoverDir = resolvePageDir('back_cover');
  const titlePageDir = resolvePageDir('title_page');
  const copyrightDir = resolvePageDir('copyright');

  // 封面显隐开关（复用家族级 SSOT 解析入口，默认全部开启，关闭即隐藏）
  const {
    showCoverHallName,
    showCoverVolume,
    showCoverEditor,
    showCoverCompilationDate,
  } = resolveCoverVisibilityFlags(layout, pub);
  const showCoverJunwang =
    layout.showCoverJunwang ?? pub?.showCoverJunwang ?? true;
  const showCoverBookName =
    layout.showCoverBookName ?? pub?.showCoverBookName ?? true;
  const showCoverVolumeNo =
    layout.showCoverVolumeNo ?? pub?.showCoverVolumeNo ?? showCoverVolume;
  const showCoverVolumeTitle =
    layout.showCoverVolumeTitle ?? pub?.showCoverVolumeTitle ?? showCoverVolume;
  const showCoverEditionRound =
    layout.showCoverEditionRound ?? pub?.showCoverEditionRound ?? true;

  const coverBookName = showCoverBookName ? bookName : '';
  const coverJunwang = showCoverJunwang ? junwang : '';
  const coverHallName = showCoverHallName ? hallName : '';
  const coverEyebrow = buildEyebrow(coverJunwang, coverHallName);
  const coverVolumeNo = showCoverVolumeNo ? volumeNo : '';
  const coverVolumeTitle = showCoverVolumeTitle ? volumeTitle : '';
  const coverVolumeDisplay = [coverVolumeNo, coverVolumeTitle].filter(Boolean).join('·');
  const coverEditor = showCoverEditor ? editor : '';
  const coverCompilationDate = showCoverCompilationDate
    ? coverYearText
    : '';
  const coverEditionRound = showCoverEditionRound ? editionRound : '';
  const coverSubtitleDisplay = [coverCompilationDate, coverEditionRound]
    .filter(Boolean)
    .join('·');
  const coverSealText = buildSealText(coverHallName);

  // 1. 封面（封一）：标题、副标题、郡望、堂号、卷号、编纂单位、成谱日期（空或开关关闭即不显示）
  const coverPayload: CoreFrontMatterPayload = {
    style: coverStyle,
    eyebrow: coverEyebrow || undefined,
    junwang: coverJunwang || undefined,
    hallName: coverHallName || undefined,
    title: coverBookName || undefined,
    subtitle: coverSubtitleDisplay || undefined,
    volumeNo: coverVolumeDisplay || undefined,
    volumeTitle: coverVolumeTitle || undefined,
    backgroundColor: coverBgColor,
    backgroundImageUrl: coverBgUrl,
    direction: coverDir,
    editor: coverEditor || undefined,
    compilationDate: coverCompilationDate || undefined,
    sealText: coverSealText,
    coverPattern,
    coverTitleSlipStyle,
    fieldStyles,
    visibleFields: [
      ...(coverBookName ? ['cover.title'] : []),
      ...(coverSubtitleDisplay ? ['cover.subtitle'] : []),
      ...(coverJunwang ? ['cover.junwang'] : []),
      ...(coverHallName ? ['cover.hall'] : []),
      ...(coverVolumeDisplay ? ['cover.volume'] : []),
      ...(coverEditor ? ['cover.editor'] : []),
      ...(coverCompilationDate ? ['cover.compilationDate'] : []),
    ],
  };

  const coverPage: CompiledPage = {
    pageNo: 1,
    type: 'cover',
    sectionCode: 'cover',
    headerTitle,
    eyebrowTitle: coverEyebrow,
    hallName: coverHallName,
    title: bookName,
    pageTemplate: coverStyle,
    frontMatter: coverPayload,
  };

  // 2. 封底（封四）：双字段控制保管语（开关 + 文本，现代默认开、欧/苏默认关），堂号印章仅在开启且有堂号时显示（ADR-0162）
  const isModernPreset = layout.lineageStyle === 'modern_double';
  const showBackCoverCustodyNote =
    layout.showBackCoverCustodyNote ??
    pub?.showBackCoverCustodyNote ??
    (pub?.summary !== undefined ? Boolean(pub.summary.trim()) : isModernPreset);
  const resolvedCustodyNote = showBackCoverCustodyNote
    ? pub?.summary !== undefined
      ? pub.summary.trim() || undefined
      : FRONT_MATTER_CUSTODY_NOTE
    : undefined;
  const showBackCoverSeal =
    layout.showBackCoverSeal ?? pub?.showBackCoverSeal ?? false;
  const backSealText =
    showBackCoverSeal && hallName ? buildSealText(hallName) : undefined;
  const showBackCoverJunwang =
    layout.showBackCoverJunwang ?? pub?.showBackCoverJunwang ?? isModernPreset;
  const showBackCoverHallName =
    layout.showBackCoverHallName ?? pub?.showBackCoverHallName ?? isModernPreset;
  const backEyebrow = [
    showBackCoverJunwang ? junwang : '',
    showBackCoverHallName ? hallName : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const backPayload: CoreFrontMatterPayload = {
    style: coverStyle,
    eyebrow: backEyebrow || undefined,
    custodyNote: resolvedCustodyNote,
    sealText: backSealText,
    coverPattern,
    coverTitleSlipStyle,
    backgroundColor: backCoverBgColor,
    backgroundImageUrl: backCoverBgUrl,
    direction: backCoverDir,
    visibleFields: [
      ...(resolvedCustodyNote ? ['back.custodyNote'] : []),
      ...(backSealText ? ['back.seal'] : []),
    ],
  };

  const backCoverPage: CompiledPage = {
    pageNo: 2,
    type: 'back_cover',
    sectionCode: 'back_cover',
    headerTitle,
    eyebrowTitle: eyebrow,
    hallName,
    title: '封底',
    pageTemplate: coverStyle,
    frontMatter: backPayload,
  };

  const receiptNoMode = pub?.receiptNoMode ?? 'hidden';
  const rawArchiveCode = pub?.archiveCode?.trim();
  const receiptNoText = rawArchiveCode
    ? rawArchiveCode
    : pub?.archiveCode === undefined && receiptNoMode === 'blank'
      ? FRONT_MATTER_RECEIPT_NO_BLANK
      : undefined;

  // 3. 扉页正面：受独立显隐开关控制（缺省全开，兼容历史快照）+ 编撰日期（原样展示，空则隐藏）+ 领谱字号（空则隐藏）
  const showTitlePageBookName =
    layout.showTitlePageBookName ?? pub?.showTitlePageBookName ?? true;
  const showTitlePageVolumeTitle =
    layout.showTitlePageVolumeTitle ?? pub?.showTitlePageVolumeTitle ?? true;
  const showTitlePageVolumeNo =
    layout.showTitlePageVolumeNo ?? pub?.showTitlePageVolumeNo ?? true;
  const showTitlePageJunwang =
    layout.showTitlePageJunwang ?? pub?.showTitlePageJunwang ?? true;
  const showTitlePageHallName =
    layout.showTitlePageHallName ?? pub?.showTitlePageHallName ?? true;

  const titleBookName = showTitlePageBookName ? bookName : '';
  const titleJunwang = showTitlePageJunwang ? junwang : '';
  const titleHallName = showTitlePageHallName ? hallName : '';
  const titleEyebrow = buildEyebrow(titleJunwang, titleHallName);
  const titleVolumeNo = showTitlePageVolumeNo ? volumeNo : '';
  const titleVolumeTitle = showTitlePageVolumeTitle ? volumeTitle : '';
  const titleVolumeDisplay = [titleVolumeNo, titleVolumeTitle]
    .filter(Boolean)
    .join('·');

  const titlePayload: CoreFrontMatterPayload = {
    style: titleStyle,
    eyebrow: titleEyebrow || undefined,
    junwang: titleJunwang || undefined,
    hallName: titleHallName || undefined,
    title: titleBookName || undefined,
    subtitle: subtitle || undefined,
    volumeNo: titleVolumeDisplay || undefined,
    volumeTitle: titleVolumeTitle || undefined,
    compilationDate: compilationDateRaw || undefined,
    receiptNo: receiptNoText,
    backgroundColor: titlePageBgColor,
    backgroundImageUrl: titlePageBgUrl,
    direction: titlePageDir,
    fieldStyles,
    visibleFields: [
      ...(titleBookName ? ['title.title'] : []),
      ...(subtitle ? ['title.subtitle'] : []),
      ...(titleJunwang ? ['title.junwang'] : []),
      ...(titleHallName ? ['title.hall'] : []),
      ...(titleVolumeDisplay ? ['title.volume'] : []),
      ...(compilationDateRaw ? ['title.compilationDate'] : []),
      ...(receiptNoText ? ['title.archiveCode'] : []),
    ],
  };

  const titlePage: CompiledPage = {
    pageNo: showCoverPage ? 2 : 1,
    type: 'title_page',
    sectionCode: 'title_page',
    headerTitle,
    eyebrowTitle: '扉页',
    hallName,
    title: bookName,
    pageTemplate: titleStyle,
    frontMatter: titlePayload,
  };

  // 4. 扉页背面（版权页）：谱名、编纂单位/主编、印制日期、开本、印张、印数 + 领谱字号 + 小程序码
  const publisher = (pub?.publisher ?? '').trim();
  const issueDate = (pub?.issueDate ?? '').trim();
  const bookFormat = (pub?.bookFormat ?? '').trim();
  const printSheets = (pub?.printSheets ?? '').trim();
  const printRun = (pub?.printRun ?? '').trim();
  const copyrightRows: CoreFrontMatterCopyrightRow[] = [];
  const unifiedEditor = editor || publisher || responsibleEditor;
  if (unifiedEditor) {
    copyrightRows.push({
      key: 'editor',
      label: '编者',
      value: unifiedEditor,
      fieldKey: 'title.editor',
    });
  }
  if (issueDate) {
    copyrightRows.push({
      key: 'issueDate',
      label: '出版时间',
      value: issueDate,
      fieldKey: 'copyright.issueDate',
    });
  }
  if (bookFormat) {
    copyrightRows.push({
      key: 'bookFormat',
      label: '开本',
      value: bookFormat,
      fieldKey: 'copyright.bookFormat',
    });
  }
  if (printSheets) {
    copyrightRows.push({
      key: 'printSheets',
      label: '页码',
      value: printSheets,
      fieldKey: 'copyright.printSheets',
    });
  }
  if (printRun) {
    copyrightRows.push({
      key: 'printRun',
      label: '印数',
      value: printRun,
      fieldKey: 'copyright.printRun',
    });
  }

  if (receiptNoText) {
    copyrightRows.push({
      key: 'receiptNo',
      label: '领谱字号',
      value: receiptNoText,
      fieldKey: 'title.archiveCode',
    });
  }

  const copyrightPayload: CoreFrontMatterPayload = {
    style: titleStyle,
    title: bookName || undefined,
    publisher: publisher || undefined,
    editor: editor || undefined,
    responsibleEditor: responsibleEditor || undefined,
    compilationDate: compilationDateText || undefined,
    receiptNo: receiptNoText,
    qrImageDataUrl: pub?.showCopyrightQr === false ? undefined : (sanitizeQrImageDataUrl(pub?.copyrightQrImageUrl) ?? options?.qrImageDataUrl ?? BOOK_MINIPROGRAM_QR_DATA_URL),
    qrUrl: options?.qrUrl,
    copyrightRows,
    footerNote: FRONT_MATTER_COPYRIGHT_FOOTER,
    backgroundColor: copyrightBgColor,
    backgroundImageUrl: copyrightBgUrl,
    direction: copyrightDir,
    fieldStyles,
    visibleFields: [
      ...(bookName ? ['title.title'] : []),
      ...(editor ? ['title.editor'] : []),
      ...(responsibleEditor ? ['title.responsibleEditor'] : []),
      ...(receiptNoText ? ['title.archiveCode'] : []),
    ],
  };

  const copyrightPage: CompiledPage = {
    pageNo: (showCoverPage ? 2 : 1) + 1,
    type: 'copyright',
    sectionCode: 'copyright',
    headerTitle,
    eyebrowTitle: '牌记',
    hallName,
    title: '牌记',
    pageTemplate: titleStyle,
    frontMatter: copyrightPayload,
  };

  // 封二与封三：默认纯素净空白内衬页，填写内容后居中留白排版（ADR-0135 / ADR-0165）
  const coverInsidePage: CompiledPage = {
    pageNo: 2,
    type: 'cover_inside',
    sectionCode: 'cover_inside',
    headerTitle,
    eyebrowTitle: '',
    hallName,
    title: '封二',
    ...(coverInsideBgUrl || coverInsideBgColor || coverInsideDir
      ? {
          frontMatter: {
            style: coverStyle,
            backgroundColor: coverInsideBgColor,
            backgroundImageUrl: coverInsideBgUrl,
            direction: coverInsideDir,
          },
        }
      : {}),
  };

  const backCoverInsidePage: CompiledPage = {
    pageNo: 5,
    type: 'back_cover_inside',
    sectionCode: 'back_cover_inside',
    headerTitle,
    eyebrowTitle: '',
    hallName,
    title: '封三',
    ...(backCoverInsideBgUrl || backCoverInsideBgColor || backCoverInsideDir
      ? {
          frontMatter: {
            style: coverStyle,
            backgroundColor: backCoverInsideBgColor,
            backgroundImageUrl: backCoverInsideBgUrl,
            direction: backCoverInsideDir,
          },
        }
      : {}),
  };

  const frontPages: CompiledPage[] = [];
  if (showCoverPage) {
    if (isFixedSubPageEnabled(book.sections, 'cover')) {
      frontPages.push(coverPage);
    }
    if (isFixedSubPageEnabled(book.sections, 'cover_inside')) {
      frontPages.push({
        ...coverInsidePage,
        title: resolveFixedLabel(book.sections, 'cover_inside', '封二'),
      });
    }
  }
  if (showTitlePage) {
    if (isFixedSubPageEnabled(book.sections, 'title_page')) {
      frontPages.push(titlePage);
    }
    if (isFixedSubPageEnabled(book.sections, 'copyright')) {
      frontPages.push(copyrightPage);
    }
  }
  const backPages: CompiledPage[] = [];
  if (showBackCoverPage) {
    if (isFixedSubPageEnabled(book.sections, 'back_cover_inside')) {
      backPages.push({
        ...backCoverInsidePage,
        title: resolveFixedLabel(book.sections, 'back_cover_inside', '封三'),
      });
    }
    if (isFixedSubPageEnabled(book.sections, 'back_cover')) {
      backPages.push(backCoverPage);
    }
  }
  const fullFrontBackPages: CompiledPage[] = [
    { ...coverPage, pageNo: 1 },
    { ...coverInsidePage, pageNo: 2 },
    { ...titlePage, pageNo: 3 },
    { ...copyrightPage, pageNo: 4 },
    { ...backCoverInsidePage, pageNo: 5 },
    { ...backCoverPage, pageNo: 6 },
  ];

  return {
    coverStyle,
    titleStyle,
    showCoverPage,
    showTitlePage,
    coverSpread: [coverPage, backCoverPage],
    insideSpread: [coverInsidePage, backCoverInsidePage],
    titleSpread: [titlePage, copyrightPage],
    frontPages,
    backPages,
    fullFrontBackPages,
  };
}

export function isFrontMatterPageType(
  type: string | undefined,
): type is FrontMatterPageType {
  return (
    type === 'cover' ||
    type === 'back_cover' ||
    type === 'title_page' ||
    type === 'copyright'
  );
}

export function isBlankLinerPageType(
  type: string | undefined,
): type is BlankLinerPageType {
  return (
    type === 'cover_inside' ||
    type === 'back_cover_inside' ||
    type === 'blank_spacer'
  );
}

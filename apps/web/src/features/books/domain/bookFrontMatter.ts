import type {
  CoreFrontMatterCopyrightRow,
  CoreFrontMatterPayload,
} from '@yunpu/genealogy-core';
import type { BookFrontMatterStyle, BookRecord, CompiledPage } from '../types';
import {
  buildEyebrow,
  buildSubtitle,
  formatDateWithGanzhi,
  isFieldHidden,
  parseLegacyEditionRound,
} from './bookCover';

export type FrontMatterUnit = 'cover' | 'title';

export const FRONT_MATTER_CUSTODY_NOTE = '珍贵族谱 · 妥为珍藏';
export const FRONT_MATTER_COPYRIGHT_FOOTER = '内部资料 · 免费赠阅';

export interface FrontMatterBuildResult {
  coverStyle: BookFrontMatterStyle;
  titleStyle: BookFrontMatterStyle;
  showCoverPage: boolean;
  showTitlePage: boolean;
  /** 始终返回 2 页（封面 + 封底），供配置器并排预览 */
  coverSpread: [CompiledPage, CompiledPage];
  /** 始终返回 2 页（扉页正面 + 扉页背面版权/牌记），供配置器并排预览 */
  titleSpread: [CompiledPage, CompiledPage];
  /** 按开关过滤后的书首前置页（封面、扉页正面、扉页背面） */
  frontPages: CompiledPage[];
  /** 按开关过滤后的书末页（封底） */
  backPages: CompiledPage[];
}

export function resolveFrontMatterStyle(
  book: BookRecord,
  unit: FrontMatterUnit,
): BookFrontMatterStyle {
  const style = book.layoutConfig.publishingMeta?.pageTemplates?.[unit];
  return style === 'modern' ? 'modern' : 'traditional';
}

/**
 * 四页前置/封底页唯一真相源（ADR-0102）：
 * - 封面组：封面（封一） + 封底（封四）共享 `pageTemplates.cover`
 * - 扉页组：扉页正面 + 扉页背面（版权/牌记）共享 `pageTemplates.title`
 * 严格遵守「空不显示、关了不显示」，绝不输出 `—`、`宗亲堂`、`家族正谱`、`家族编委会`。
 */
export function buildFrontMatterPages(
  book: BookRecord,
  options?: { resolvedHall?: string },
): FrontMatterBuildResult {
  const layout = book.layoutConfig;
  const pub = layout.publishingMeta;
  const hidden = pub?.hiddenFields;
  const coverStyle = resolveFrontMatterStyle(book, 'cover');
  const titleStyle = resolveFrontMatterStyle(book, 'title');
  const showCoverPage = pub?.showCoverPage !== false;
  const showTitlePage = pub?.showTitlePage !== false;

  const bookName = (book.bookName ?? '').trim();
  const headerTitle = (book.headerName || bookName).trim();
  const hallName = (options?.resolvedHall ?? book.hallName ?? '').trim();
  const junwang = (pub?.junwang ?? '').trim();
  const volumeNo = (book.volumeNo ?? '').trim();
  const compilationDateRaw = (book.compilationDate ?? '').trim();
  const issueDateRaw = (pub?.issueDate ?? '').trim();
  const publisher = (pub?.publisher ?? '').trim();
  const editor = (book.editor ?? '').trim();
  const responsibleEditor = (pub?.responsibleEditor ?? '').trim();
  const editorialBoard = (pub?.editorialBoard ?? '').trim();
  const summary = (pub?.summary ?? '').trim();
  const archiveCode = (pub?.archiveCode ?? '').trim();

  const legacyEdition =
    pub?.editionNo == null && !pub?.subtitleOverride && pub?.editionRound
      ? parseLegacyEditionRound(pub.editionRound)
      : {};
  const effectiveEditionNo = pub?.editionNo ?? legacyEdition.editionNo;
  const effectiveSubtitleOverride =
    pub?.subtitleOverride ?? legacyEdition.subtitleOverride;

  // 1. 封面（封一）
  const coverShowJunwang = !isFieldHidden(hidden, 'cover.junwang', layout);
  const coverShowHall = !isFieldHidden(hidden, 'cover.hall', layout);
  const coverShowAncestorLine = !isFieldHidden(hidden, 'cover.ancestorLine');
  const coverShowEditionNo = !isFieldHidden(hidden, 'cover.editionNo');
  const coverShowVolume = !isFieldHidden(hidden, 'cover.volume', layout);

  const coverEyebrow = buildEyebrow(junwang, hallName, {
    showJunwang: coverShowJunwang,
    showHall: coverShowHall,
  });
  const coverSubtitle = buildSubtitle({
    ancestorLine: pub?.ancestorLine,
    editionNo: effectiveEditionNo,
    date: compilationDateRaw,
    subtitleOverride: effectiveSubtitleOverride,
    showAncestorLine: coverShowAncestorLine,
    showEditionNo: coverShowEditionNo,
  });
  const coverVolume = coverShowVolume ? volumeNo : '';

  const coverPayload: CoreFrontMatterPayload = {
    style: coverStyle,
    eyebrow: coverEyebrow || undefined,
    title: bookName,
    subtitle: coverSubtitle || undefined,
    volumeNo: coverVolume || undefined,
    visibleFields: [
      'bookName',
      ...(coverShowJunwang && junwang ? ['cover.junwang'] : []),
      ...(coverShowHall && hallName ? ['cover.hall'] : []),
      ...(coverShowAncestorLine && pub?.ancestorLine?.trim()
        ? ['cover.ancestorLine']
        : []),
      ...(coverShowEditionNo && effectiveEditionNo ? ['cover.editionNo'] : []),
      ...(coverVolume ? ['cover.volume'] : []),
    ],
  };

  const coverPage: CompiledPage = {
    pageNo: 1,
    type: 'cover',
    sectionCode: 'cover',
    headerTitle,
    eyebrowTitle: coverEyebrow,
    hallName: coverShowHall ? hallName : '',
    title: bookName,
    pageTemplate: coverStyle,
    frontMatter: coverPayload,
  };

  // 2. 封底（封四）
  const backShowSummary = !isFieldHidden(hidden, 'back.summary');
  const backShowArchiveCode = !isFieldHidden(hidden, 'back.archiveCode');
  const backEyebrow = buildEyebrow(junwang, hallName, {
    showJunwang: coverShowJunwang,
    showHall: coverShowHall,
  });

  const backPayload: CoreFrontMatterPayload = {
    style: coverStyle,
    eyebrow: backEyebrow || undefined,
    summary: backShowSummary && summary ? summary : undefined,
    custodyNote: FRONT_MATTER_CUSTODY_NOTE,
    archiveCode: backShowArchiveCode && archiveCode ? archiveCode : undefined,
    visibleFields: [
      ...(backShowSummary && summary ? ['back.summary'] : []),
      ...(backShowArchiveCode && archiveCode ? ['back.archiveCode'] : []),
    ],
  };

  const backCoverPage: CompiledPage = {
    pageNo: 2,
    type: 'back_cover',
    sectionCode: 'back_cover',
    headerTitle,
    eyebrowTitle: backEyebrow,
    hallName: coverShowHall ? hallName : '',
    title: '封底',
    pageTemplate: coverStyle,
    frontMatter: backPayload,
  };

  // 3. 扉页正面
  const titleShowAncestorLine = !isFieldHidden(hidden, 'title.ancestorLine');
  const titleShowEditionNo = !isFieldHidden(hidden, 'title.editionNo');
  const titleShowPublisher = !isFieldHidden(hidden, 'title.publisher');
  const titleShowDate = !isFieldHidden(hidden, 'title.compilationDate');

  const titleEyebrow = buildEyebrow(junwang, hallName);
  const titleSubtitle = buildSubtitle({
    ancestorLine: pub?.ancestorLine,
    editionNo: effectiveEditionNo,
    date: compilationDateRaw,
    subtitleOverride: effectiveSubtitleOverride,
    showAncestorLine: titleShowAncestorLine,
    showEditionNo: titleShowEditionNo,
  });
  const titleDateText = titleShowDate
    ? formatDateWithGanzhi(compilationDateRaw)
    : '';

  const titlePayload: CoreFrontMatterPayload = {
    style: titleStyle,
    eyebrow: titleEyebrow || undefined,
    title: bookName,
    subtitle: titleSubtitle || undefined,
    publisher: titleShowPublisher && publisher ? publisher : undefined,
    compilationDate: titleDateText || undefined,
    visibleFields: [
      'bookName',
      ...(titleShowAncestorLine && pub?.ancestorLine?.trim()
        ? ['title.ancestorLine']
        : []),
      ...(titleShowEditionNo && effectiveEditionNo ? ['title.editionNo'] : []),
      ...(titleShowPublisher && publisher ? ['title.publisher'] : []),
      ...(titleDateText ? ['title.compilationDate'] : []),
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

  // 4. 扉页背面（版权 / 牌记）
  const copyShowEditor = !isFieldHidden(hidden, 'copyright.editor');
  const copyShowResponsibleEditor = !isFieldHidden(
    hidden,
    'copyright.responsibleEditor',
  );
  const copyShowBoard = !isFieldHidden(hidden, 'copyright.editorialBoard');
  const copyShowCompilationDate = !isFieldHidden(
    hidden,
    'copyright.compilationDate',
  );
  const copyShowIssueDate = !isFieldHidden(hidden, 'copyright.issueDate');
  const copyShowArchiveCode = !isFieldHidden(hidden, 'copyright.archiveCode');

  const copyrightRows: CoreFrontMatterCopyrightRow[] = [];
  if (bookName) {
    copyrightRows.push({
      key: 'bookName',
      label: '谱书名称',
      value: `《${bookName}》`,
      fieldKey: 'bookName',
    });
  }
  if (titleSubtitle) {
    copyrightRows.push({
      key: 'subtitle',
      label: '副题',
      value: titleSubtitle,
      fieldKey: 'title.ancestorLine',
    });
  }
  if (titleShowPublisher && publisher) {
    copyrightRows.push({
      key: 'publisher',
      label: '编纂单位',
      value: publisher,
      fieldKey: 'title.publisher',
    });
  }
  if (copyShowEditor && editor) {
    copyrightRows.push({
      key: 'editor',
      label: '主编',
      value: editor,
      fieldKey: 'copyright.editor',
    });
  }
  if (copyShowResponsibleEditor && responsibleEditor) {
    copyrightRows.push({
      key: 'responsibleEditor',
      label: '责任编辑',
      value: responsibleEditor,
      fieldKey: 'copyright.responsibleEditor',
    });
  }
  if (copyShowBoard && editorialBoard) {
    copyrightRows.push({
      key: 'editorialBoard',
      label: '编委会',
      value: editorialBoard,
      fieldKey: 'copyright.editorialBoard',
      multiline: true,
    });
  }
  const formattedCompDate = copyShowCompilationDate
    ? formatDateWithGanzhi(compilationDateRaw)
    : '';
  if (formattedCompDate) {
    copyrightRows.push({
      key: 'compilationDate',
      label: '成谱日期',
      value: formattedCompDate,
      fieldKey: 'copyright.compilationDate',
    });
  }
  // 颁谱日期与成谱日期相同时只印一次
  const normalizedIssue = issueDateRaw || '';
  if (
    copyShowIssueDate &&
    normalizedIssue &&
    normalizedIssue !== compilationDateRaw
  ) {
    const formattedIssue = formatDateWithGanzhi(normalizedIssue);
    if (formattedIssue) {
      copyrightRows.push({
        key: 'issueDate',
        label: '颁谱日期',
        value: formattedIssue,
        fieldKey: 'copyright.issueDate',
      });
    }
  }
  if (copyShowArchiveCode && archiveCode) {
    copyrightRows.push({
      key: 'archiveCode',
      label: '存档编号',
      value: archiveCode,
      fieldKey: 'copyright.archiveCode',
    });
  }

  const copyrightPayload: CoreFrontMatterPayload = {
    style: titleStyle,
    copyrightRows,
    footerNote: FRONT_MATTER_COPYRIGHT_FOOTER,
    visibleFields: copyrightRows
      .map((r) => r.fieldKey)
      .filter((k): k is string => Boolean(k)),
  };

  const copyrightPage: CompiledPage = {
    pageNo: (showCoverPage ? 2 : 1) + 1,
    type: 'copyright',
    sectionCode: 'copyright',
    headerTitle,
    eyebrowTitle: '版权',
    hallName,
    title: '版权页',
    pageTemplate: titleStyle,
    frontMatter: copyrightPayload,
  };

  const frontPages: CompiledPage[] = [];
  if (showCoverPage) frontPages.push(coverPage);
  if (showTitlePage) frontPages.push(titlePage, copyrightPage);
  const backPages: CompiledPage[] = showCoverPage ? [backCoverPage] : [];

  return {
    coverStyle,
    titleStyle,
    showCoverPage,
    showTitlePage,
    coverSpread: [coverPage, backCoverPage],
    titleSpread: [titlePage, copyrightPage],
    frontPages,
    backPages,
  };
}

export type FrontMatterPageType =
  | 'cover'
  | 'back_cover'
  | 'title_page'
  | 'copyright';

export function isFrontMatterPageType(
  type: CompiledPage['type'],
): type is FrontMatterPageType {
  return (
    type === 'cover' ||
    type === 'back_cover' ||
    type === 'title_page' ||
    type === 'copyright'
  );
}

import {
  type CoreFrontMatterPayload,
  normalizeCompiledPage,
} from '@yunpu/genealogy-core';
import {
  escapeProofHtml,
  formatBanxinText,
  formatPageNumberLabel,
  getPublicationFontStack,
  getTraditionalBanxinCss,
  renderTraditionalBanxinRailHtml,
} from '@/lib/banxinTypography';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from './domain/bookFrontMatter';
import type { BookEdition, BookRecord, CompiledPage } from './types';

const PROOF_TREE_INDENT_STEP_PX = 18;

const FRONT_MATTER_TYPES = new Set<CompiledPage['type']>([
  'cover',
  'title_page',
  'copyright',
  'back_cover',
]);

function renderFrontMatterProofHtml(
  page: CompiledPage,
  book: BookRecord,
  fallbackMap: Record<'cover' | 'back_cover' | 'title_page' | 'copyright', CompiledPage>,
): string {
  const fallbackPage =
    fallbackMap[page.type as 'cover' | 'back_cover' | 'title_page' | 'copyright'];
  const payload: CoreFrontMatterPayload =
    page.frontMatter ?? fallbackPage?.frontMatter ?? { style: 'traditional' };
  const style = page.pageTemplate ?? payload.style ?? 'traditional';
  const isTraditional = style === 'traditional';
  const styleClass = isTraditional ? 'fm-traditional' : 'fm-modern';

  if (page.type === 'cover') {
    const eyebrowHtml = payload.eyebrow
      ? `<div class="fm-eyebrow">${escapeProofHtml(payload.eyebrow)}</div>`
      : '<div class="fm-eyebrow"></div>';
    const titleHtml = `<h1 class="fm-title">${escapeProofHtml(payload.title || book.bookName)}</h1>`;
    const subtitleHtml = payload.subtitle
      ? `<p class="fm-subtitle">${escapeProofHtml(payload.subtitle)}</p>`
      : '';
    const volumeHtml = payload.volumeNo
      ? `<div class="fm-volume">${escapeProofHtml(payload.volumeNo)}</div>`
      : '<div class="fm-volume"></div>';
    return `<section class="book-page fm-page ${styleClass}" data-front-matter-type="cover">
      <div class="fm-frame">
        ${eyebrowHtml}
        <div class="fm-center">${titleHtml}${subtitleHtml}</div>
        ${volumeHtml}
      </div>
    </section>`;
  }

  if (page.type === 'back_cover') {
    const eyebrowHtml = payload.eyebrow
      ? `<div class="fm-eyebrow">${escapeProofHtml(payload.eyebrow)}</div>`
      : '<div class="fm-eyebrow"></div>';
    const summaryHtml = payload.summary
      ? `<p class="fm-summary">${escapeProofHtml(payload.summary)}</p>`
      : '<div class="fm-rule-mark"></div>';
    const custody = payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE;
    const archiveHtml = payload.archiveCode
      ? `<div class="fm-archive">${escapeProofHtml(payload.archiveCode)}</div>`
      : '';
    return `<section class="book-page fm-page ${styleClass}" data-front-matter-type="back_cover">
      <div class="fm-frame">
        ${eyebrowHtml}
        <div class="fm-center">${summaryHtml}</div>
        <div class="fm-foot-stack">
          <div class="fm-custody">${escapeProofHtml(custody)}</div>
          ${archiveHtml}
        </div>
      </div>
    </section>`;
  }

  if (page.type === 'title_page') {
    const eyebrowHtml = payload.eyebrow
      ? `<div class="fm-eyebrow">${escapeProofHtml(payload.eyebrow)}</div>`
      : '<div class="fm-eyebrow"></div>';
    const titleHtml = `<h1 class="fm-title fm-title-inner">${escapeProofHtml(payload.title || book.bookName)}</h1>`;
    const subtitleHtml = payload.subtitle
      ? `<p class="fm-subtitle">${escapeProofHtml(payload.subtitle)}</p>`
      : '';
    const pubHtml = payload.publisher
      ? `<div class="fm-pub">${escapeProofHtml(payload.publisher)}</div>`
      : '';
    const dateHtml = payload.compilationDate
      ? `<div class="fm-date">${escapeProofHtml(payload.compilationDate)}</div>`
      : '';
    return `<section class="book-page fm-page ${styleClass}" data-front-matter-type="title_page">
      <div class="fm-frame">
        ${eyebrowHtml}
        <div class="fm-center">${titleHtml}${subtitleHtml}</div>
        <div class="fm-foot-stack">${pubHtml}${dateHtml}</div>
      </div>
    </section>`;
  }

  // copyright
  const rows = payload.copyrightRows ?? [];
  const rowsHtml = rows
    .map(
      (r) =>
        `<div class="fm-cr-row"><dt>${escapeProofHtml(r.label)}</dt><dd class="${r.multiline ? 'is-multiline' : ''}">${escapeProofHtml(r.value)}</dd></div>`,
    )
    .join('');
  const footerNote = payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER;
  return `<section class="book-page fm-page ${styleClass}" data-front-matter-type="copyright">
    <div class="fm-frame fm-copyright-frame">
      <div class="fm-cr-head">${isTraditional ? '版 权 牌 记' : '版 权 信 息'}</div>
      <dl class="fm-cr-list">${rowsHtml}</dl>
      <div class="fm-cr-foot">${escapeProofHtml(footerNote)}</div>
    </div>
  </section>`;
}

export function generateProofHtmlDocument(
  book: BookRecord,
  edition: BookEdition,
  mode: 'proof' | 'print',
): string {
  const layout = edition.layoutSnapshot;
  const fontCss = getPublicationFontStack(layout.fontFamily);

  const isThread = layout.bindingStyle === 'thread';
  const frameBorderCss =
    layout.borderStyle === 'double'
      ? '3px double #111827'
      : layout.borderStyle === 'single'
        ? '1px solid #111827'
        : 'none';

  const fallbackBook: BookRecord = { ...book, layoutConfig: layout };
  const builtFallback = buildFrontMatterPages(fallbackBook);
  const fallbackMap = {
    cover: builtFallback.coverSpread[0],
    back_cover: builtFallback.coverSpread[1],
    title_page: builtFallback.titleSpread[0],
    copyright: builtFallback.titleSpread[1],
  };

  const pagesHtml = edition.pages
    .map((p, idx) => {
      if (FRONT_MATTER_TYPES.has(p.type)) {
        return renderFrontMatterProofHtml(p, fallbackBook, fallbackMap);
      }

      const vm = normalizeCompiledPage(p, idx);
      const resolvedBookTitle =
        vm.headerTitle || book.headerName || book.bookName;
      const resolvedVolume = book.volumeNo || '卷一';
      const resolvedHall = vm.hallName || book.hallName || '';
      const banxinText = formatBanxinText({
        bookName: resolvedBookTitle,
        volumeNo: resolvedVolume,
        pageNo: vm.pageNo,
        hallName: resolvedHall,
        showHeaderName: layout.showHeaderName,
        showHallName: layout.showHallName,
        pageNumberStyle: layout.pageNumberStyle,
      });

      const safeBanxinAttr = escapeProofHtml(banxinText);
      let body = '';
      if (vm.type === 'toc') {
        const rows = vm.tocEntries
          .map(
            (t) =>
              `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #d6cfc4; padding-left:${t.level === 2 ? '20px' : '0'};">
                <span>${escapeProofHtml(t.title)}</span><span>${escapeProofHtml(formatPageNumberLabel(t.pageNo, layout.pageNumberStyle))}</span>
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:20px; border-bottom:1px solid #111827; padding-bottom:8px; margin-bottom:16px;">谱书总目</h2>${rows || '<p>暂无目录条目</p>'}`;
      } else if (vm.type === 'article') {
        body = `<h2 style="font-size:19px; margin-bottom:14px;">${escapeProofHtml(p.title || '')}</h2>
          <div class="article-proof-body">${vm.contentHtml}</div>`;
      } else if (vm.type === 'lineage_index') {
        const rows = vm.indexRows
          .map(
            (r) =>
              `<tr><td style="padding:6px;border-bottom:1px solid #e5e0d5;">${escapeProofHtml(r.generationLabel)}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;font-weight:bold;">${escapeProofHtml(r.name)}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;">${escapeProofHtml(r.fatherName)}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;text-align:right;">${escapeProofHtml(r.refLabel)}</td></tr>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${escapeProofHtml(p.title || '族丁检索表')}</h2>
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead><tr style="border-bottom:1.5px solid #111827;"><th style="text-align:left;padding:6px;">世次</th><th style="text-align:left;padding:6px;">谱名</th><th style="text-align:left;padding:6px;">父讳</th><th style="text-align:right;padding:6px;">页码</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      } else if (vm.type === 'lineage_tree') {
        const items = vm.treePersons
          .map(
            (tp) =>
              `<div style="margin-left:${tp.indentLevel * PROOF_TREE_INDENT_STEP_PX}px; padding:4px 0; font-size:13px;">
                <span style="color:#8c2d25;">${escapeProofHtml(tp.generationLabel)}</span> <strong>${escapeProofHtml(tp.name)}</strong> ${tp.rank ? `(${escapeProofHtml(tp.rank)})` : ''}
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${escapeProofHtml(p.title || '吊线图')}</h2><div>${items}</div>`;
      } else if (vm.type === 'lineage_table') {
        const items = vm.lineageEntries
          .map(
            (e) =>
              `<div style="padding:10px 0; border-bottom:1px dashed #d6cfc4;">
                <div style="font-weight:bold; font-size:15px;">${escapeProofHtml(e.bracketGenerationLabel)} ${escapeProofHtml(e.name)} ${escapeProofHtml(e.fatherText)}</div>
                <div style="font-size:13px; color:#3d332a; margin-top:4px; line-height:1.7;">${escapeProofHtml(e.summaryText)}</div>
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${escapeProofHtml(p.title || '谱系表')}</h2>${items}`;
      }

      if (isThread) {
        const railHtml = renderTraditionalBanxinRailHtml({
          bookName: layout.showHeaderName ? resolvedBookTitle : '',
          volumeNo: layout.showHeaderName ? resolvedVolume : '',
          articleLabel: p.title || vm.eyebrowTitle || '',
          pageNo: vm.pageNo,
          hallName: layout.showHallName ? resolvedHall : '',
          pageNumberStyle: layout.pageNumberStyle,
        });
        return `<section class="banxin-page-shell" data-banxin="${safeBanxinAttr}">
          <div class="banxin-outer-frame">
            ${railHtml}
            <div class="banxin-content-pane is-horizontal">
              ${body}
            </div>
          </div>
        </section>`;
      }

      return `<section class="book-page" data-banxin="${safeBanxinAttr}">
        <div class="modern-frame">
          <div class="page-head">
            <span>${layout.showHeaderName ? escapeProofHtml(`${resolvedBookTitle} ${resolvedVolume}`) : ''}</span>
            <span>${escapeProofHtml(vm.eyebrowTitle)}</span>
            <span>${layout.showHallName ? escapeProofHtml(resolvedHall) : ''}</span>
          </div>
          <div class="page-body">${body}</div>
          <div class="page-foot">${formatPageNumberLabel(vm.pageNo, layout.pageNumberStyle)}</div>
        </div>
      </section>`;
    })
    .join('\n');

  const printPageCss =
    mode === 'print'
      ? `
    @page {
      size: A4;
      margin: 12mm;
      @bottom-center { content: counter(page) " / " counter(pages); }
    }
    @media print {
      .page-foot { display: none; }
      .banxin-page-shell { margin: 0 auto; box-shadow: none; width: 100%; height: 272mm; }
    }`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${escapeProofHtml(book.bookName)} - ${mode === 'print' ? '高清印刷版' : '校对稿'}</title>
  <style>
    body { margin: 0; padding: 24px; background: #e9e6df; font-family: ${fontCss}; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${getTraditionalBanxinCss()}
    .book-page { width: 680px; min-height: 980px; margin: 0 auto 24px; background: #ffffff; border: 1px solid #d1d5db; padding: 28px 32px; box-sizing: border-box; display: flex; flex-direction: column; page-break-after: always; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08); }
    .modern-frame { flex: 1; display: flex; flex-direction: column; border: ${frameBorderCss}; padding: ${layout.borderStyle === 'none' ? '0' : '22px 26px'}; box-sizing: border-box; }
    .fm-page { padding: 36px; }
    .fm-traditional { background: #F4EEE2; color: #2B2118; }
    .fm-modern { background: #FAFAF8; color: #1F2933; }
    .fm-frame { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; padding: 52px 40px; box-sizing: border-box; }
    .fm-traditional .fm-frame { border: 3px double #2B2118; }
    .fm-modern .fm-frame { border-top: 1px solid #1F2933; border-bottom: 1px solid #1F2933; }
    .fm-eyebrow { min-height: 22px; font-size: 14px; letter-spacing: 5px; opacity: 0.75; }
    .fm-center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; width: 100%; }
    .fm-traditional[data-front-matter-type="cover"] .fm-center,
    .fm-traditional[data-front-matter-type="title_page"] .fm-center { flex-direction: row-reverse; gap: 24px; }
    .fm-title { font-size: 38px; font-weight: 700; letter-spacing: 10px; margin: 0; line-height: 1.25; }
    .fm-title-inner { font-size: 32px; letter-spacing: 8px; }
    .fm-traditional[data-front-matter-type="cover"] .fm-title,
    .fm-traditional[data-front-matter-type="title_page"] .fm-title,
    .fm-traditional[data-front-matter-type="cover"] .fm-subtitle,
    .fm-traditional[data-front-matter-type="title_page"] .fm-subtitle { writing-mode: vertical-rl; text-orientation: upright; }
    .fm-subtitle { font-size: 15px; letter-spacing: 4px; opacity: 0.78; margin: 0; }
    .fm-volume { min-height: 24px; font-size: 14px; letter-spacing: 4px; padding-top: 10px; border-top: 1px solid currentColor; opacity: 0.8; }
    .fm-summary { max-width: 82%; font-size: 14px; line-height: 2; letter-spacing: 1px; text-align: left; white-space: pre-wrap; margin: 0; }
    .fm-rule-mark { width: 48px; border-top: 1px solid currentColor; opacity: 0.4; }
    .fm-foot-stack { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 36px; justify-content: flex-end; }
    .fm-pub { font-size: 14px; letter-spacing: 3px; }
    .fm-date, .fm-custody { font-size: 13px; letter-spacing: 3px; opacity: 0.75; }
    .fm-archive { font-size: 12px; font-family: monospace; letter-spacing: 2px; opacity: 0.72; }
    .fm-copyright-frame { align-items: stretch; text-align: left; }
    .fm-cr-head { text-align: center; font-size: 15px; font-weight: 600; letter-spacing: 6px; padding-bottom: 14px; border-bottom: 1px solid currentColor; opacity: 0.85; }
    .fm-cr-list { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px; margin: 24px 0; font-size: 14px; line-height: 1.8; }
    .fm-cr-row { display: flex; gap: 16px; align-items: baseline; }
    .fm-cr-row dt { width: 96px; flex-shrink: 0; text-align: right; opacity: 0.7; letter-spacing: 1.5px; }
    .fm-cr-row dd { margin: 0; flex: 1; font-weight: 500; }
    .fm-cr-row dd.is-multiline { white-space: pre-wrap; }
    .fm-cr-foot { text-align: center; font-size: 13px; letter-spacing: 4px; padding-top: 14px; border-top: 1px solid currentColor; opacity: 0.72; }
    .page-head { display: flex; justify-content: space-between; font-size: 12px; color: #4b5563; border-bottom: 1px solid #111827; padding-bottom: 8px; margin-bottom: 20px; }
    .page-body { flex: 1; }
    .page-foot { text-align: center; font-size: 11px; color: #6b7280; padding-top: 10px; margin-top: 10px; letter-spacing: 1.5px; }
    @media print { body { background: #fff; padding: 0; } .book-page { border: none; margin: 0; box-shadow: none; } }${printPageCss}
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

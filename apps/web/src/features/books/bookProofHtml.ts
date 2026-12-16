import { normalizeCompiledPage } from '@yunpu/genealogy-core';
import {
  formatBanxinText,
  formatPageNumberLabel,
  getPublicationFontStack,
  getTraditionalBanxinCss,
  renderTraditionalBanxinRailHtml,
} from '@/lib/banxinTypography';
import type { BookEdition, BookRecord } from './types';

const PROOF_TREE_INDENT_STEP_PX = 18;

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

  const pagesHtml = edition.pages
    .map((p, idx) => {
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

      let body = '';
      if (vm.type === 'cover') {
        body = `<div class="cover-box">
          <div class="cover-hall">${resolvedHall || '家族正谱'} · ${resolvedVolume}</div>
          <h1 class="cover-title">${book.bookName}</h1>
          <div class="cover-meta">${book.editor || '家族编委会'} 编修${book.compilationDate ? ` · ${book.compilationDate}` : ''}</div>
        </div>`;
      } else if (vm.type === 'toc') {
        const rows = vm.tocEntries
          .map(
            (t) =>
              `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #d6cfc4; padding-left:${t.level === 2 ? '20px' : '0'};">
                <span>${t.title}</span><span>${formatPageNumberLabel(t.pageNo, layout.pageNumberStyle)}</span>
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:20px; border-bottom:1px solid #111827; padding-bottom:8px; margin-bottom:16px;">谱书总目</h2>${rows || '<p>暂无目录条目</p>'}`;
      } else if (vm.type === 'article') {
        body = `<h2 style="font-size:19px; margin-bottom:14px;">${p.title || ''}</h2>
          <div class="article-proof-body">${vm.contentHtml}</div>`;
      } else if (vm.type === 'lineage_index') {
        const rows = vm.indexRows
          .map(
            (r) =>
              `<tr><td style="padding:6px;border-bottom:1px solid #e5e0d5;">${r.generationLabel}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;font-weight:bold;">${r.name}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;">${r.fatherName}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;text-align:right;">${r.refLabel}</td></tr>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '族丁检索表'}</h2>
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead><tr style="border-bottom:1.5px solid #111827;"><th style="text-align:left;padding:6px;">世次</th><th style="text-align:left;padding:6px;">谱名</th><th style="text-align:left;padding:6px;">父讳</th><th style="text-align:right;padding:6px;">页码</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      } else if (vm.type === 'lineage_tree') {
        const items = vm.treePersons
          .map(
            (tp) =>
              `<div style="margin-left:${tp.indentLevel * PROOF_TREE_INDENT_STEP_PX}px; padding:4px 0; font-size:13px;">
                <span style="color:#8c2d25;">${tp.generationLabel}</span> <strong>${tp.name}</strong> ${tp.rank ? `(${tp.rank})` : ''}
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '吊线图'}</h2><div>${items}</div>`;
      } else if (vm.type === 'lineage_table') {
        const items = vm.lineageEntries
          .map(
            (e) =>
              `<div style="padding:10px 0; border-bottom:1px dashed #d6cfc4;">
                <div style="font-weight:bold; font-size:15px;">${e.bracketGenerationLabel} ${e.name} ${e.fatherText}</div>
                <div style="font-size:13px; color:#3d332a; margin-top:4px; line-height:1.7;">${e.summaryText}</div>
              </div>`,
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '谱系表'}</h2>${items}`;
      }

      if (isThread && vm.type !== 'cover') {
        const railHtml = renderTraditionalBanxinRailHtml({
          bookName: layout.showHeaderName ? resolvedBookTitle : '',
          volumeNo: layout.showHeaderName ? resolvedVolume : '',
          articleLabel: p.title || vm.eyebrowTitle || '',
          pageNo: vm.pageNo,
          hallName: layout.showHallName ? resolvedHall : '',
          pageNumberStyle: layout.pageNumberStyle,
        });
        return `<section class="banxin-page-shell" data-banxin="${banxinText}">
          <div class="banxin-outer-frame">
            ${railHtml}
            <div class="banxin-content-pane is-horizontal">
              ${body}
            </div>
          </div>
        </section>`;
      }

      return `<section class="book-page" data-banxin="${banxinText}">
        <div class="modern-frame">
          <div class="page-head">
            <span>${layout.showHeaderName ? `${resolvedBookTitle} ${resolvedVolume}` : ''}</span>
            <span>${vm.eyebrowTitle}</span>
            <span>${layout.showHallName ? resolvedHall : ''}</span>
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
  <title>${book.bookName} - ${mode === 'print' ? '高清印刷版' : '校对稿'}</title>
  <style>
    body { margin: 0; padding: 24px; background: #e9e6df; font-family: ${fontCss}; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${getTraditionalBanxinCss()}
    .book-page { width: 680px; min-height: 980px; margin: 0 auto 24px; background: #ffffff; border: 1px solid #d1d5db; padding: 28px 32px; box-sizing: border-box; display: flex; flex-direction: column; page-break-after: always; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08); }
    .modern-frame { flex: 1; display: flex; flex-direction: column; border: ${frameBorderCss}; padding: ${layout.borderStyle === 'none' ? '0' : '22px 26px'}; box-sizing: border-box; }
    .cover-box { text-align: center; padding: 90px 32px; border: 3px double #111827; height: 100%; min-height: 760px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; }
    .cover-hall { font-size: 14px; letter-spacing: 5px; color: #4b5563; }
    .cover-title { font-size: 38px; letter-spacing: 10px; margin: 24px 0; font-weight: 700; }
    .cover-meta { font-size: 14px; color: #374151; letter-spacing: 2px; }
    .page-head { display: flex; justify-content: space-between; font-size: 12px; color: #4b5563; border-bottom: 1px solid #111827; padding-bottom: 8px; margin-bottom: 20px; }
    .page-body { flex: 1; }
    .page-foot { text-align: center; font-size: 11px; color: #6b7280; padding-top: 10px; margin-top: 10px; letter-spacing: 1.5px; }
    @media print { body { background: #fff; padding: 0; } .book-page { border: none; margin: 0; box-shadow: none; } }${printPageCss}
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

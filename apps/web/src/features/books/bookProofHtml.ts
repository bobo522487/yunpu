import {
  formatBanxinPageNumber,
  formatBanxinText,
  formatPageNumberLabel,
  toChineseNumeral,
} from './bookFormat';
import type { BookEdition, BookRecord } from './types';

function renderFishtailSvg(style: 'black' | 'white' | 'double' | 'none'): string {
  if (style === 'none') return '';
  if (style === 'white') {
    return `<svg class="banxin-fishtail" width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
      <path d="M1 1 H13 V9 L7 5.5 L1 9 Z" fill="none" stroke="#2b2118" stroke-width="1.2"/>
    </svg>`;
  }
  return `<svg class="banxin-fishtail" width="14" height="10" viewBox="0 0 14 10" aria-hidden="true">
    <path d="M1 1 H13 V9 L7 5.5 L1 9 Z" fill="#2b2118"/>
  </svg>`;
}

export function generateProofHtmlDocument(
  book: BookRecord,
  edition: BookEdition,
  mode: 'proof' | 'print'
): string {
  const layout = edition.layoutSnapshot;
  const fontCss =
    layout.fontFamily === 'kai'
      ? '"Kaiti SC", "STKaiti", "KaiTi", serif'
      : layout.fontFamily === 'fangsong'
        ? '"FangSong", "STFangsong", serif'
        : layout.fontFamily === 'hei'
          ? '"PingFang SC", "Microsoft YaHei", sans-serif'
          : '"Noto Serif SC", "Songti SC", "SimSun", serif';

  const isThread = layout.bindingStyle === 'thread';
  const frameBorderCss =
    layout.borderStyle === 'double'
      ? '3px double #2b2118'
      : layout.borderStyle === 'single'
        ? '1px solid #2b2118'
        : 'none';

  const pagesHtml = edition.pages
    .map((p) => {
      const resolvedBookTitle = p.headerTitle || book.headerName || book.bookName;
      const resolvedVolume = book.volumeNo || '卷一';
      const resolvedHall = p.hallName || book.hallName || '';
      const banxinText = formatBanxinText({
        bookName: resolvedBookTitle,
        volumeNo: resolvedVolume,
        pageNo: p.pageNo,
        hallName: resolvedHall,
        showHeaderName: layout.showHeaderName,
        showHallName: layout.showHallName,
        pageNumberStyle: layout.pageNumberStyle,
      });
      const pageNumShort =
        layout.pageNumberStyle === 'arabic'
          ? String(p.pageNo).padStart(3, '0')
          : formatBanxinPageNumber(p.pageNo);

      let body = '';
      if (p.type === 'cover') {
        body = `<div class="cover-box">
          <div class="cover-hall">${resolvedHall || '家族正谱'} · ${resolvedVolume}</div>
          <h1 class="cover-title">${book.bookName}</h1>
          <div class="cover-meta">${book.editor || '家族编委会'} 编修${book.compilationDate ? ` · ${book.compilationDate}` : ''}</div>
        </div>`;
      } else if (p.type === 'toc') {
        const rows = (p.tocEntries || [])
          .map(
            (t) =>
              `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px dashed #d6cfc4; padding-left:${t.level === 2 ? '20px' : '0'};">
                <span>${t.title}</span><span>${formatPageNumberLabel(t.pageNo, layout.pageNumberStyle)}</span>
              </div>`
          )
          .join('');
        body = `<h2 style="font-size:20px; border-bottom:1px solid #2b2118; padding-bottom:8px; margin-bottom:16px;">谱书总目</h2>${rows || '<p>暂无目录条目</p>'}`;
      } else if (p.type === 'article') {
        body = `<h2 style="font-size:19px; margin-bottom:14px;">${p.title || ''}</h2>
          <div style="line-height:1.95; font-size:14px;">${p.contentHtml || ''}</div>`;
      } else if (p.type === 'lineage_index') {
        const rows = (p.indexRows || [])
          .map(
            (r) =>
              `<tr><td style="padding:6px;border-bottom:1px solid #e5e0d5;">第${toChineseNumeral(r.generation)}世</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;font-weight:bold;">${r.name}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;">${r.fatherName}</td><td style="padding:6px;border-bottom:1px solid #e5e0d5;text-align:right;">P.${r.pageRef}</td></tr>`
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '族丁检索表'}</h2>
          <table style="width:100%; border-collapse:collapse; font-size:13px;">
            <thead><tr style="border-bottom:1.5px solid #2b2118;"><th style="text-align:left;padding:6px;">世次</th><th style="text-align:left;padding:6px;">谱名</th><th style="text-align:left;padding:6px;">父讳</th><th style="text-align:right;padding:6px;">页码</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>`;
      } else if (p.type === 'lineage_tree') {
        const items = (p.treePersons || [])
          .map(
            (tp) =>
              `<div style="margin-left:${Math.max(0, (tp.generation - 1) * 18)}px; padding:4px 0; font-size:13px;">
                <span style="color:#8c2d25;">[${toChineseNumeral(tp.generation)}世]</span> <strong>${tp.name}</strong> ${tp.rank ? `(${tp.rank})` : ''}
              </div>`
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '吊线图'}</h2><div>${items}</div>`;
      } else if (p.type === 'lineage_table') {
        const items = (p.lineageEntries || [])
          .map(
            (e) =>
              `<div style="padding:10px 0; border-bottom:1px dashed #d6cfc4;">
                <div style="font-weight:bold; font-size:15px;">[第${toChineseNumeral(e.generation)}世] ${e.name} ${e.fatherName ? `（${e.fatherName}之子）` : ''}</div>
                <div style="font-size:13px; color:#3d332a; margin-top:4px; line-height:1.7;">${e.summaryText}</div>
              </div>`
          )
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${p.title || '谱系表'}</h2>${items}`;
      }

      if (isThread && p.type !== 'cover') {
        const fishtail = renderFishtailSvg(layout.fishtailStyle);
        return `<section class="book-page book-page-thread" data-banxin="${banxinText}">
          <div class="thread-frame">
            <div class="thread-content">
              <div class="page-body">${body}</div>
            </div>
            <aside class="banxin-strip" aria-label="版心">
              <div class="banxin-top">${layout.showHeaderName ? `${resolvedBookTitle}${resolvedVolume}` : ''}</div>
              ${fishtail}
              <div class="banxin-page-no">${pageNumShort}</div>
              ${fishtail}
              <div class="banxin-hall">${layout.showHallName ? resolvedHall : ''}</div>
            </aside>
          </div>
          <div class="page-foot">${banxinText}</div>
        </section>`;
      }

      return `<section class="book-page" data-banxin="${banxinText}">
        <div class="modern-frame">
          <div class="page-head">
            <span>${layout.showHeaderName ? `${resolvedBookTitle} ${resolvedVolume}` : ''}</span>
            <span>${p.eyebrowTitle}</span>
            <span>${layout.showHallName ? resolvedHall : ''}</span>
          </div>
          <div class="page-body">${body}</div>
          <div class="page-foot">${formatPageNumberLabel(p.pageNo, layout.pageNumberStyle)}</div>
        </div>
      </section>`;
    })
    .join('\n');

  const printPageCss =
    mode === 'print'
      ? `
    @page {
      size: A4;
      margin: 18mm 16mm 20mm;
      @bottom-center { content: counter(page) " / " counter(pages); }
    }
    @media print {
      .page-foot { display: none; }
    }`
      : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <title>${book.bookName} - ${mode === 'print' ? '高清印刷版' : '校对稿'}</title>
  <style>
    body { margin: 0; padding: 24px; background: #f3f1ec; font-family: ${fontCss}; color: #1f1a14; }
    .book-page { width: 720px; min-height: 980px; margin: 0 auto 24px; background: #fffdf8; border: 1px solid #cfc8ba; padding: 28px 32px; box-sizing: border-box; display: flex; flex-direction: column; page-break-after: always; box-shadow: 0 4px 20px rgba(0,0,0,0.06); }
    .modern-frame { flex: 1; display: flex; flex-direction: column; border: ${frameBorderCss}; padding: ${layout.borderStyle === 'none' ? '0' : '22px 26px'}; box-sizing: border-box; }
    .thread-frame { flex: 1; display: flex; flex-direction: row; border: ${frameBorderCss}; box-sizing: border-box; }
    .thread-content { flex: 1; padding: 24px 28px; box-sizing: border-box; min-width: 0; }
    .banxin-strip { width: 34px; border-left: 1px solid #2b2118; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 18px 4px; box-sizing: border-box; background: rgba(43,33,24,0.02); }
    .banxin-top, .banxin-page-no, .banxin-hall { writing-mode: vertical-rl; text-orientation: upright; letter-spacing: 2px; color: #2b2118; }
    .banxin-top { font-size: 13px; font-weight: 700; }
    .banxin-page-no { font-size: 12px; color: #6b5c4d; }
    .banxin-hall { font-size: 12px; font-weight: 600; color: #8c2d25; }
    .banxin-fishtail { flex-shrink: 0; margin: 6px 0; }
    .cover-box { text-align: center; padding: 90px 32px; border: 2px double #2b2118; height: 100%; min-height: 760px; box-sizing: border-box; display: flex; flex-direction: column; justify-content: space-between; }
    .cover-hall { font-size: 14px; letter-spacing: 5px; color: #6b5c4d; }
    .cover-title { font-size: 38px; letter-spacing: 10px; margin: 24px 0; font-weight: 700; }
    .cover-meta { font-size: 14px; color: #4b3f35; letter-spacing: 2px; }
    .page-head { display: flex; justify-content: space-between; font-size: 12px; color: #6b5c4d; border-bottom: 1px solid #2b2118; padding-bottom: 8px; margin-bottom: 20px; }
    .page-body { flex: 1; }
    .page-foot { text-align: center; font-size: 11px; color: #8a7b6b; padding-top: 10px; margin-top: 10px; letter-spacing: 1.5px; }
    @media print { body { background: #fff; padding: 0; } .book-page { border: none; margin: 0; box-shadow: none; } }${printPageCss}
  </style>
</head>
<body>${pagesHtml}</body>
</html>`;
}

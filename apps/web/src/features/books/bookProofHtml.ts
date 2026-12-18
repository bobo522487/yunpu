import { resolveBookLayoutOptions } from './domain/bookLayoutPresets';
import { tokenizeBiographyWithBoldNames } from './domain/bookBiographyHighlight';
import {
  formatDiaoxianSpouseCaption,
  formatSpouseFallbackLine,
} from './domain/bookSpouseFormat';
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
  buildCopyrightBackdropSvgString,
  buildCopyrightQrMedallionHtml,
  buildThreadBindingSvgString,
  buildTitleDragonFrameSvgString,
  buildVermilionSealSvgString,
} from './components/FrontMatterArtwork';
import {
  buildSealText,
  COVER_PALETTE_BY_STYLE,
  getFrontMatterFontStack,
  normalizeCoverStyle,
  normalizeTitleStyle,
  QIJIC_FONT_CSS_URLS,
  resolveFieldTypography,
  sanitizeQrImageDataUrl,
  TITLE_TEMPLATE_VISUALS,
} from './domain/bookCover';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from './domain/bookMiniProgramQr';
import {
  buildFrontMatterPages,
  FRONT_MATTER_COPYRIGHT_FOOTER,
  FRONT_MATTER_CUSTODY_NOTE,
} from './domain/bookFrontMatter';
import type {
  BookEdition,
  BookFrontMatterStyle,
  BookRecord,
  CompiledPage,
} from './types';

const PROOF_TREE_INDENT_STEP_PX = 18;

const FRONT_MATTER_TYPES = new Set<CompiledPage['type']>([
  'cover',
  'title_page',
  'copyright',
  'back_cover',
]);

function inlineFieldStyle(
  fieldKey: string,
  style: BookFrontMatterStyle,
  payload: CoreFrontMatterPayload,
  vertical = false,
): string {
  const typo = resolveFieldTypography(fieldKey, style, payload.fieldStyles);
  const stack = getFrontMatterFontStack(typo.fontFamily).replaceAll('"', "'");
  return `font-family:${stack};font-size:${typo.fontSize}px;letter-spacing:${typo.letterSpacing}px;${
    vertical ? 'writing-mode:vertical-rl;text-orientation:upright;' : ''
  }`;
}

function renderFrontMatterProofHtml(
  page: CompiledPage,
  fallbackMap: Record<
    'cover' | 'back_cover' | 'title_page' | 'copyright',
    CompiledPage
  >,
  isThreadBinding: boolean,
  openDirection: 'left' | 'right',
): string {
  const fallbackPage =
    fallbackMap[
      page.type as 'cover' | 'back_cover' | 'title_page' | 'copyright'
    ];
  const payload: CoreFrontMatterPayload =
    page.frontMatter ?? fallbackPage?.frontMatter ?? { style: 'pine_gold' };
  const rawStyle = page.pageTemplate ?? payload.style ?? 'pine_gold';

  if (page.type === 'cover') {
    const coverStyle = normalizeCoverStyle(rawStyle);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];
    const junwangText = (payload.junwang ?? '').trim();
    const hallText = (payload.hallName ?? '').trim();
    const fallbackEyebrow =
      !junwangText && !hallText ? (payload.eyebrow ?? '').trim() : '';
    const titleText = (payload.title ?? '').trim();
    const subtitleText = (payload.subtitle ?? '').trim();
    const volumeText = (payload.volumeNo ?? '').trim();
    const sealText = payload.sealText || buildSealText(hallText);

    if (palette.isThreadBound) {
      const coverSpineSide: 'left' | 'right' = openDirection === 'right' ? 'right' : 'left';
      const slipEdgeStyle = coverSpineSide === 'right' ? 'left:9.5%;' : 'right:9.5%;';
      const bindingSvg = isThreadBinding
        ? buildThreadBindingSvgString(coverSpineSide, palette.threadColor)
        : coverSpineSide === 'right'
          ? '<div aria-hidden="true" style="position:absolute;top:0;bottom:0;right:4%;width:1px;background:rgba(0,0,0,0.2);box-shadow:-1px 0 0 rgba(255,255,255,0.08);pointer-events:none;"></div>'
          : '<div aria-hidden="true" style="position:absolute;top:0;bottom:0;left:4%;width:1px;background:rgba(0,0,0,0.2);box-shadow:1px 0 0 rgba(255,255,255,0.08);pointer-events:none;"></div>';
      const sealSvg = buildVermilionSealSvgString(sealText, 24, palette.sealBg);
      const eyebrowInner = [
        junwangText
          ? `<span style="${inlineFieldStyle('cover.junwang', coverStyle, payload)}">${escapeProofHtml(junwangText)}</span>`
          : '',
        junwangText && hallText ? '<span style="margin:4px 0;">·</span>' : '',
        hallText
          ? `<span style="${inlineFieldStyle('cover.hall', coverStyle, payload)}">${escapeProofHtml(hallText)}</span>`
          : '',
        fallbackEyebrow
          ? `<span style="${inlineFieldStyle('cover.hall', coverStyle, payload)}">${escapeProofHtml(fallbackEyebrow)}</span>`
          : '',
      ].join('');

      return `<section class="book-page fm-thread-page" data-front-matter-type="cover" data-front-matter-style="${coverStyle}" style="background:${palette.clothBg};padding:0;position:relative;overflow:hidden;">
        ${bindingSvg}
        <div style="position:absolute;top:7.5%;${slipEdgeStyle}width:29.5%;height:58.5%;background:${palette.slipBg};padding:8px;box-sizing:border-box;color:${palette.slipText};box-shadow:0 8px 22px rgba(0,0,0,0.28);">
          <div style="width:100%;height:100%;border:2px solid ${palette.slipBorder};padding:3px;box-sizing:border-box;">
            <div style="width:100%;height:100%;border:1px solid ${palette.slipBorder};display:flex;flex-direction:row-reverse;align-items:stretch;justify-content:space-between;overflow:hidden;padding:16px 10px;box-sizing:border-box;">
              <div style="display:flex;flex-direction:column;align-items:center;justify-content:space-between;width:28px;flex-shrink:0;height:100%;">
                <div style="display:flex;flex-direction:row;align-items:center;white-space:nowrap;writing-mode:vertical-rl;text-orientation:upright;line-height:1.15;">${eyebrowInner}</div>
                ${
                  volumeText
                    ? `<div style="white-space:nowrap;${inlineFieldStyle('cover.volume', coverStyle, payload, true)}line-height:1.15;">${escapeProofHtml(volumeText)}</div>`
                    : '<div></div>'
                }
              </div>
              <div style="display:flex;align-items:center;justify-content:center;flex:1;min-width:0;height:100%;">
                ${
                  titleText
                    ? `<h1 style="margin:0;font-weight:400;line-height:1;white-space:nowrap;${inlineFieldStyle('cover.title', coverStyle, payload, true)}">${escapeProofHtml(titleText)}</h1>`
                    : ''
                }
              </div>
              <div style="display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:10px;width:28px;flex-shrink:0;height:100%;">
                ${
                  subtitleText
                    ? `<p style="margin:0;opacity:0.9;line-height:1.15;white-space:nowrap;${inlineFieldStyle('cover.subtitle', coverStyle, payload, true)}">${escapeProofHtml(subtitleText)}</p>`
                    : ''
                }
                ${sealSvg}
              </div>
            </div>
          </div>
        </div>
      </section>`;
    }

    const modernEyebrow = [
      junwangText
        ? `<span style="${inlineFieldStyle('cover.junwang', 'modern', payload)}">${escapeProofHtml(junwangText)}</span>`
        : '',
      junwangText && hallText ? '<span> · </span>' : '',
      hallText
        ? `<span style="${inlineFieldStyle('cover.hall', 'modern', payload)}">${escapeProofHtml(hallText)}</span>`
        : '',
    ].join('');

    return `<section class="book-page fm-page fm-modern" data-front-matter-type="cover" data-front-matter-style="modern">
      <div class="fm-frame">
        <div class="fm-eyebrow">${modernEyebrow}</div>
        <div class="fm-center">
          ${titleText ? `<h1 style="margin:0;font-weight:600;${inlineFieldStyle('cover.title', 'modern', payload)}">${escapeProofHtml(titleText)}</h1>` : ''}
          ${subtitleText ? `<p style="margin:0;opacity:0.78;${inlineFieldStyle('cover.subtitle', 'modern', payload)}">${escapeProofHtml(subtitleText)}</p>` : ''}
        </div>
        <div class="fm-volume">${volumeText ? `<span style="${inlineFieldStyle('cover.volume', 'modern', payload)}">${escapeProofHtml(volumeText)}</span>` : ''}</div>
      </div>
    </section>`;
  }

  if (page.type === 'back_cover') {
    const coverStyle = normalizeCoverStyle(rawStyle);
    const palette = COVER_PALETTE_BY_STYLE[coverStyle];

    if (palette.isThreadBound) {
      const backSpineSide: 'left' | 'right' = openDirection === 'right' ? 'left' : 'right';
      const bindingSvg = isThreadBinding
        ? buildThreadBindingSvgString(backSpineSide, palette.threadColor)
        : backSpineSide === 'left'
          ? '<div aria-hidden="true" style="position:absolute;top:0;bottom:0;left:4%;width:1px;background:rgba(0,0,0,0.2);box-shadow:1px 0 0 rgba(255,255,255,0.08);pointer-events:none;"></div>'
          : '<div aria-hidden="true" style="position:absolute;top:0;bottom:0;right:4%;width:1px;background:rgba(0,0,0,0.2);box-shadow:-1px 0 0 rgba(255,255,255,0.08);pointer-events:none;"></div>';
      return `<section class="book-page fm-thread-page" data-front-matter-type="back_cover" data-front-matter-style="${coverStyle}" style="background:${palette.clothBg};padding:0;position:relative;overflow:hidden;">
        ${bindingSvg}
      </section>`;
    }

    const custody = payload.custodyNote || FRONT_MATTER_CUSTODY_NOTE;
    return `<section class="book-page fm-page fm-modern" data-front-matter-type="back_cover" data-front-matter-style="modern">
      <div class="fm-frame">
        <div class="fm-eyebrow">${payload.eyebrow ? escapeProofHtml(payload.eyebrow) : ''}</div>
        <div class="fm-center"><div class="fm-rule-mark"></div></div>
        <div class="fm-foot-stack"><div class="fm-custody">${escapeProofHtml(custody)}</div></div>
      </div>
    </section>`;
  }

  if (page.type === 'title_page') {
    const titleStyle = normalizeTitleStyle(rawStyle);
    const titleText = (payload.title ?? '').trim();
    const subtitleText = (payload.subtitle ?? '').trim();
    const junwangText = (payload.junwang ?? '').trim();
    const hallText = (payload.hallName ?? '').trim();
    const volumeText = (payload.volumeNo ?? '').trim();
    const dateText = (payload.compilationDate ?? '').trim();

    if (titleStyle !== 'modern') {
      const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
      const resolvedBgUrl = visual.bgImageUrl
        ? typeof window !== 'undefined' && window.location?.origin
          ? `${window.location.origin}${visual.bgImageUrl}`
          : visual.bgImageUrl
        : undefined;
      const backdropMarkup = resolvedBgUrl
        ? `<img src="${escapeProofHtml(resolvedBgUrl)}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;" />`
        : buildTitleDragonFrameSvgString();
      const subPos = visual.insetFrame
        ? 'top:10%;right:9.5%;'
        : 'top:6%;right:7.5%;';
      const metaPos = visual.insetFrame
        ? 'bottom:9.5%;left:9.5%;background:rgba(246,240,224,0.78);padding:4px 6px;border-radius:4px;'
        : 'bottom:7%;left:7.5%;';

      const leftMeta = [
        junwangText
          ? `<span style="${inlineFieldStyle('title.junwang', titleStyle, payload)}">${escapeProofHtml(junwangText)}</span>`
          : '',
        junwangText && hallText ? '<span style="margin:2px 0;">·</span>' : '',
        hallText
          ? `<span style="${inlineFieldStyle('title.hall', titleStyle, payload)}">${escapeProofHtml(hallText)}</span>`
          : '',
        (junwangText || hallText) && volumeText
          ? '<span style="display:inline-block;height:14px;"></span>'
          : '',
        volumeText
          ? `<span style="${inlineFieldStyle('title.volume', titleStyle, payload)}">${escapeProofHtml(volumeText)}</span>`
          : '',
      ].join('');

      return `<section class="book-page fm-art-page" data-front-matter-type="title_page" data-front-matter-style="${titleStyle}" style="background:${visual.titlePaperBg};color:#1E1C1A;padding:0;position:relative;overflow:hidden;">
        ${backdropMarkup}
        ${
          subtitleText
            ? `<div style="position:absolute;${subPos}z-index:2;white-space:nowrap;color:#2C2824;${inlineFieldStyle('title.subtitle', titleStyle, payload, true)}">${escapeProofHtml(subtitleText)}</div>`
            : ''
        }
        <div style="position:relative;z-index:2;flex:1;display:flex;align-items:center;justify-content:center;padding:80px 100px;">
          ${
            titleText
              ? `<h1 style="margin:0;font-weight:400;line-height:1;white-space:nowrap;${inlineFieldStyle('title.title', titleStyle, payload, true)}">${escapeProofHtml(titleText)}</h1>`
              : ''
          }
        </div>
        ${
          leftMeta || dateText
            ? `<div style="position:absolute;${metaPos}z-index:2;display:flex;flex-direction:row-reverse;align-items:flex-start;gap:10px;color:#2E2A26;">
                ${leftMeta ? `<div style="display:flex;flex-direction:row;align-items:center;white-space:nowrap;writing-mode:vertical-rl;text-orientation:upright;line-height:1.2;">${leftMeta}</div>` : ''}
                ${dateText ? `<div style="white-space:nowrap;${inlineFieldStyle('title.compilationDate', titleStyle, payload, true)}">${escapeProofHtml(dateText)}</div>` : ''}
              </div>`
            : ''
        }
      </section>`;
    }

    const modernTitleEyebrow = [
      junwangText
        ? `<span style="${inlineFieldStyle('title.junwang', 'modern', payload)}">${escapeProofHtml(junwangText)}</span>`
        : '',
      hallText
        ? `<span style="${inlineFieldStyle('title.hall', 'modern', payload)}">${escapeProofHtml(hallText)}</span>`
        : '',
    ]
      .filter(Boolean)
      .join(' · ');
    return `<section class="book-page fm-page fm-modern" data-front-matter-type="title_page" data-front-matter-style="modern">
      <div class="fm-frame">
        <div class="fm-eyebrow">${modernTitleEyebrow}</div>
        <div class="fm-center">
          ${titleText ? `<h1 style="margin:0;font-weight:600;${inlineFieldStyle('title.title', 'modern', payload)}">${escapeProofHtml(titleText)}</h1>` : ''}
          ${subtitleText ? `<p style="margin:0;opacity:0.78;${inlineFieldStyle('title.subtitle', 'modern', payload)}">${escapeProofHtml(subtitleText)}</p>` : ''}
        </div>
        <div class="fm-foot-stack">
          ${volumeText ? `<div style="${inlineFieldStyle('title.volume', 'modern', payload)}">${escapeProofHtml(volumeText)}</div>` : ''}
          ${dateText ? `<div style="${inlineFieldStyle('title.compilationDate', 'modern', payload)}">${escapeProofHtml(dateText)}</div>` : ''}
        </div>
      </div>
    </section>`;
  }

  // copyright
  const titleStyle = normalizeTitleStyle(rawStyle);
  const titleText = (payload.title ?? '').trim();
  const editorText = (payload.editor ?? '').trim();
  const responsibleEditorText = (payload.responsibleEditor ?? '').trim();
  const dateText = (payload.compilationDate ?? '').trim();
  const footerNote = payload.footerNote || FRONT_MATTER_COPYRIGHT_FOOTER;

  const titleTypo = resolveFieldTypography(
    'title.title',
    titleStyle,
    payload.fieldStyles,
  );
  const copyrightTitleStack = getFrontMatterFontStack(
    titleTypo.fontFamily,
  ).replaceAll('"', "'");
  const copyrightTitleWeight = titleTypo.fontFamily === 'qijic' ? 400 : 600;

  if (titleStyle !== 'modern') {
    const visual = TITLE_TEMPLATE_VISUALS[titleStyle];
    const backdropSvg = buildCopyrightBackdropSvgString();
    const qrMedallionHtml = buildCopyrightQrMedallionHtml(
      payload.qrImageDataUrl,
    );
    return `<section class="book-page fm-art-page" data-front-matter-type="copyright" data-front-matter-style="${titleStyle}" style="background:${visual.copyrightPaperBg};color:#1C1917;padding:0;position:relative;overflow:hidden;display:flex;flex-direction:column;">
      ${backdropSvg}
      <div style="position:relative;z-index:2;flex:1;display:flex;align-items:center;justify-content:center;padding-top:52px;">
        ${qrMedallionHtml}
      </div>
      <div style="position:relative;z-index:2;padding:0 56px 64px;text-align:left;">
        <div style="display:inline-flex;flex-direction:column;gap:6px;background:${visual.copyrightPaperBg}D8;padding:8px 10px;border-radius:4px;">
          ${titleText ? `<div style="font-family:${copyrightTitleStack};font-size:18px;font-weight:${copyrightTitleWeight};letter-spacing:1.2px;color:#1C1917;">${escapeProofHtml(titleText)}</div>` : ''}
          ${editorText ? `<div style="color:#44403C;${inlineFieldStyle('title.editor', titleStyle, payload)}">主编：${escapeProofHtml(editorText)}</div>` : ''}
          ${responsibleEditorText ? `<div style="color:#44403C;${inlineFieldStyle('title.responsibleEditor', titleStyle, payload)}">责任编辑：${escapeProofHtml(responsibleEditorText)}</div>` : ''}
        </div>
      </div>
    </section>`;
  }

  return `<section class="book-page fm-page fm-modern" data-front-matter-type="copyright" data-front-matter-style="modern">
    <div class="fm-frame fm-copyright-frame">
      <div class="fm-cr-head">版 权 信 息</div>
      <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:24px;">
        ${(() => {
          const safeQr =
            sanitizeQrImageDataUrl(payload.qrImageDataUrl) ??
            BOOK_MINIPROGRAM_QR_DATA_URL;
          return `<div style="display:flex;flex-direction:column;align-items:center;gap:8px;"><img src="${escapeProofHtml(safeQr)}" alt="扫码阅谱小程序码" style="width:132px;height:132px;object-fit:contain;border:1px solid #e5e7eb;border-radius:8px;padding:6px;background:#fff;" /><span style="font-size:12px;letter-spacing:3px;color:#52606D;">扫码阅谱</span></div>`;
        })()}
        <div style="width:320px;border-top:1px solid rgba(31,41,51,0.16);padding-top:16px;display:flex;flex-direction:column;gap:8px;text-align:left;">
          ${titleText ? `<div style="font-family:${copyrightTitleStack};font-size:16px;font-weight:${copyrightTitleWeight};">${escapeProofHtml(titleText)}</div>` : ''}
          ${editorText ? `<div style="color:#52606D;${inlineFieldStyle('title.editor', 'modern', payload)}">主编：${escapeProofHtml(editorText)}</div>` : ''}
          ${responsibleEditorText ? `<div style="color:#52606D;${inlineFieldStyle('title.responsibleEditor', 'modern', payload)}">责任编辑：${escapeProofHtml(responsibleEditorText)}</div>` : ''}
          ${dateText ? `<div style="font-size:13px;color:#52606D;">编修日期：${escapeProofHtml(dateText)}</div>` : ''}
        </div>
      </div>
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
        return renderFrontMatterProofHtml(p, fallbackMap, book.layoutConfig.bindingStyle === 'thread', resolveBookLayoutOptions(book.layoutConfig).openDirection);
      }

      const vm = normalizeCompiledPage(p, idx);
      const resolvedBookTitle =
        vm.headerTitle || book.headerName || book.bookName;
      const resolvedVolume = (book.volumeNo ?? '').trim();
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
          .map((tp, idx) => {
            const spouseCaption = layout.showTreeSpouse
              ? formatDiaoxianSpouseCaption(p.treePersons?.[idx]?.spousesText, 12)
              : undefined;
            return `<div style="margin-left:${tp.indentLevel * PROOF_TREE_INDENT_STEP_PX}px; padding:4px 0; font-size:13px;">
                <span style="color:#8c2d25;">${escapeProofHtml(tp.generationLabel)}</span> <strong>${escapeProofHtml(tp.name)}</strong> ${tp.rank ? `(${escapeProofHtml(tp.rank)})` : ''} ${spouseCaption ? `<span style="color:#5c544d; font-size:12px;">${escapeProofHtml(spouseCaption)}</span>` : ''}
              </div>`;
          })
          .join('');
        body = `<h2 style="font-size:18px; margin-bottom:12px;">${escapeProofHtml(p.title || '吊线图')}</h2><div>${items}</div>`;
      } else if (vm.type === 'lineage_table') {
        const showBio = layout.showBiography ?? true;
        const items = vm.lineageEntries
          .map((e, idx) => {
            const rawEntry = p.lineageEntries?.[idx];
            const detailHtml =
              showBio && e.summaryText
                ? tokenizeBiographyWithBoldNames(
                    e.summaryText,
                    rawEntry?.highlightNames,
                  )
                    .map((seg) =>
                      seg.bold
                        ? `<strong>${escapeProofHtml(seg.text)}</strong>`
                        : escapeProofHtml(seg.text),
                    )
                    .join('')
                : rawEntry
                  ? escapeProofHtml(formatSpouseFallbackLine(rawEntry)?.text ?? '')
                  : '';
            return `<div style="padding:10px 0; border-bottom:1px dashed #d6cfc4;">
                <div style="font-weight:bold; font-size:15px;">${escapeProofHtml(e.bracketGenerationLabel)} ${escapeProofHtml(e.name)} ${escapeProofHtml(e.fatherText)}</div>
                ${detailHtml ? `<div style="font-size:13px; color:#3d332a; margin-top:4px; line-height:1.7;">${detailHtml}</div>` : ''}
              </div>`;
          })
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
  ${QIJIC_FONT_CSS_URLS.map((u) => `<link rel="stylesheet" href="${u}" />`).join('\n  ')}
  <style>
    body { margin: 0; padding: 24px; background: #e9e6df; font-family: ${fontCss}; color: #111827; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    ${getTraditionalBanxinCss()}
    .book-page { width: 680px; min-height: 956px; margin: 0 auto 24px; background: #ffffff; border: 1px solid #d1d5db; padding: 28px 32px; box-sizing: border-box; display: flex; flex-direction: column; page-break-after: always; box-shadow: 0 6px 24px rgba(15, 23, 42, 0.08); -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .modern-frame { flex: 1; display: flex; flex-direction: column; border: ${frameBorderCss}; padding: ${layout.borderStyle === 'none' ? '0' : '22px 26px'}; box-sizing: border-box; }
    .fm-page { padding: 36px; }
    .fm-modern { background: #FAFAF8; color: #1F2933; }
    .fm-frame { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: space-between; text-align: center; padding: 52px 40px; box-sizing: border-box; }
    .fm-modern .fm-frame { border-top: 1px solid #1F2933; border-bottom: 1px solid #1F2933; }
    .fm-eyebrow { min-height: 22px; font-size: 14px; letter-spacing: 5px; opacity: 0.75; }
    .fm-center { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px; width: 100%; }
    .fm-volume { min-height: 24px; font-size: 14px; letter-spacing: 4px; padding-top: 10px; border-top: 1px solid currentColor; opacity: 0.8; }
    .fm-rule-mark { width: 48px; border-top: 1px solid currentColor; opacity: 0.4; }
    .fm-foot-stack { display: flex; flex-direction: column; align-items: center; gap: 6px; min-height: 36px; justify-content: flex-end; }
    .fm-custody { font-size: 13px; letter-spacing: 3px; opacity: 0.75; }
    .fm-copyright-frame { align-items: stretch; text-align: left; }
    .fm-cr-head { text-align: center; font-size: 15px; font-weight: 600; letter-spacing: 6px; padding-bottom: 14px; border-bottom: 1px solid currentColor; opacity: 0.85; }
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

import { EDITOR_CSS_PX_PER_MM } from '../../books/domain/bookTypesettingSpec';
import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';
import type { ArticleWritingMode } from '../extensions/ArticleDocument';
import {
  computeVerticalPrintSliceRightOffset,
  computeVerticalStageWidth,
} from './articleVerticalLayout';

export interface PaginatedPdfSpec {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
  marginLeft?: number;
  marginRight?: number;
  paperWidthMm?: number;
  paperHeightMm?: number;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const UNITY_ZOOM_TOLERANCE = 0.002;

function resolvePrintGeometry(spec: PaginatedPdfSpec): {
  widthMm: number;
  heightMm: number;
  pageSizeCss: string;
  printZoom: number;
} {
  const widthMm =
    spec.paperWidthMm && spec.paperWidthMm > 0 ? spec.paperWidthMm : A4_WIDTH_MM;
  const heightMm =
    spec.paperHeightMm && spec.paperHeightMm > 0
      ? spec.paperHeightMm
      : A4_HEIGHT_MM;
  const isA4 = widthMm === A4_WIDTH_MM && heightMm === A4_HEIGHT_MM;
  const scaleX = (widthMm * EDITOR_CSS_PX_PER_MM) / Math.max(1, spec.pageWidth);
  const scaleY = (heightMm * EDITOR_CSS_PX_PER_MM) / Math.max(1, spec.pageHeight);
  const rawZoom = Math.min(scaleX, scaleY);
  const printZoom =
    Math.abs(rawZoom - 1) <= UNITY_ZOOM_TOLERANCE
      ? 1
      : Math.round(rawZoom * 10000) / 10000;
  return {
    widthMm,
    heightMm,
    pageSizeCss: isA4 ? 'A4 portrait' : `${widthMm}mm ${heightMm}mm`,
    printZoom,
  };
}

export function sanitizePdfFileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || '未命名谱文';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function buildVectorPrintDocumentHtml(params: {
  stageHtml: string;
  headStylesHtml: string;
  pageCount: number;
  title: string;
  writingMode?: ArticleWritingMode;
  spec?: PaginatedPdfSpec;
}): string {
  const {
    stageHtml,
    headStylesHtml,
    pageCount,
    title,
    writingMode = 'horizontal',
    spec = PAGINATED_SHEET_SPEC,
  } = params;

  const safeCount = Math.max(1, Math.floor(pageCount));
  const stride = spec.pageHeight + spec.pageGap;
  const { widthMm, heightMm, pageSizeCss, printZoom } = resolvePrintGeometry(spec);
  const escapedTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const marginLeft = spec.marginLeft ?? PAGINATED_SHEET_SPEC.marginLeft;
  const marginRight = spec.marginRight ?? PAGINATED_SHEET_SPEC.marginRight;
  const verticalProseWidth = Math.max(
    180,
    spec.pageWidth - marginLeft - marginRight,
  );
  const sheetsHtml =
    writingMode === 'vertical'
      ? Array.from({ length: safeCount }, (_, idx) => {
          const totalWidth = computeVerticalStageWidth(
            safeCount,
            verticalProseWidth,
            { marginLeft, marginRight },
          );
          const rightOffset = computeVerticalPrintSliceRightOffset(
            idx,
            verticalProseWidth,
          );
          return `<div class="puwen-print-sheet" data-print-page="${idx + 1}">
  <div class="puwen-print-viewport" style="width:${spec.pageWidth}px;height:${spec.pageHeight}px;">
    <div class="puwen-print-offset-vertical" style="width:${totalWidth}px;height:${spec.pageHeight}px;right:-${rightOffset}px;">
      ${stageHtml}
    </div>
  </div>
</div>`;
        }).join('\n')
      : Array.from({ length: safeCount }, (_, idx) => {
          const offsetTop = idx * stride;
          return `<div class="puwen-print-sheet" data-print-page="${idx + 1}">
  <div class="puwen-print-viewport" style="width:${spec.pageWidth}px;height:${spec.pageHeight}px;">
    <div class="puwen-print-offset" style="top:-${offsetTop}px;width:${spec.pageWidth}px;">
      ${stageHtml}
    </div>
  </div>
</div>`;
        }).join('\n');

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <title>${escapedTitle || '未命名谱文'}</title>
  ${headStylesHtml}
  <style>
    @page {
      size: ${pageSizeCss};
      margin: 0;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: #ffffff !important;
      color: #111827 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .puwen-print-sheet {
      width: ${widthMm}mm;
      height: ${heightMm}mm;
      overflow: hidden;
      background: #ffffff;
      display: flex;
      align-items: flex-start;
      justify-content: center;
      page-break-after: always;
      break-after: page;
    }
    .puwen-print-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .puwen-print-viewport {
      position: relative;
      overflow: hidden;
      flex-shrink: 0;
      zoom: ${printZoom};
    }
    .puwen-print-offset {
      position: relative;
      left: 0;
    }
    .puwen-print-offset-vertical {
      position: absolute;
      top: 0;
    }
    [data-no-print="true"] {
      display: none !important;
    }
  </style>
</head>
<body>
${sheetsHtml}
</body>
</html>`;
}

/**
 * Prints the live paginated article stage via an isolated hidden iframe with
 * per-page A4 viewport slicing so browser Print / Save-as-PDF outputs clean
 * selectable vector text matching Edit & Preview 1:1 (ADR-0065 / ADR-0067).
 */
export function printPaginatedStageVector(params: {
  stageEl: HTMLElement;
  pageCount: number;
  title: string;
  writingMode?: ArticleWritingMode;
  spec?: PaginatedPdfSpec;
}): void {
  const {
    stageEl,
    pageCount,
    title,
    writingMode = 'horizontal',
    spec = PAGINATED_SHEET_SPEC,
  } = params;

  const clone = stageEl.cloneNode(true) as HTMLElement;
  clone.classList.add('puwen-pdf-capturing');
  clone.style.zoom = '1';
  clone.style.margin = '0';

  const headStylesHtml = Array.from(
    document.head.querySelectorAll('style, link[rel="stylesheet"]'),
  )
    .map((el) => el.outerHTML)
    .join('\n');

  const html = buildVectorPrintDocumentHtml({
    stageHtml: clone.outerHTML,
    headStylesHtml,
    pageCount,
    title,
    writingMode,
    spec,
  });

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.style.visibility = 'hidden';

  document.body.appendChild(iframe);

  const cleanup = () => {
    if (iframe.parentNode) {
      iframe.parentNode.removeChild(iframe);
    }
  };

  const triggerPrint = () => {
    const win = iframe.contentWindow;
    if (!win) {
      cleanup();
      return;
    }
    win.addEventListener('afterprint', cleanup, { once: true });
    win.focus();
    win.print();
    window.setTimeout(cleanup, 60_000);
  };

  iframe.onload = () => {
    const doc = iframe.contentDocument;
    const fontsReady = doc && 'fonts' in doc ? doc.fonts.ready : Promise.resolve();
    fontsReady.finally(() => {
      window.setTimeout(triggerPrint, 80);
    });
  };

  const doc = iframe.contentDocument;
  if (!doc) {
    cleanup();
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();
}

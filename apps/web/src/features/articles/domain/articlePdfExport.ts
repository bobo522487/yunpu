import { PAGINATED_SHEET_SPEC } from '../extensions/createArticleExtensions';

export interface PaginatedPdfSpec {
  pageWidth: number;
  pageHeight: number;
  pageGap: number;
}

export interface PageSliceRect {
  pageNumber: number;
  sourceY: number;
  sourceHeight: number;
  sourceWidth: number;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
// 297mm at 96dpi = 1122.52px; 1122.52 / 1020 ≈ 1.1005 (fits 210mm = 793.7px cleanly since 720 * 1.1005 = 792.36px)
const A4_PRINT_ZOOM = 1.1005;

export function sanitizePdfFileName(title: string): string {
  const cleaned = title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const base = cleaned || '未命名谱文';
  return base.toLowerCase().endsWith('.pdf') ? base : `${base}.pdf`;
}

export function computePaginatedTotalHeight(
  pageCount: number,
  spec: PaginatedPdfSpec = PAGINATED_SHEET_SPEC,
): number {
  const safeCount = Math.max(1, Math.floor(pageCount));
  return safeCount * spec.pageHeight + (safeCount - 1) * spec.pageGap;
}

export function computePageSliceRects(
  pageCount: number,
  spec: PaginatedPdfSpec = PAGINATED_SHEET_SPEC,
  pixelRatio = 1,
): PageSliceRect[] {
  const safeCount = Math.max(1, Math.floor(pageCount));
  const stride = spec.pageHeight + spec.pageGap;
  const rects: PageSliceRect[] = [];
  for (let idx = 0; idx < safeCount; idx += 1) {
    rects.push({
      pageNumber: idx + 1,
      sourceY: Math.round(idx * stride * pixelRatio),
      sourceHeight: Math.round(spec.pageHeight * pixelRatio),
      sourceWidth: Math.round(spec.pageWidth * pixelRatio),
    });
  }
  return rects;
}

async function waitForStageAssets(stageEl: HTMLElement): Promise<void> {
  if (typeof document !== 'undefined' && 'fonts' in document) {
    try {
      await document.fonts.ready;
    } catch {
      // ignore font loading errors
    }
  }

  const images = Array.from(stageEl.querySelectorAll('img'));
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete) {
            resolve();
            return;
          }
          const done = () => {
            img.removeEventListener('load', done);
            img.removeEventListener('error', done);
            resolve();
          };
          img.addEventListener('load', done);
          img.addEventListener('error', done);
        }),
    ),
  );
}

/**
 * Exports the live paginated article stage (BanxinPageOverlay + tiptap-pagination-plus)
 * directly to a downloadable A4 PDF file (210mm x 297mm full-bleed, ADR-0065).
 */
export async function exportPaginatedStageToPdf(params: {
  stageEl: HTMLElement;
  pageCount: number;
  title: string;
  spec?: PaginatedPdfSpec;
  pixelRatio?: number;
}): Promise<void> {
  const {
    stageEl,
    pageCount,
    title,
    spec = PAGINATED_SHEET_SPEC,
    pixelRatio = 2,
  } = params;

  const safeCount = Math.max(1, Math.floor(pageCount));
  const totalHeight = computePaginatedTotalHeight(safeCount, spec);
  const slices = computePageSliceRects(safeCount, spec, pixelRatio);

  const [{ toCanvas }, { jsPDF }] = await Promise.all([
    import('html-to-image'),
    import('jspdf'),
  ]);

  stageEl.classList.add('puwen-pdf-capturing');
  try {
    await waitForStageAssets(stageEl);

    const masterCanvas = await toCanvas(stageEl, {
      width: spec.pageWidth,
      height: totalHeight,
      pixelRatio,
      backgroundColor: '#ffffff',
      cacheBust: true,
      style: {
        zoom: '1',
        margin: '0',
      },
      filter: (node) => {
        if (node instanceof HTMLElement) {
          if (node.dataset.noPrint === 'true') return false;
          if (node.classList.contains('column-resize-handle')) return false;
        }
        return true;
      },
    });

    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });

    const pageCanvas = document.createElement('canvas');
    const pageCtx = pageCanvas.getContext('2d');
    if (!pageCtx) {
      throw new Error('Canvas 2D context unavailable');
    }

    for (let i = 0; i < slices.length; i += 1) {
      const slice = slices[i];
      pageCanvas.width = slice.sourceWidth;
      pageCanvas.height = slice.sourceHeight;
      pageCtx.fillStyle = '#ffffff';
      pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);

      const availableHeight = Math.max(
        0,
        Math.min(slice.sourceHeight, masterCanvas.height - slice.sourceY),
      );
      if (availableHeight > 0) {
        pageCtx.drawImage(
          masterCanvas,
          0,
          slice.sourceY,
          Math.min(slice.sourceWidth, masterCanvas.width),
          availableHeight,
          0,
          0,
          Math.min(slice.sourceWidth, masterCanvas.width),
          availableHeight,
        );
      }

      if (i > 0) {
        pdf.addPage('a4', 'portrait');
      }
      const imgData = pageCanvas.toDataURL('image/jpeg', 0.95);
      pdf.addImage(imgData, 'JPEG', 0, 0, A4_WIDTH_MM, A4_HEIGHT_MM, undefined, 'FAST');
    }

    pdf.save(sanitizePdfFileName(title));
  } finally {
    stageEl.classList.remove('puwen-pdf-capturing');
  }
}

export function buildVectorPrintDocumentHtml(params: {
  stageHtml: string;
  headStylesHtml: string;
  pageCount: number;
  title: string;
  spec?: PaginatedPdfSpec;
}): string {
  const {
    stageHtml,
    headStylesHtml,
    pageCount,
    title,
    spec = PAGINATED_SHEET_SPEC,
  } = params;

  const safeCount = Math.max(1, Math.floor(pageCount));
  const stride = spec.pageHeight + spec.pageGap;
  const escapedTitle = title
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const sheetsHtml = Array.from({ length: safeCount }, (_, idx) => {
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
      size: A4 portrait;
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
      width: ${A4_WIDTH_MM}mm;
      height: ${A4_HEIGHT_MM}mm;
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
      zoom: ${A4_PRINT_ZOOM};
    }
    .puwen-print-offset {
      position: relative;
      left: 0;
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
 * selectable vector text matching Edit & Preview 1:1 (ADR-0065).
 */
export function printPaginatedStageVector(params: {
  stageEl: HTMLElement;
  pageCount: number;
  title: string;
  spec?: PaginatedPdfSpec;
}): void {
  const { stageEl, pageCount, title, spec = PAGINATED_SHEET_SPEC } = params;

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

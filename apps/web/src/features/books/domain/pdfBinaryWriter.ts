/**
 * 零依赖标准 PDF 1.4 二进制组装器（ADR-0110）。
 * 将逐页高分辨率 JPEG 字节流按精确物理尺寸（pt）封装为标准多页 PDF 文档，
 * 可在浏览器内置 PDF 阅读器、Adobe Acrobat、macOS 预览及印厂软件中原生打开。
 */

export interface PdfJpegPageInput {
  jpegBytes: Uint8Array;
  pixelWidth: number;
  pixelHeight: number;
  widthPt: number;
  heightPt: number;
}

export interface PdfOutlineItem {
  title: string;
  /** 0-based page index in the PDF pages array */
  pageIndex: number;
}

export interface PdfDocumentOptions {
  title?: string;
  creator?: string;
  outlines?: PdfOutlineItem[];
}

const ASCII = new TextEncoder();

function encodeUtf16BeHex(text: string): string {
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    hex += code.toString(16).toUpperCase().padStart(4, '0');
  }
  return `<${hex}>`;
}

function concatChunks(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export function dataUrlToBytes(dataUrl: string): Uint8Array {
  const commaIdx = dataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function mmToPt(mm: number): number {
  return Number(((mm * 72) / 25.4).toFixed(2));
}

export function buildPdfDocument(
  pages: PdfJpegPageInput[],
  options: PdfDocumentOptions = {},
): Uint8Array {
  const safePages = pages.length > 0 ? pages : [];
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0]; // index 0 = free entry
  let cursor = 0;

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    cursor += bytes.byteLength;
  };
  const pushStr = (str: string) => pushBytes(ASCII.encode(str));

  // PDF 1.4 Header + binary marker comment
  pushBytes(
    new Uint8Array([
      0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, // %PDF-1.4\n
      0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a, // % binary comment
    ]),
  );

  // Reserve object numbers:
  // 1 = Catalog, 2 = Pages, 3 = Info
  // Each page i uses: imgObj = 4 + i*3, contentObj = 5 + i*3, pageObj = 6 + i*3
  // Optional Outlines: root = 4 + N*3, items = root + 1 .. root + M
  const pageObjIds: number[] = [];
  for (let i = 0; i < safePages.length; i++) {
    pageObjIds.push(6 + i * 3);
  }
  const validOutlines = (options.outlines ?? []).filter(
    (item) =>
      item.title.trim().length > 0 &&
      item.pageIndex >= 0 &&
      item.pageIndex < safePages.length,
  );
  const outlinesRootId =
    validOutlines.length > 0 ? 4 + safePages.length * 3 : null;

  const startObj = (objNum: number) => {
    offsets[objNum] = cursor;
    pushStr(`${objNum} 0 obj\n`);
  };
  const endObj = () => pushStr('\nendobj\n');

  // 1: Catalog
  startObj(1);
  pushStr(
    outlinesRootId !== null
      ? `<< /Type /Catalog /Pages 2 0 R /Outlines ${outlinesRootId} 0 R >>`
      : '<< /Type /Catalog /Pages 2 0 R >>',
  );
  endObj();

  // 2: Pages
  startObj(2);
  pushStr(
    `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageObjIds.length} >>`,
  );
  endObj();

  // 3: Info
  startObj(3);
  const titleHex = encodeUtf16BeHex(options.title || '云谱电子谱书');
  const creatorHex = encodeUtf16BeHex(options.creator || '云谱修谱排版引擎');
  pushStr(`<< /Title ${titleHex} /Creator ${creatorHex} /Producer ${creatorHex} >>`);
  endObj();

  // Pages
  for (let i = 0; i < safePages.length; i++) {
    const page = safePages[i];
    const imgObjId = 4 + i * 3;
    const contentObjId = 5 + i * 3;
    const pageObjId = 6 + i * 3;

    // Image XObject (DCTDecode / JPEG)
    startObj(imgObjId);
    pushStr(
      `<< /Type /XObject /Subtype /Image /Width ${Math.round(page.pixelWidth)} /Height ${Math.round(page.pixelHeight)} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.byteLength} >>\nstream\n`,
    );
    pushBytes(page.jpegBytes);
    pushStr('\nendstream');
    endObj();

    // Content stream drawing image to full MediaBox
    const contentStream = `q\n${page.widthPt} 0 0 ${page.heightPt} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = ASCII.encode(contentStream);
    startObj(contentObjId);
    pushStr(`<< /Length ${contentBytes.byteLength} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr('endstream');
    endObj();

    // Page object
    startObj(pageObjId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.widthPt} ${page.heightPt}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>`,
    );
    endObj();
  }

  // Optional PDF Outlines (sidebar bookmarks)
  if (outlinesRootId !== null) {
    const firstId = outlinesRootId + 1;
    const lastId = outlinesRootId + validOutlines.length;
    startObj(outlinesRootId);
    pushStr(
      `<< /Type /Outlines /First ${firstId} 0 R /Last ${lastId} 0 R /Count ${validOutlines.length} >>`,
    );
    endObj();

    for (let k = 0; k < validOutlines.length; k++) {
      const item = validOutlines[k];
      const itemId = firstId + k;
      const prevPart = k > 0 ? ` /Prev ${itemId - 1} 0 R` : '';
      const nextPart =
        k < validOutlines.length - 1 ? ` /Next ${itemId + 1} 0 R` : '';
      const destPageObjId = pageObjIds[item.pageIndex];
      startObj(itemId);
      pushStr(
        `<< /Title ${encodeUtf16BeHex(item.title.trim())} /Parent ${outlinesRootId} 0 R${prevPart}${nextPart} /Dest [${destPageObjId} 0 R /Fit] >>`,
      );
      endObj();
    }
  }

  // XRef table
  const xrefOffset = cursor;
  const totalObjects =
    4 +
    safePages.length * 3 +
    (outlinesRootId !== null ? 1 + validOutlines.length : 0);
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr('0000000000 65535 f \n');
  for (let id = 1; id < totalObjects; id++) {
    const off = offsets[id] ?? 0;
    pushStr(`${String(off).padStart(10, '0')} 00000 n \n`);
  }

  // Trailer
  pushStr(
    `trailer\n<< /Size ${totalObjects} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return concatChunks(chunks);
}

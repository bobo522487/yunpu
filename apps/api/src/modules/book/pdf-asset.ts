export const MAX_BOOK_PDF_BYTES = 50 * 1024 * 1024;
const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

export function buildBookEditionPdfObjectKey(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `projects/${projectId}/books/${bookId}/editions/${editionId}.pdf`;
}

export function isValidPdfBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < PDF_MAGIC_BYTES.length) return false;
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i += 1) {
    if (bytes[i] !== PDF_MAGIC_BYTES[i]) return false;
  }
  return true;
}

export function buildBookEditionPdfFileName(
  bookName: string,
  volumeNo?: string | null,
): string {
  const baseName = volumeNo ? `${bookName}-${volumeNo}` : bookName;
  const safeName = baseName.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "谱书";
  return `${safeName}.pdf`;
}

export function buildBookEditionPrintPdfObjectKey(
  projectId: string,
  bookId: string,
  editionId: string,
): string {
  return `projects/${projectId}/books/${bookId}/editions/${editionId}-print.pdf`;
}

export function buildBookEditionPrintPdfFileName(
  bookName: string,
  volumeNo?: string | null,
): string {
  const baseName = volumeNo ? `${bookName}-${volumeNo}` : bookName;
  const safeName = baseName.replace(/[\\/:*?"<>|\r\n]+/g, "_").trim() || "谱书";
  return `${safeName}-印刷级.pdf`;
}

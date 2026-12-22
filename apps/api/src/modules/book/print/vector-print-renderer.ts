import type {
  AlignmentAuditReport,
  BookDisplayList,
  FallbackGlyphAuditEntry,
  PrintPageBoxSpec,
} from "@yunpu/book-engine";
import { replayDisplayListToPrintPdf } from "./display-list-replay";

export interface PrintBookRenderInput {
  bookName: string;
  editor?: string;
  displayList: BookDisplayList;
  /** Full-book four-sided bleed in mm (default 3 mm per ADR-0152). */
  bleedMm?: number;
  /** Whether to draw 0.25 pt corner crop marks outside BleedBox (default false). */
  includeCropMarks?: boolean;
  /** Optional custom fonts/ICC directory override. */
  fontsDir?: string;
  /** Optional async image loader for converting embedded photos to 300 DPI CMYK. */
  resolveImageBytes?: (imageRef: string) => Promise<Buffer | null>;
}

export interface PrintBookRenderResult {
  pdfBuffer: Buffer;
  pageCount: number;
  boxSpec: PrintPageBoxSpec;
  bleedAudit: AlignmentAuditReport;
  fontsUsed: string[];
  fallbackGlyphs: FallbackGlyphAuditEntry[];
}

/**
 * Generates a prepress PDF/X-4 CMYK vector PDF from a recorded `BookDisplayList`
 * (ADR-0152 Slice B: single-source-of-truth frontend layout -> deterministic server CMYK replay).
 */
export async function renderPrintReadyBookPdf(
  input: PrintBookRenderInput,
): Promise<PrintBookRenderResult> {
  return replayDisplayListToPrintPdf(input);
}

import type {
  AlignmentAuditReport,
  BookDisplayList,
  FallbackGlyphAuditEntry,
  MissingImageAuditEntry,
  PrintPageBoxSpec,
} from "@yunpu/book-engine";
import { replayDisplayListToPrintPdf } from "./display-list-replay";

export interface PrintBookRenderInput {
  bookName: string;
  editor?: string;
  displayList: BookDisplayList;
  /**
   * Output profile (ADR-0152 Slice D):
   * - `"print"` (default): PDF/X-4 CMYK, 300 DPI lossless ZIP images, 3 mm bleed, optional crop+registration marks.
   * - `"digital"`: sRGB 120 DPI JPEG images, 0 mm bleed, searchable vector text layer for WeChat/Miniprogram.
   */
  profile?: "print" | "digital";
  /** Full-book four-sided bleed in mm (default 3 mm for print, 0 mm for digital). */
  bleedMm?: number;
  /** Whether to draw 0.25 pt corner trim marks + 4-edge registration marks outside BleedBox (print only, default false). */
  includeCropMarks?: boolean;
  /** Optional custom fonts/ICC directory override. */
  fontsDir?: string;
  /** Optional async image loader for converting embedded photos. */
  resolveImageBytes?: (imageRef: string) => Promise<Buffer | null>;
}

export interface PrintBookRenderResult {
  pdfBuffer: Buffer;
  pageCount: number;
  boxSpec: PrintPageBoxSpec;
  bleedAudit: AlignmentAuditReport;
  fontsUsed: string[];
  fallbackGlyphs: FallbackGlyphAuditEntry[];
  missingImages: MissingImageAuditEntry[];
}

/**
 * Generates a print-ready PDF/X-4 CMYK PDF or a digital/share sRGB PDF from a recorded
 * `BookDisplayList` (ADR-0152 Slice B & D: single-source-of-truth frontend layout -> deterministic server replay).
 */
export async function renderPrintReadyBookPdf(
  input: PrintBookRenderInput,
): Promise<PrintBookRenderResult> {
  return replayDisplayListToPrintPdf(input);
}

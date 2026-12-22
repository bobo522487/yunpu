import { inflateSync } from "node:zlib";

const MAX_INFLATED_STREAM_BYTES = 16 * 1024 * 1024;

export interface InspectedPdfPageBoxes {
  pageIndex: number;
  mediaBox: number[] | null;
  bleedBox: number[] | null;
  trimBox: number[] | null;
}

export interface PdfBinaryInspectionResult {
  pdfVersion: string | null;
  pageCount: number;
  hasDeviceRgb: boolean;
  hasRgbStreamOperators: boolean;
  hasDeviceCmyk: boolean;
  hasK100BlackOperators: boolean;
  hasPdfX4OutputIntent: boolean;
  hasPdfX4XmpMetadata: boolean;
  hasOutputConditionJc200103: boolean;
  hasEmbeddedFontFiles: boolean;
  imageXObjectCount: number;
  nonCmykImageCount: number;
  pageBoxes: InspectedPdfPageBoxes[];
}

function parseBoxArray(dictText: string, key: string): number[] | null {
  const match = new RegExp(`/${key}\\s*\\[([^\\]]+)\\]`).exec(dictText);
  if (!match) return null;
  const nums = match[1]
    .trim()
    .split(/\s+/)
    .map((v) => Number(v));
  if (nums.length !== 4 || nums.some((n) => !Number.isFinite(n))) {
    return null;
  }
  return nums;
}

function extractDecompressedContentStreams(latin1: string): string[] {
  const streams: string[] = [];
  const objRegex =
    /\d+\s+\d+\s+obj\s*<<([\s\S]*?)>>\s*stream\r?\n([\s\S]*?)\r?\nendstream/g;

  for (const match of latin1.matchAll(objRegex)) {
    const dict = match[1];
    // Skip embedded font binaries, ICC profiles, XMP XML metadata, and image XObjects
    if (
      /\/Subtype\s*\/(?:Image|XML)\b/.test(dict) ||
      /\/Length1\b/.test(dict) ||
      /\/N\s+4\b/.test(dict)
    ) {
      continue;
    }
    const rawStream = Buffer.from(match[2], "latin1");
    if (/\/Filter\s*\/FlateDecode\b/.test(dict)) {
      try {
        streams.push(
          inflateSync(rawStream, {
            maxOutputLength: MAX_INFLATED_STREAM_BYTES,
          }).toString("latin1"),
        );
      } catch {
        // Non-content or unsupported predictor stream; skip safely
      }
    } else {
      streams.push(match[2]);
    }
  }
  return streams;
}

/**
 * Inspects a generated PDF binary buffer to verify ADR-0152 print invariants:
 * - PDF 1.6+ header, PDF/X-4 OutputIntent (`GTS_PDFX` / `JC200103`) & XMP `/Metadata`
 * - Zero `/DeviceRGB` color space dictionaries or `rg`/`RG` stream operators
 * - Pure `/DeviceCMYK` & K100 single-black (`0 0 0 1 scn`/`SCN` or `k`/`K`)
 * - Every embedded `/Subtype /Image` XObject uses `/DeviceCMYK`
 * - Explicit `/MediaBox`, `/BleedBox`, `/TrimBox` per page
 * - Embedded font subsets (`/FontFile`, `/FontFile2`, `/FontFile3`)
 */
export function inspectPrintPdfBinary(
  pdfBuffer: Buffer,
): PdfBinaryInspectionResult {
  const latin1 = pdfBuffer.toString("latin1");
  const headerMatch = /^%PDF-(\d+\.\d+)/.exec(latin1);
  const pdfVersion = headerMatch ? headerMatch[1] : null;

  const contentStreams = extractDecompressedContentStreams(latin1);
  const joinedStreams = contentStreams.join("\n");

  const hasDeviceRgb =
    /\/DeviceRGB\b/.test(latin1) || /\/DeviceRGB\b/.test(joinedStreams);
  const hasDeviceCmyk =
    /\/DeviceCMYK\b/.test(latin1) || /\/DeviceCMYK\b/.test(joinedStreams);
  const hasPdfX4OutputIntent =
    /\/OutputIntents\b/.test(latin1) &&
    /\/S\s*\/GTS_PDFX\b/.test(latin1) &&
    /\/DestOutputProfile\b/.test(latin1);
  const hasPdfX4XmpMetadata =
    /\/Type\s*\/Metadata\b/.test(latin1) &&
    latin1.includes("pdfxid:GTS_PDFXVersion") &&
    latin1.includes("PDF/X-4");
  const hasOutputConditionJc200103 =
    latin1.includes("JC200103") || latin1.includes("Japan Color 2001 Coated");
  const hasEmbeddedFontFiles = /\/FontFile[23]?\b/.test(latin1);

  const hasRgbStreamOperators =
    /(?:^|\s)[0-9.]+\s+[0-9.]+\s+[0-9.]+\s+(?:rg|RG)(?:\s|$)/.test(
      joinedStreams,
    );
  const hasK100BlackOperators =
    /(?:^|\s)0(?:\.0+)?\s+0(?:\.0+)?\s+0(?:\.0+)?\s+1(?:\.0+)?\s+(?:scn|SCN|k|K)(?:\s|$)/.test(
      joinedStreams,
    );

  // Inspect every `/Subtype /Image` object individually to ensure DeviceCMYK
  let imageXObjectCount = 0;
  let nonCmykImageCount = 0;
  const imgObjRegex = /\d+\s+\d+\s+obj\s*<<([\s\S]*?)>>\s*stream/g;
  for (const match of latin1.matchAll(imgObjRegex)) {
    const dict = match[1];
    if (!/\/Subtype\s*\/Image\b/.test(dict)) continue;
    imageXObjectCount += 1;
    if (!/\/ColorSpace\s*\/DeviceCMYK\b/.test(dict)) {
      nonCmykImageCount += 1;
    }
  }

  // Extract every `/Type /Page` object dictionary (excluding `/Type /Pages`)
  const pageBoxes: InspectedPdfPageBoxes[] = [];
  const pageObjRegex =
    /\d+\s+\d+\s+obj\s*<<([\s\S]*?\/Type\s*\/Page(?!s)\b[\s\S]*?)>>\s*endobj/g;
  let pageIndex = 0;
  for (const match of latin1.matchAll(pageObjRegex)) {
    const dict = match[1];
    pageBoxes.push({
      pageIndex,
      mediaBox: parseBoxArray(dict, "MediaBox"),
      bleedBox: parseBoxArray(dict, "BleedBox"),
      trimBox: parseBoxArray(dict, "TrimBox"),
    });
    pageIndex += 1;
  }

  return {
    pdfVersion,
    pageCount: pageBoxes.length,
    hasDeviceRgb,
    hasRgbStreamOperators,
    hasDeviceCmyk,
    hasK100BlackOperators,
    hasPdfX4OutputIntent,
    hasPdfX4XmpMetadata,
    hasOutputConditionJc200103,
    hasEmbeddedFontFiles,
    imageXObjectCount,
    nonCmykImageCount,
    pageBoxes,
  };
}

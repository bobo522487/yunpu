import { inflateSync } from "node:zlib";

const MAX_INFLATED_STREAM_BYTES = 16 * 1024 * 1024;

const PT_PER_MM = 72 / 25.4;

export interface InspectedBleedDeltasMm {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface InspectedPdfPageBoxes {
  pageIndex: number;
  mediaBox: number[] | null;
  bleedBox: number[] | null;
  trimBox: number[] | null;
  bleedDeltasMm: InspectedBleedDeltasMm | null;
}

export interface PdfBinaryInspectionResult {
  pdfVersion: string | null;
  pageCount: number;
  hasDeviceRgb: boolean;
  hasRgbStreamOperators: boolean;
  hasDeviceCmyk: boolean;
  hasK100BlackOperators: boolean;
  hasNonBlackCmykOperators: boolean;
  hasRegistrationColorOperators: boolean;
  pageTextOpCounts: number[];
  pageVectorOpCounts: number[];
  hasPdfX4OutputIntent: boolean;
  hasPdfX4XmpMetadata: boolean;
  hasOutputConditionJc200103: boolean;
  hasEmbeddedFontFiles: boolean;
  imageXObjectCount: number;
  nonCmykImageCount: number;
  flateCmykImageCount: number;
  dctCmykImageCount: number;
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

function extractStreamPayload(
  latin1: string,
  dict: string,
  streamStartIdx: number,
  fallbackRaw: string,
): Buffer {
  const lengthMatch = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(dict);
  if (lengthMatch) {
    const len = Number(lengthMatch[1]);
    if (
      Number.isFinite(len) &&
      len >= 0 &&
      streamStartIdx + len <= latin1.length
    ) {
      return Buffer.from(
        latin1.slice(streamStartIdx, streamStartIdx + len),
        "latin1",
      );
    }
  }
  return Buffer.from(fallbackRaw, "latin1");
}

function extractDecompressedContentStreamMap(
  latin1: string,
): Map<number, string> {
  const streamByObjId = new Map<number, string>();
  const objStreamRegex =
    /(\d+)\s+\d+\s+obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream\r?\n/g;

  for (const match of latin1.matchAll(objStreamRegex)) {
    const objId = Number(match[1]);
    const dict = match[2];
    if (
      /\/Subtype\s*\/(?:Image|XML)\b/.test(dict) ||
      /\/Length1\b/.test(dict) ||
      /\/N\s+4\b/.test(dict)
    ) {
      continue;
    }
    const streamStartIdx = (match.index ?? 0) + match[0].length;
    const endIdx = latin1.indexOf("endstream", streamStartIdx);
    if (endIdx < 0) continue;
    const fallbackRaw = latin1
      .slice(streamStartIdx, endIdx)
      .replace(/\r?\n$/, "");
    const raw = extractStreamPayload(latin1, dict, streamStartIdx, fallbackRaw);
    if (/\/Filter\s*\/FlateDecode\b/.test(dict)) {
      try {
        streamByObjId.set(
          objId,
          inflateSync(raw, {
            maxOutputLength: MAX_INFLATED_STREAM_BYTES,
          }).toString("latin1"),
        );
      } catch {
        // Non-content or unsupported predictor stream; skip safely
      }
    } else {
      streamByObjId.set(objId, raw.toString("latin1"));
    }
  }
  return streamByObjId;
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

  const streamByObjId = extractDecompressedContentStreamMap(latin1);
  const joinedStreams = Array.from(streamByObjId.values()).join("\n");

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
  const cmykOpMatches = Array.from(
    joinedStreams.matchAll(
      /(?:^|\s)([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+(?:scn|SCN|k|K)(?:\s|$)/g,
    ),
  );
  const hasNonBlackCmykOperators = cmykOpMatches.some(
    (m) => Number(m[1]) > 0.01 || Number(m[2]) > 0.01 || Number(m[3]) > 0.01,
  );
  const hasRegistrationColorOperators = cmykOpMatches.some(
    (m) =>
      Number(m[1]) >= 0.99 &&
      Number(m[2]) >= 0.99 &&
      Number(m[3]) >= 0.99 &&
      Number(m[4]) >= 0.99,
  );

  // Inspect every `/Subtype /Image` object individually for color space & compression filter
  let imageXObjectCount = 0;
  let nonCmykImageCount = 0;
  let flateCmykImageCount = 0;
  let dctCmykImageCount = 0;
  const imgObjRegex =
    /\d+\s+\d+\s+obj\s*<<((?:(?!endobj)[\s\S])*?)>>\s*stream/g;
  for (const match of latin1.matchAll(imgObjRegex)) {
    const dict = match[1];
    if (!/\/Subtype\s*\/Image\b/.test(dict)) continue;
    imageXObjectCount += 1;
    if (!/\/ColorSpace\s*\/DeviceCMYK\b/.test(dict)) {
      nonCmykImageCount += 1;
    } else {
      if (/\/Filter\s*\/FlateDecode\b/.test(dict)) {
        flateCmykImageCount += 1;
      }
      if (/\/Filter\s*\/DCTDecode\b/.test(dict)) {
        dctCmykImageCount += 1;
      }
    }
  }

  // Extract every `/Type /Page` object dictionary (excluding `/Type /Pages`)
  const pageBoxes: InspectedPdfPageBoxes[] = [];
  const pageTextOpCounts: number[] = [];
  const pageVectorOpCounts: number[] = [];
  const pageObjRegex =
    /\d+\s+\d+\s+obj\s*<<((?:(?!endobj)[\s\S])*?\/Type\s*\/Page(?!s)\b(?:(?!endobj)[\s\S])*?)>>\s*endobj/g;
  let pageIndex = 0;
  for (const match of latin1.matchAll(pageObjRegex)) {
    const dict = match[1];
    const mediaBox = parseBoxArray(dict, "MediaBox");
    const bleedBox = parseBoxArray(dict, "BleedBox");
    const trimBox = parseBoxArray(dict, "TrimBox");
    let bleedDeltasMm: InspectedBleedDeltasMm | null = null;
    if (bleedBox && trimBox) {
      bleedDeltasMm = {
        left: (trimBox[0] - bleedBox[0]) / PT_PER_MM,
        bottom: (trimBox[1] - bleedBox[1]) / PT_PER_MM,
        right: (bleedBox[2] - trimBox[2]) / PT_PER_MM,
        top: (bleedBox[3] - trimBox[3]) / PT_PER_MM,
      };
    }
    pageBoxes.push({
      pageIndex,
      mediaBox,
      bleedBox,
      trimBox,
      bleedDeltasMm,
    });
    const contentsArrayMatch = /\/Contents\s*\[([^\]]+)\]/.exec(dict);
    const contentsSingleMatch = /\/Contents\s+(\d+)\s+0\s+R/.exec(dict);
    const contentIds: number[] = [];
    if (contentsArrayMatch) {
      for (const m of contentsArrayMatch[1].matchAll(/(\d+)\s+0\s+R/g)) {
        contentIds.push(Number(m[1]));
      }
    } else if (contentsSingleMatch) {
      contentIds.push(Number(contentsSingleMatch[1]));
    }
    const streamText = contentIds
      .map((id) => streamByObjId.get(id) ?? "")
      .join("\n");
    const btMatches = streamText.match(/(?:^|\s)BT(?:\s|$)/g);
    pageTextOpCounts.push(btMatches ? btMatches.length : 0);
    const vecMatches = streamText.match(/(?:^|\s)(?:re|l|m)(?:\s|$)/g);
    pageVectorOpCounts.push(vecMatches ? vecMatches.length : 0);
    pageIndex += 1;
  }

  return {
    pdfVersion,
    pageCount: pageBoxes.length,
    hasDeviceRgb,
    hasRgbStreamOperators,
    hasDeviceCmyk,
    hasK100BlackOperators,
    hasNonBlackCmykOperators,
    hasRegistrationColorOperators,
    pageTextOpCounts,
    pageVectorOpCounts,
    hasPdfX4OutputIntent,
    hasPdfX4XmpMetadata,
    hasOutputConditionJc200103,
    hasEmbeddedFontFiles,
    imageXObjectCount,
    nonCmykImageCount,
    flateCmykImageCount,
    dctCmykImageCount,
    pageBoxes,
  };
}

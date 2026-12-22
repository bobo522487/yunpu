import {
  PRINT_CMYK_PALETTE,
  PRINT_OUTPUT_INTENT,
  type PrintPageBoxSpec,
} from "@yunpu/book-engine";
import type PDFKit from "pdfkit";
import type { PrintCmykFlateImageResult } from "./cmyk-image";

interface PdfKitInternalRef {
  compress: boolean;
  write: (data: Buffer | string) => void;
  end: () => void;
}

interface PdfKitInternalDoc {
  _root: {
    data: Record<string, unknown>;
  };
  _imageCount?: number;
  ref: (data: Record<string, unknown>) => PdfKitInternalRef;
  info: Record<string, unknown>;
  addContent: (content: string) => void;
  page: {
    dictionary: { data: Record<string, unknown> };
    xobjects: Record<string, PdfKitInternalRef>;
  };
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildPdfX4XmpMetadata(title: string): Buffer {
  const safeTitle = escapeXml(title || "Yunpu Book");
  const isoNow = new Date().toISOString();
  const xml = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/">
  <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
    <rdf:Description rdf:about=""
      xmlns:dc="http://purl.org/dc/elements/1.1/"
      xmlns:xmp="http://ns.adobe.com/xap/1.0/"
      xmlns:pdf="http://ns.adobe.com/pdf/1.3/"
      xmlns:pdfxid="http://www.npes.org/pdfx/ns/id/">
      <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${safeTitle}</rdf:li></rdf:Alt></dc:title>
      <xmp:CreatorTool>Yunpu Print-Ready Vector Engine (ADR-0152)</xmp:CreatorTool>
      <xmp:CreateDate>${isoNow}</xmp:CreateDate>
      <xmp:ModifyDate>${isoNow}</xmp:ModifyDate>
      <pdf:Trapped>False</pdf:Trapped>
      <pdfxid:GTS_PDFXVersion>${PRINT_OUTPUT_INTENT.standard}</pdfxid:GTS_PDFXVersion>
    </rdf:Description>
  </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;
  return Buffer.from(xml, "utf8");
}

/**
 * Attaches a PDF/X-4 compliant `/OutputIntents` dictionary embedding the CMYK
 * ICC profile (`Japan Color 2001 Coated` / `JC200103`) AND an ISO 15930-7
 * `/Metadata` XMP stream directly into the PDF catalog (ADR-0152 §3).
 */
export function attachPdfX4OutputIntent(
  doc: PDFKit.PDFDocument,
  iccProfileBytes: Buffer,
  documentTitle = "Yunpu Book",
): void {
  const internalDoc = doc as unknown as PdfKitInternalDoc;

  const iccStream = internalDoc.ref({
    N: 4,
    Alternate: "DeviceCMYK",
    Length: iccProfileBytes.byteLength,
  });
  iccStream.write(iccProfileBytes);
  iccStream.end();

  const outputIntentRef = internalDoc.ref({
    Type: "OutputIntent",
    S: "GTS_PDFX",
    OutputCondition: new String(PRINT_OUTPUT_INTENT.info),
    OutputConditionIdentifier: new String(
      PRINT_OUTPUT_INTENT.outputConditionIdentifier,
    ),
    RegistryName: new String(PRINT_OUTPUT_INTENT.registryName),
    Info: new String(PRINT_OUTPUT_INTENT.info),
    DestOutputProfile: iccStream,
  });
  outputIntentRef.end();

  const xmpBytes = buildPdfX4XmpMetadata(documentTitle);
  const metadataRef = internalDoc.ref({
    Type: "Metadata",
    Subtype: "XML",
    Length: xmpBytes.byteLength,
  });
  // ISO 15930-7 (PDF/X-4) requires XMP Metadata streams to remain uncompressed.
  metadataRef.compress = false;
  metadataRef.write(xmpBytes);
  metadataRef.end();

  internalDoc._root.data.OutputIntents = [outputIntentRef];
  internalDoc._root.data.Metadata = metadataRef;
  internalDoc.info.GTS_PDFXVersion = PRINT_OUTPUT_INTENT.standard;
}

/**
 * Embeds a lossless ZIP (`/Filter /FlateDecode`) 4-channel CMYK image directly
 * as a native PDF Image XObject (`/ColorSpace /DeviceCMYK`, `/BitsPerComponent 8`)
 * at top-down PDFKit coordinates `(x, y, width, height)` (ADR-0152 Slice D).
 */
export function embedCmykFlateImage(
  doc: PDFKit.PDFDocument,
  image: PrintCmykFlateImageResult,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const internalDoc = doc as unknown as PdfKitInternalDoc;
  const nextIndex = (internalDoc._imageCount ?? 0) + 1;
  internalDoc._imageCount = nextIndex;
  const label = `ICMYK${nextIndex}`;

  const imgRef = internalDoc.ref({
    Type: "XObject",
    Subtype: "Image",
    Width: image.widthPx,
    Height: image.heightPx,
    ColorSpace: "DeviceCMYK",
    BitsPerComponent: 8,
    Filter: "FlateDecode",
    Length: image.flateBuffer.byteLength,
  });
  // Buffer is already DEFLATE-compressed; disable PDFKit double-compression.
  imgRef.compress = false;
  imgRef.write(image.flateBuffer);
  imgRef.end();

  internalDoc.page.xobjects[label] = imgRef;

  doc.save();
  // PDF Image XObjects occupy unit square [0..1]x[0..1] with origin at bottom-left;
  // map into PDFKit's top-down coordinate space cleanly right-side-up.
  doc.transform(width, 0, 0, -height, x, y + height);
  internalDoc.addContent(`/${label} Do`);
  doc.restore();
}

/**
 * Writes explicit `/MediaBox`, `/BleedBox`, and `/TrimBox` entries onto the
 * active PDF page dictionary (ADR-0152 §6).
 */
export function applyPrintPageBoxes(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
): void {
  const pageData = (
    doc.page as unknown as {
      dictionary: { data: Record<string, unknown> };
    }
  ).dictionary.data;

  pageData.MediaBox = [...boxSpec.mediaBoxPt];
  pageData.BleedBox = [...boxSpec.bleedBoxPt];
  pageData.TrimBox = [...boxSpec.trimBoxPt];
}

/**
 * Draws optional 0.25 pt corner Trim Marks AND 4 edge-midpoint Registration Marks
 * (circle + crosshair) in 4-plate Registration CMYK (`C100 M100 Y100 K100`) on top
 * of page content (ADR-0152 Slice D).
 */
export function drawPrintPrepressMarks(
  doc: PDFKit.PDFDocument,
  boxSpec: PrintPageBoxSpec,
): void {
  if (!boxSpec.includeCropMarks) return;
  if (
    boxSpec.cropMarksPt.length === 0 &&
    boxSpec.registrationMarksPt.length === 0
  ) {
    return;
  }

  doc.save();
  doc.strokeColor([...PRINT_CMYK_PALETTE.registration]);

  for (const seg of boxSpec.cropMarksPt) {
    doc
      .lineWidth(seg.strokeWidthPt)
      .moveTo(seg.x1, seg.y1)
      .lineTo(seg.x2, seg.y2)
      .stroke();
  }

  for (const reg of boxSpec.registrationMarksPt) {
    doc
      .lineWidth(reg.strokeWidthPt)
      .circle(reg.cx, reg.cy, reg.radiusPt)
      .stroke();
    doc
      .lineWidth(reg.strokeWidthPt)
      .moveTo(reg.cx - reg.crosshairHalfPt, reg.cy)
      .lineTo(reg.cx + reg.crosshairHalfPt, reg.cy)
      .stroke();
    doc
      .lineWidth(reg.strokeWidthPt)
      .moveTo(reg.cx, reg.cy - reg.crosshairHalfPt)
      .lineTo(reg.cx, reg.cy + reg.crosshairHalfPt)
      .stroke();
  }

  doc.restore();
}

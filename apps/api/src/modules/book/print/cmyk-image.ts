import { PRINT_OUTPUT_INTENT } from "@yunpu/book-engine";
import sharp from "sharp";
import { resolveCmykIccProfilePath } from "./font-registry";

// 2C1G container safety: cap sharp worker concurrency & disable libvips cache
// so portrait conversions stay within tight RSS bounds (ADR-0090 / ADR-0152).
sharp.concurrency(1);
sharp.cache(false);

const MAX_INPUT_PIXELS = 40_000_000;

export interface ConvertPrintCmykImageOptions {
  /** Optional target pixel width for 300 DPI resampling. */
  targetWidthPx?: number;
  /** Optional target pixel height for 300 DPI resampling. */
  targetHeightPx?: number;
  /** Optional explicit CMYK ICC profile path. */
  iccProfilePath?: string;
  /** JPEG quality (default 92 for print-grade photographic fidelity). */
  quality?: number;
  /** Optional mounted fonts/ICC directory. */
  fontsDir?: string;
  /** Optional source-pixel crop region applied before 300 DPI resampling. */
  extract?: { left: number; top: number; width: number; height: number };
}

export interface PrintCmykImageResult {
  jpegBuffer: Buffer;
  widthPx: number;
  heightPx: number;
  channels: 4;
  dpi: number;
}

/**
 * Converts an arbitrary input image (RGB PNG/JPEG/WebP/etc.) into a true
 * 4-channel 300 DPI CMYK JPEG with embedded CMYK ICC profile (ADR-0152 §3).
 *
 * Guarantees that when embedded via `pdfkit`, the resulting PDF XObject uses
 * `/ColorSpace /DeviceCMYK` with zero `/DeviceRGB` leakage.
 */
export async function convertImageToPrintCmykJpeg(
  input: Buffer,
  options: ConvertPrintCmykImageOptions = {},
): Promise<PrintCmykImageResult> {
  const iccPath =
    options.iccProfilePath ?? resolveCmykIccProfilePath(options.fontsDir).path;
  const targetDpi = PRINT_OUTPUT_INTENT.targetImageDpi;
  const quality = options.quality ?? 92;

  let pipeline = sharp(input, {
    failOn: "none",
    limitInputPixels: MAX_INPUT_PIXELS,
  }).rotate();

  if (options.extract) {
    const srcMeta = await sharp(input, {
      failOn: "none",
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .rotate()
      .metadata();
    if (srcMeta.width && srcMeta.height) {
      const left = Math.max(
        0,
        Math.min(srcMeta.width - 1, options.extract.left),
      );
      const top = Math.max(
        0,
        Math.min(srcMeta.height - 1, options.extract.top),
      );
      const width = Math.max(
        1,
        Math.min(srcMeta.width - left, options.extract.width),
      );
      const height = Math.max(
        1,
        Math.min(srcMeta.height - top, options.extract.height),
      );
      pipeline = pipeline.extract({ left, top, width, height });
    }
  }

  // Flatten alpha onto pure white before CMYK conversion so transparent PNGs
  // never render black boxes in offset print.
  pipeline = pipeline.flatten({ background: { r: 255, g: 255, b: 255 } });

  if (options.targetWidthPx || options.targetHeightPx) {
    pipeline = pipeline.resize({
      width: options.targetWidthPx,
      height: options.targetHeightPx,
      fit: "cover",
      withoutEnlargement: false,
    });
  }

  const jpegBuffer = await pipeline
    .toColorspace("cmyk")
    .withMetadata({
      density: targetDpi,
      icc: iccPath,
    })
    .jpeg({
      quality,
      chromaSubsampling: "4:4:4",
    })
    .toBuffer();

  const meta = await sharp(jpegBuffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
  }).metadata();
  if (meta.space !== "cmyk" || meta.channels !== 4) {
    throw new Error(
      `CMYK image conversion invariant violated: expected 4-channel cmyk, got space=${String(meta.space)} channels=${String(meta.channels)}`,
    );
  }

  return {
    jpegBuffer,
    widthPx: meta.width ?? options.targetWidthPx ?? 0,
    heightPx: meta.height ?? options.targetHeightPx ?? 0,
    channels: 4,
    dpi: meta.density ?? targetDpi,
  };
}

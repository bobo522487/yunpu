import { deflateSync } from "node:zlib";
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
  /** JPEG quality (only used by legacy JPEG helper). */
  quality?: number;
  /** Optional mounted fonts/ICC directory. */
  fontsDir?: string;
  /** Optional source-pixel crop region applied before resampling. */
  extract?: { left: number; top: number; width: number; height: number };
}

export interface PrintCmykFlateImageResult {
  /** Lossless ZIP (DEFLATE / `/Filter /FlateDecode`) compressed 4-channel CMYK bytes. */
  flateBuffer: Buffer;
  widthPx: number;
  heightPx: number;
  channels: 4;
  dpi: number;
}

export interface DigitalRgbImageResult {
  jpegBuffer: Buffer;
  widthPx: number;
  heightPx: number;
  channels: 3;
  dpi: number;
}

export interface PrintCmykImageResult {
  jpegBuffer: Buffer;
  widthPx: number;
  heightPx: number;
  channels: 4;
  dpi: number;
}

async function buildBaseImagePipeline(
  input: Buffer,
  options: ConvertPrintCmykImageOptions,
): Promise<ReturnType<typeof sharp>> {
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

  // Flatten alpha onto pure white so transparent PNGs never render black boxes.
  pipeline = pipeline.flatten({ background: { r: 255, g: 255, b: 255 } });

  if (options.targetWidthPx || options.targetHeightPx) {
    pipeline = pipeline.resize({
      width: options.targetWidthPx,
      height: options.targetHeightPx,
      fit: "cover",
      withoutEnlargement: false,
    });
  }

  return pipeline;
}

/**
 * Converts an arbitrary input image (RGB PNG/JPEG/WebP/etc.) into a lossless
 * 4-channel 300 DPI CMYK pixel buffer compressed with PDF-native ZIP/DEFLATE
 * (`/Filter /FlateDecode`, ADR-0152 Slice D).
 *
 * Guarantees zero JPEG blocking/ringing artifacts and zero `/DeviceRGB` leakage.
 * Never silently downgrades to lossy JPEG.
 */
export async function convertImageToPrintCmykFlate(
  input: Buffer,
  options: ConvertPrintCmykImageOptions = {},
): Promise<PrintCmykFlateImageResult> {
  const targetDpi = PRINT_OUTPUT_INTENT.targetImageDpi;
  const pipeline = await buildBaseImagePipeline(input, options);

  const { data: rawCmyk, info } = await pipeline
    .toColorspace("cmyk")
    .raw()
    .toBuffer({ resolveWithObject: true });

  if (info.channels !== 4 || info.width <= 0 || info.height <= 0) {
    throw new Error(
      `CMYK lossless image invariant violated: expected 4-channel raw CMYK, got channels=${info.channels} ${info.width}x${info.height}`,
    );
  }

  const flateBuffer = deflateSync(rawCmyk, { level: 6 });

  return {
    flateBuffer,
    widthPx: info.width,
    heightPx: info.height,
    channels: 4,
    dpi: targetDpi,
  };
}

/**
 * Converts an input image into a compact 120 DPI sRGB JPEG for the
 * Digital / Share PDF track (WeChat sharing & Miniprogram online reading,
 * ADR-0152 Slice D).
 */
export async function convertImageToDigitalRgbJpeg(
  input: Buffer,
  options: ConvertPrintCmykImageOptions = {},
): Promise<DigitalRgbImageResult> {
  const targetDpi = PRINT_OUTPUT_INTENT.digitalImageDpi;
  const quality = options.quality ?? 78;
  const pipeline = await buildBaseImagePipeline(input, options);

  const jpegBuffer = await pipeline
    .toColorspace("srgb")
    .withMetadata({ density: targetDpi })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();

  const meta = await sharp(jpegBuffer, {
    limitInputPixels: MAX_INPUT_PIXELS,
  }).metadata();

  return {
    jpegBuffer,
    widthPx: meta.width ?? options.targetWidthPx ?? 0,
    heightPx: meta.height ?? options.targetHeightPx ?? 0,
    channels: 3,
    dpi: meta.density ?? targetDpi,
  };
}

/**
 * Legacy helper retained for compatibility: converts an image to 300 DPI CMYK JPEG.
 */
export async function convertImageToPrintCmykJpeg(
  input: Buffer,
  options: ConvertPrintCmykImageOptions = {},
): Promise<PrintCmykImageResult> {
  const iccPath =
    options.iccProfilePath ?? resolveCmykIccProfilePath(options.fontsDir).path;
  const targetDpi = PRINT_OUTPUT_INTENT.targetImageDpi;
  const quality = options.quality ?? 92;
  const pipeline = await buildBaseImagePipeline(input, options);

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

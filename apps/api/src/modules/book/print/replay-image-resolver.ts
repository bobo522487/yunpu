import {
  type MissingImageAuditEntry,
  PRINT_OUTPUT_INTENT,
} from "@yunpu/book-engine";
import {
  type ConvertPrintCmykImageOptions,
  convertImageToDigitalRgbJpeg,
  convertImageToPrintCmykFlate,
  type PrintCmykFlateImageResult,
} from "./cmyk-image";

const MAX_CACHED_IMAGE_BYTES = 256 * 1024;

export interface ImageCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface ReplayImageResolverOptions {
  iccProfilePath?: string;
  fontsDir?: string;
  resolveImageBytes?: (imageRef: string) => Promise<Buffer | null>;
}

function decodeDataUriToBuffer(dataUri: string): Buffer | null {
  const match = dataUri.match(/^data:image\/[^;]+;base64,(.+)$/i);
  if (!match?.[1]) return null;
  try {
    return Buffer.from(match[1], "base64");
  } catch {
    return null;
  }
}

function formatAuditImageRef(imageRef: string): string {
  if (imageRef.startsWith("data:") && imageRef.length > 80) {
    return `${imageRef.slice(0, 64)}…`;
  }
  return imageRef;
}

function computeImageCacheKey(
  imageRef: string,
  targetWpt: number,
  targetHpt: number,
  dpi: number,
  crop?: ImageCropRect,
): {
  cacheKey: string;
  targetWidthPx: number;
  targetHeightPx: number;
  extract?: ConvertPrintCmykImageOptions["extract"];
} {
  const targetWidthPx = Math.max(16, Math.round((targetWpt / 72) * dpi));
  const targetHeightPx = Math.max(16, Math.round((targetHpt / 72) * dpi));
  const cropKey = crop
    ? `${Math.round(crop.sx)},${Math.round(crop.sy)},${Math.round(crop.sw)},${Math.round(crop.sh)}`
    : "full";
  return {
    cacheKey: `${imageRef}|${cropKey}|${targetWidthPx}x${targetHeightPx}`,
    targetWidthPx,
    targetHeightPx,
    extract: crop
      ? {
          left: Math.max(0, Math.round(crop.sx)),
          top: Math.max(0, Math.round(crop.sy)),
          width: Math.max(1, Math.round(crop.sw)),
          height: Math.max(1, Math.round(crop.sh)),
        }
      : undefined,
  };
}

/**
 * Resolves, converts, and selectively caches small repeated images (seals/QR)
 * for both the Print PDF/X-4 CMYK Flate track and the Digital sRGB JPEG track,
 * while recording deduplicated missing-image audit entries.
 */
export class ReplayImageResolver {
  private readonly printCache = new Map<
    string,
    { image: PrintCmykFlateImageResult | null; reason?: string }
  >();
  private readonly digitalCache = new Map<
    string,
    { image: Buffer | null; reason?: string }
  >();
  private readonly missingImages: MissingImageAuditEntry[] = [];
  private readonly missingImageKeys = new Set<string>();
  private readonly options: ReplayImageResolverOptions;

  constructor(options: ReplayImageResolverOptions) {
    this.options = options;
  }

  recordMissingImage(
    imageRef: string,
    pageIndex: number,
    reason: string,
  ): void {
    const normalizedRef = formatAuditImageRef(imageRef);
    const dedupKey = `${pageIndex}:${normalizedRef}`;
    if (this.missingImageKeys.has(dedupKey)) return;
    this.missingImageKeys.add(dedupKey);
    this.missingImages.push({
      imageRef: normalizedRef,
      pageIndex,
      reason,
    });
  }

  getMissingImages(): MissingImageAuditEntry[] {
    return this.missingImages;
  }

  private async loadRawImageBytes(
    imageRef: string,
  ): Promise<{ bytes: Buffer | null; reason?: string }> {
    if (imageRef.startsWith("data:image/")) {
      const decoded = decodeDataUriToBuffer(imageRef);
      return decoded && decoded.byteLength > 0
        ? { bytes: decoded }
        : { bytes: null, reason: "invalid_data_uri" };
    }
    if (!this.options.resolveImageBytes) {
      return { bytes: null, reason: "no_image_resolver" };
    }
    try {
      const bytes = await this.options.resolveImageBytes(imageRef);
      return bytes && bytes.byteLength > 0
        ? { bytes }
        : { bytes: null, reason: "not_found_or_empty" };
    } catch {
      return { bytes: null, reason: "image_load_error" };
    }
  }

  async resolvePrintFlateImage(
    imageRef: string,
    targetWpt: number,
    targetHpt: number,
    crop?: ImageCropRect,
  ): Promise<{ image: PrintCmykFlateImageResult | null; reason?: string }> {
    const { cacheKey, targetWidthPx, targetHeightPx, extract } =
      computeImageCacheKey(
        imageRef,
        targetWpt,
        targetHpt,
        PRINT_OUTPUT_INTENT.targetImageDpi,
        crop,
      );
    const cached = this.printCache.get(cacheKey);
    if (cached) return cached;

    const loaded = await this.loadRawImageBytes(imageRef);
    if (!loaded.bytes) {
      const miss = {
        image: null,
        reason: loaded.reason ?? "not_found_or_empty",
      };
      this.printCache.set(cacheKey, miss);
      return miss;
    }

    try {
      const converted = await convertImageToPrintCmykFlate(loaded.bytes, {
        targetWidthPx,
        targetHeightPx,
        iccProfilePath: this.options.iccProfilePath,
        fontsDir: this.options.fontsDir,
        extract,
      });
      const hit = { image: converted };
      // 2C1G safety: only cache small repeated assets (seals/QR); release large photos immediately after embed.
      if (converted.flateBuffer.byteLength <= MAX_CACHED_IMAGE_BYTES) {
        this.printCache.set(cacheKey, hit);
      }
      return hit;
    } catch {
      const miss = { image: null, reason: "image_decode_or_convert_failed" };
      this.printCache.set(cacheKey, miss);
      return miss;
    }
  }

  async resolveDigitalRgbImage(
    imageRef: string,
    targetWpt: number,
    targetHpt: number,
    crop?: ImageCropRect,
  ): Promise<{ image: Buffer | null; reason?: string }> {
    const { cacheKey, targetWidthPx, targetHeightPx, extract } =
      computeImageCacheKey(
        imageRef,
        targetWpt,
        targetHpt,
        PRINT_OUTPUT_INTENT.digitalImageDpi,
        crop,
      );
    const cached = this.digitalCache.get(cacheKey);
    if (cached) return cached;

    const loaded = await this.loadRawImageBytes(imageRef);
    if (!loaded.bytes) {
      const miss = {
        image: null,
        reason: loaded.reason ?? "not_found_or_empty",
      };
      this.digitalCache.set(cacheKey, miss);
      return miss;
    }

    try {
      const converted = await convertImageToDigitalRgbJpeg(loaded.bytes, {
        targetWidthPx,
        targetHeightPx,
        extract,
      });
      const hit = { image: converted.jpegBuffer };
      if (converted.jpegBuffer.byteLength <= MAX_CACHED_IMAGE_BYTES) {
        this.digitalCache.set(cacheKey, hit);
      }
      return hit;
    } catch {
      const miss = { image: null, reason: "image_decode_or_convert_failed" };
      this.digitalCache.set(cacheKey, miss);
      return miss;
    }
  }
}

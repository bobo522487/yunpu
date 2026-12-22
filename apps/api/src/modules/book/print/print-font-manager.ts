import type {
  DisplayListFontRole,
  FallbackGlyphAuditEntry,
} from "@yunpu/book-engine";
import type PDFDocument from "pdfkit";
import {
  type PrintFontRole,
  type ResolvedPrintFont,
  resolvePrintFont,
} from "./font-registry";

type PdfDoc = InstanceType<typeof PDFDocument>;

interface FontkitLikeFont {
  hasGlyphForCodePoint?: (cp: number) => boolean;
  ascent?: number;
  descent?: number;
  unitsPerEm?: number;
}

interface PdfKitInternalDoc {
  _font?: {
    font?: FontkitLikeFont;
    ascender?: number;
    descender?: number;
  };
}

/**
 * Lazily registers mounted/fallback CJK fonts onto a PDFKit document,
 * caches fontkit handles, and segments text across the ADR-0152 §7 fallback
 * chain (`primaryRole -> song -> hei`) with per-code-point audit tracking.
 */
export class LazyPrintFontManager {
  private readonly registered = new Map<PrintFontRole, ResolvedPrintFont>();
  private readonly fontkitCache = new Map<
    PrintFontRole,
    FontkitLikeFont | null
  >();
  private readonly fallbackAudit = new Map<string, FallbackGlyphAuditEntry>();

  private readonly doc: PdfDoc;
  private readonly fontsDir?: string;

  constructor(doc: PdfDoc, fontsDir?: string) {
    this.doc = doc;
    this.fontsDir = fontsDir;
  }

  ensureFont(role: PrintFontRole): ResolvedPrintFont {
    const existing = this.registered.get(role);
    if (existing) return existing;
    const resolved = resolvePrintFont(role, this.fontsDir);
    if (resolved.family) {
      this.doc.registerFont(role, resolved.path, resolved.family);
    } else {
      this.doc.registerFont(role, resolved.path);
    }
    this.registered.set(role, resolved);
    return resolved;
  }

  private getFontkitFont(role: PrintFontRole): FontkitLikeFont | null {
    if (this.fontkitCache.has(role)) {
      return this.fontkitCache.get(role) ?? null;
    }
    this.ensureFont(role);
    this.doc.font(role);
    const fk = (this.doc as unknown as PdfKitInternalDoc)._font?.font ?? null;
    this.fontkitCache.set(role, fk);
    return fk;
  }

  /**
   * Zero-width, directional, BOM, variation selector, and soft-hyphen controls that
   * carry no visible glyph in print typography and must be stripped before font lookup
   * so they never trigger phantom fallback audits or tofu boxes.
   */
  private isInvisibleFormatCodePoint(cp: number): boolean {
    return (
      cp === 0x00ad ||
      (cp >= 0x200b && cp <= 0x200f) ||
      (cp >= 0x2028 && cp <= 0x202e) ||
      (cp >= 0x2060 && cp <= 0x206f) ||
      (cp >= 0xfe00 && cp <= 0xfe0f) ||
      cp === 0xfeff
    );
  }

  private isWhitespaceOrControlCodePoint(cp: number): boolean {
    return (
      cp <= 0x20 ||
      cp === 0x7f ||
      (cp >= 0x80 && cp <= 0x00a0) ||
      (cp >= 0x2000 && cp <= 0x200a) ||
      cp === 0x202f ||
      cp === 0x205f ||
      cp === 0x3000
    );
  }

  private hasGlyph(role: PrintFontRole, cp: number): boolean {
    if (this.isWhitespaceOrControlCodePoint(cp)) return true;
    const fk = this.getFontkitFont(role);
    if (!fk || typeof fk.hasGlyphForCodePoint !== "function") return true;
    try {
      return Boolean(fk.hasGlyphForCodePoint(cp));
    } catch {
      return true;
    }
  }

  /**
   * Segments `text` into contiguous runs across the ADR-0152 §7 fallback chain:
   * `primaryRole -> song -> hei`. Any character requiring fallback is audited.
   */
  segmentRuns(
    text: string,
    primaryRole: DisplayListFontRole,
  ): Array<{ role: PrintFontRole; text: string }> {
    const chain: PrintFontRole[] = [primaryRole];
    if (!chain.includes("song")) chain.push("song");
    if (!chain.includes("hei")) chain.push("hei");

    const runs: Array<{ role: PrintFontRole; text: string }> = [];
    for (const ch of text) {
      const cp = ch.codePointAt(0);
      if (cp !== undefined && this.isInvisibleFormatCodePoint(cp)) {
        continue;
      }
      let chosen: PrintFontRole = primaryRole;
      if (cp !== undefined && !this.hasGlyph(primaryRole, cp)) {
        for (const candidate of chain.slice(1)) {
          if (this.hasGlyph(candidate, cp)) {
            chosen = candidate;
            break;
          }
        }
        if (chosen !== primaryRole) {
          const codePoint = `U+${cp.toString(16).toUpperCase().padStart(4, "0")}`;
          const key = `${primaryRole}:${chosen}:${codePoint}`;
          const prev = this.fallbackAudit.get(key);
          if (prev) {
            prev.count += 1;
          } else {
            this.fallbackAudit.set(key, {
              char: ch,
              codePoint,
              requestedFont: primaryRole,
              fallbackFont: chosen,
              count: 1,
            });
          }
        }
      }
      const last = runs[runs.length - 1];
      if (last && last.role === chosen) {
        last.text += ch;
      } else {
        runs.push({ role: chosen, text: ch });
      }
    }
    return runs;
  }

  getAscentRatio(role: PrintFontRole): number {
    const fk = this.getFontkitFont(role);
    if (fk?.ascent && fk.unitsPerEm && fk.unitsPerEm > 0) {
      return fk.ascent / fk.unitsPerEm;
    }
    return 0.85;
  }

  getFontsUsed(): string[] {
    return Array.from(this.registered.values()).map(
      (f) => `${f.role}:${f.source}`,
    );
  }

  getFallbackGlyphs(): FallbackGlyphAuditEntry[] {
    return Array.from(this.fallbackAudit.values()).sort(
      (a, b) => b.count - a.count || a.codePoint.localeCompare(b.codePoint),
    );
  }
}

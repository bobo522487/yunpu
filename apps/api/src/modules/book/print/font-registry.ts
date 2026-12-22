import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export type PrintFontRole =
  | "song"
  | "hei"
  | "zhaohua"
  | "kinghwa"
  | "kai"
  | "fangsong"
  | "calligraphy"
  | "qijic";

export interface PrintFontAssetSpec {
  role: PrintFontRole;
  displayName: string;
  license: string;
  fileName: string;
  /** Optional TTC sub-font PostScript name when using a TrueType Collection. */
  ttcSubfont?: string;
}

export interface ResolvedPrintFont {
  role: PrintFontRole;
  path: string;
  family?: string;
  source: "mounted" | "system-fallback";
}

/**
 * Commercial-safe open-source CJK font manifest (ADR-0152 §5).
 * Binary font files are NEVER committed to Git; they are mounted at runtime
 * in `YUNPU_PRINT_FONTS_DIR` by `scripts/fetch-print-fonts.mjs`.
 */
export const PRINT_FONT_MANIFEST: Readonly<
  Record<PrintFontRole, PrintFontAssetSpec>
> = {
  song: {
    role: "song",
    displayName: "Source Han Serif SC (思源宋体)",
    license: "SIL OFL 1.1",
    fileName: "SourceHanSerifSC-Regular.otf",
  },
  hei: {
    role: "hei",
    displayName: "Source Han Sans SC Bold (思源黑体)",
    license: "SIL OFL 1.1",
    fileName: "SourceHanSansSC-Bold.otf",
  },
  kai: {
    role: "kai",
    displayName: "LXGW WenKai Regular (霞鹜文楷)",
    license: "SIL OFL 1.1",
    fileName: "LXGWWenKai-Regular.ttf",
  },
  fangsong: {
    role: "fangsong",
    displayName: "Zhuque Fangsong Regular (朱雀仿宋)",
    license: "SIL OFL 1.1",
    fileName: "ZhuqueFangsong-Regular.ttf",
  },
  calligraphy: {
    role: "calligraphy",
    displayName: "Ma Shan Zheng Regular (马善政楷书)",
    license: "SIL OFL 1.1",
    fileName: "MaShanZheng-Regular.ttf",
  },
  qijic: {
    role: "qijic",
    displayName: "Huang Lingdong Qiji Combo (黄令东齐伋复刻体)",
    license: "SIL OFL 1.1",
    fileName: "qiji-combo.ttf",
  },
  zhaohua: {
    role: "zhaohua",
    displayName: "Zhaohua Mincho A (朝华标题体)",
    license: "Free Commercial (特里王)",
    fileName: "ZhaohuaMinA-Regular.otf",
  },
  kinghwa: {
    role: "kinghwa",
    displayName: "KingHwa OldSong (京华老宋体)",
    license: "Free Commercial (特里王)",
    fileName: "KingHwa_OldSong.ttf",
  },
};

export const PRINT_ICC_FILE_NAME = "JapanColor2001Coated.icc";

interface SystemFontCandidate {
  path: string;
  family?: string;
}

const SYSTEM_SERIF_CANDIDATES: readonly SystemFontCandidate[] = [
  {
    path: "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
    family: "NotoSerifCJKsc-Regular",
  },
  {
    path: "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
    family: "NotoSerifCJKsc-Bold",
  },
  { path: "/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf" },
];

const SYSTEM_SANS_CANDIDATES: readonly SystemFontCandidate[] = [
  {
    path: "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc",
    family: "NotoSansCJKsc-Bold",
  },
  {
    path: "/usr/share/fonts/opentype/noto/NotoSerifCJK-Bold.ttc",
    family: "NotoSerifCJKsc-Bold",
  },
  { path: "/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf" },
];

const SYSTEM_CMYK_ICC_CANDIDATES: readonly string[] = [
  "/usr/share/color/icc/ghostscript/default_cmyk.icc",
  "/usr/share/color/icc/ghostscript/ps_cmyk.icc",
  "/usr/share/color/icc/colord/FOGRA39L_coated.icc",
];

export function resolvePrintFontsDir(overrideDir?: string): string {
  return (
    overrideDir ||
    process.env.YUNPU_PRINT_FONTS_DIR ||
    "/var/lib/yunpu/print-fonts"
  );
}

function findFirstExistingFont(
  candidates: readonly SystemFontCandidate[],
): SystemFontCandidate | null {
  for (const candidate of candidates) {
    if (existsSync(candidate.path)) {
      return candidate;
    }
  }
  return null;
}

/**
 * Resolves a font file for a given print font role:
 * 1. Mounted open-source font in `fontsDir`
 * 2. Mounted `song` font in `fontsDir` (for optional kai/fangsong/calligraphy)
 * 3. System CJK OpenType/TrueType fallback (Noto CJK / DroidSansFallback)
 */
export function resolvePrintFont(
  role: PrintFontRole,
  fontsDir?: string,
): ResolvedPrintFont {
  const dir = resolvePrintFontsDir(fontsDir);
  const spec = PRINT_FONT_MANIFEST[role];
  // 2C1G memory protection (ADR-0152 §7): prefer lightweight qiji.ttf (~11 MB)
  // over qiji-combo.ttf (~41 MB) when present in fontsDir.
  if (role === "qijic") {
    const lightPath = join(dir, "qiji.ttf");
    if (existsSync(lightPath)) {
      return {
        role,
        path: lightPath,
        source: "mounted",
      };
    }
  }
  const mountedPath = join(dir, spec.fileName);
  if (existsSync(mountedPath)) {
    return {
      role,
      path: mountedPath,
      family: spec.ttcSubfont,
      source: "mounted",
    };
  }

  // Optional decorative/secondary faces fall back to mounted song if available
  if (role !== "song" && role !== "hei") {
    const mountedSong = join(dir, PRINT_FONT_MANIFEST.song.fileName);
    if (existsSync(mountedSong)) {
      return {
        role,
        path: mountedSong,
        source: "mounted",
      };
    }
  }

  const systemCandidates =
    role === "hei" ? SYSTEM_SANS_CANDIDATES : SYSTEM_SERIF_CANDIDATES;
  const fallback = findFirstExistingFont(systemCandidates);
  if (fallback) {
    return {
      role,
      path: fallback.path,
      family: fallback.family,
      source: "system-fallback",
    };
  }

  throw new Error(
    `No CJK print font found for role "${role}" in "${dir}" or system font paths. Run scripts/fetch-print-fonts.mjs to mount fonts.`,
  );
}

export interface ResolvedCmykIccProfile {
  path: string;
  bytes: Buffer;
  source: "env" | "mounted" | "system-fallback";
}

/**
 * Resolves the CMYK ICC profile for PDF/X-4 OutputIntent and sharp CMYK image
 * conversion (prefers JapanColor2001Coated.icc, falls back to system CMYK ICC).
 */
export function resolveCmykIccProfilePath(fontsDir?: string): {
  path: string;
  source: "env" | "mounted" | "system-fallback";
} {
  const envPath = process.env.YUNPU_PRINT_CMYK_ICC_PATH;
  if (envPath && existsSync(envPath)) {
    return { path: envPath, source: "env" };
  }

  const dir = resolvePrintFontsDir(fontsDir);
  const mountedPath = join(dir, PRINT_ICC_FILE_NAME);
  if (existsSync(mountedPath)) {
    return { path: mountedPath, source: "mounted" };
  }

  for (const candidate of SYSTEM_CMYK_ICC_CANDIDATES) {
    if (existsSync(candidate)) {
      return { path: candidate, source: "system-fallback" };
    }
  }

  throw new Error(
    `No CMYK ICC profile found in "${dir}" or system ICC paths. Provide ${PRINT_ICC_FILE_NAME} or set YUNPU_PRINT_CMYK_ICC_PATH.`,
  );
}

export function resolveCmykIccProfile(
  fontsDir?: string,
): ResolvedCmykIccProfile {
  const resolved = resolveCmykIccProfilePath(fontsDir);
  return {
    path: resolved.path,
    bytes: readFileSync(resolved.path),
    source: resolved.source,
  };
}

export function computeFileSha256(filePath: string): string {
  const hash = createHash("sha256");
  hash.update(readFileSync(filePath));
  return hash.digest("hex");
}

export function verifyFileSha256(
  filePath: string,
  expectedSha256: string,
): boolean {
  if (!existsSync(filePath)) return false;
  return (
    computeFileSha256(filePath).toLowerCase() ===
    expectedSha256.trim().toLowerCase()
  );
}

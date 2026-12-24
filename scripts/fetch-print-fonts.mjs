#!/usr/bin/env node
/**
 * Deployment & container font-mount helper for ADR-0152 Print-Ready PDFs.
 *
 * Commercial-safe open-source CJK fonts and the Japan Color 2001 Coated ICC
 * profile are intentionally excluded from Git to keep the repo lean. This
 * script verifies SHA-256 checksums of mounted assets in `YUNPU_PRINT_FONTS_DIR`
 * and optionally fetches missing assets from `YUNPU_PRINT_FONTS_BASE_URL`
 * (e.g. Yunpu R2 / OSS bucket over HTTPS).
 *
 * Usage:
 *   node scripts/fetch-print-fonts.mjs --check [--dir /var/lib/yunpu/print-fonts] [--require-checksums]
 *   YUNPU_PRINT_FONTS_BASE_URL=https://assets.example.com/print-fonts \
 *     node scripts/fetch-print-fonts.mjs [--dir /var/lib/yunpu/print-fonts] [--require-checksums]
 */

import { createHash } from "node:crypto";
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
} from "node:fs";
import { join } from "node:path";
import { Readable } from "node:stream";

const MAX_ASSET_BYTES = 50 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 60_000;

const REQUIRED_ASSETS = [
  {
    fileName: "SourceHanSerifSC-Regular.otf",
    role: "song",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_SONG",
  },
  {
    fileName: "SourceHanSansSC-Bold.otf",
    role: "hei",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_HEI",
  },
  {
    fileName: "LXGWWenKai-Regular.ttf",
    role: "kai",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_KAI",
  },
  {
    fileName: "ZhuqueFangsong-Regular.ttf",
    role: "fangsong",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_FANGSONG",
  },
  {
    fileName: "MaShanZheng-Regular.ttf",
    role: "calligraphy",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_CALLIGRAPHY",
  },
  {
    fileName: "qiji-combo.ttf",
    role: "qijic",
    license: "SIL OFL 1.1",
    sha256Env: "YUNPU_FONT_SHA256_QIJIC",
  },
  {
    fileName: "JapanColor2001Coated.icc",
    role: "icc",
    license: "Adobe / ICC Coated Profile",
    sha256Env: "YUNPU_ICC_SHA256_JC2001",
  },
];

// Optional classical typography fonts (auto-fallback to SourceHanSerifSC when not mounted)
const OPTIONAL_ASSETS = [
  {
    fileName: "ZhaohuaMinA.ttf",
    role: "zhaohua",
    license: "Free Commercial (特里王)",
    sha256Env: "YUNPU_FONT_SHA256_ZHAOHUA",
  },
  {
    fileName: "KingHwa_OldSong.ttf",
    role: "kinghwa",
    license: "Free Commercial (特里王)",
    sha256Env: "YUNPU_FONT_SHA256_KINGHWA",
  },
];

function parseArgs(argv) {
  let dir = process.env.YUNPU_PRINT_FONTS_DIR || "/var/lib/yunpu/print-fonts";
  let checkOnly = false;
  let requireChecksums = false;
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--check") {
      checkOnly = true;
    } else if (argv[i] === "--require-checksums") {
      requireChecksums = true;
    } else if (argv[i] === "--dir") {
      if (!argv[i + 1] || argv[i + 1].startsWith("--")) {
        throw new Error("--dir requires a directory path argument");
      }
      dir = argv[i + 1];
      i += 1;
    }
  }
  return { dir, checkOnly, requireChecksums };
}

function validateBaseUrl(rawUrl) {
  const parsed = new URL(rawUrl);
  const isLocalDev =
    parsed.protocol === "http:" &&
    (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
  if (parsed.protocol !== "https:" && !isLocalDev) {
    throw new Error(
      `YUNPU_PRINT_FONTS_BASE_URL must use https:// (got ${parsed.protocol})`,
    );
  }
  return parsed.toString().replace(/\/+$/, "");
}

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

async function downloadStreamingWithHash(url, tempPath) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const hash = createHash("sha256");
  let totalBytes = 0;
  const out = createWriteStream(tempPath);

  try {
    const nodeStream = Readable.fromWeb(res.body);
    for await (const chunk of nodeStream) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      totalBytes += buf.byteLength;
      if (totalBytes > MAX_ASSET_BYTES) {
        throw new Error(
          `Asset exceeded max size (${MAX_ASSET_BYTES} bytes): ${url}`,
        );
      }
      hash.update(buf);
      out.write(buf);
    }
    await new Promise((resolve, reject) => {
      out.end(resolve);
      out.on("error", reject);
    });
    return { sha256: hash.digest("hex"), totalBytes };
  } catch (err) {
    out.destroy();
    if (existsSync(tempPath)) unlinkSync(tempPath);
    throw err;
  }
}

async function processAsset(
  asset,
  { optional, dir, baseUrl, checkOnly, requireChecksums },
) {
  const targetPath = join(dir, asset.fileName);
  const expectedSha = (process.env[asset.sha256Env] || "")
    .trim()
    .toLowerCase();
  const exists = existsSync(targetPath);

  if (requireChecksums && !expectedSha && (!optional || exists)) {
    console.error(
      `[FAIL] ${asset.fileName}: missing required checksum env ${asset.sha256Env}`,
    );
    return 1;
  }

  if (exists) {
    const actualSha = sha256Buffer(readFileSync(targetPath));
    if (expectedSha && actualSha !== expectedSha) {
      console.error(
        `[FAIL] ${asset.fileName}: SHA-256 mismatch (expected ${expectedSha}, got ${actualSha})`,
      );
      return 1;
    }
    const tags = [expectedSha ? "verified" : "unpinned"];
    if (optional) tags.push("optional");
    console.log(
      `[OK] ${asset.fileName} (${actualSha.slice(0, 12)}…, ${tags.join(", ")})`,
    );
    return 0;
  }

  if (checkOnly) {
    if (optional) {
      console.warn(
        `[OPTIONAL MISSING] ${asset.fileName} not found in ${dir} (print PDF falls back to SourceHanSerifSC)`,
      );
      return 0;
    }
    console.warn(`[MISSING] ${asset.fileName} not found in ${dir}`);
    return 1;
  }

  if (!baseUrl) {
    if (optional) {
      console.warn(
        `[OPTIONAL MISSING] ${asset.fileName} not found in ${dir} (print PDF falls back to SourceHanSerifSC)`,
      );
      return 0;
    }
    console.error(
      `[ERROR] Cannot download ${asset.fileName}: YUNPU_PRINT_FONTS_BASE_URL is not set.`,
    );
    return 1;
  }

  if (requireChecksums && !expectedSha) {
    console.error(
      `[FAIL] ${asset.fileName}: missing required checksum env ${asset.sha256Env}`,
    );
    return 1;
  }

  const url = `${baseUrl}/${asset.fileName}`;
  const tempPath = `${targetPath}.tmp`;
  console.log(
    `[FETCH] ${url} -> ${targetPath}${optional ? " (optional)" : ""}`,
  );
  try {
    const { sha256: actualSha, totalBytes } = await downloadStreamingWithHash(
      url,
      tempPath,
    );
    if (expectedSha && actualSha !== expectedSha) {
      if (existsSync(tempPath)) unlinkSync(tempPath);
      console.error(
        `[FAIL] ${asset.fileName}: downloaded SHA-256 mismatch (expected ${expectedSha}, got ${actualSha})`,
      );
      return 1;
    }
    renameSync(tempPath, targetPath);
    console.log(
      `[SAVED] ${asset.fileName} (${totalBytes} bytes, ${actualSha.slice(0, 12)}…${optional ? ", optional" : ""})`,
    );
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (optional) {
      console.warn(
        `[OPTIONAL SKIP] ${asset.fileName}: ${message} (print PDF falls back to SourceHanSerifSC)`,
      );
      return 0;
    }
    console.error(`[FAIL] ${asset.fileName}: ${message}`);
    return 1;
  }
}

async function main() {
  const { dir, checkOnly, requireChecksums } = parseArgs(process.argv.slice(2));
  const rawBaseUrl = (process.env.YUNPU_PRINT_FONTS_BASE_URL || "").trim();
  const baseUrl = rawBaseUrl ? validateBaseUrl(rawBaseUrl) : "";

  if (!checkOnly) {
    mkdirSync(dir, { recursive: true });
  }

  let missingOrInvalid = 0;

  for (const asset of REQUIRED_ASSETS) {
    missingOrInvalid += await processAsset(asset, {
      optional: false,
      dir,
      baseUrl,
      checkOnly,
      requireChecksums,
    });
  }

  for (const asset of OPTIONAL_ASSETS) {
    missingOrInvalid += await processAsset(asset, {
      optional: true,
      dir,
      baseUrl,
      checkOnly,
      requireChecksums,
    });
  }

  if (missingOrInvalid > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});

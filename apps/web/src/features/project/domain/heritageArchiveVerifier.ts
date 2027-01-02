/**
 * 浏览器端零依赖、零上传「家族传世归档包（ZIP）」离线完整性核验器（ADR-0241）。
 *
 * 核验流程完全在本地浏览器内存运行：
 * 1. 解析 PKWARE ZIP Central Directory 与 Local File Header（支持 UTF-8 文件名）；
 * 2. 对每个条目按 STORE / DEFLATE-RAW 解压并校验 IEEE CRC32；
 * 3. 解析 manifest.json 校验家族元数据、导出缺失媒体项以及逐文件 SHA-256 与字节长度。
 */

/** 2C2G 服务端单包流式落盘上限（ADR-0246） */
export const MAX_HERITAGE_ARCHIVE_BYTES = 300 * 1024 * 1024;

export type ArchiveVerifySeverity = 'error' | 'warning';

export type ArchiveVerifyIssueCode =
  | 'invalid_zip'
  | 'unsupported_compression'
  | 'crc32_mismatch'
  | 'manifest_missing'
  | 'manifest_invalid'
  | 'missing_file'
  | 'size_mismatch'
  | 'sha256_mismatch'
  | 'export_missing_media'
  | 'no_sha256_manifest';

export interface ArchiveVerifyIssue {
  severity: ArchiveVerifySeverity;
  code: ArchiveVerifyIssueCode;
  path?: string;
  message: string;
}

export interface VerifiedArchiveManifestSummary {
  projectName: string;
  surname: string | null;
  hallName: string | null;
  exportedAt: string | null;
  lineageCount: number;
  personCount: number;
  articleCount: number;
  includedMediaCount: number;
  missingMediaCount: number;
}

export interface HeritageArchiveVerificationReport {
  ok: boolean;
  fileName: string;
  totalSizeBytes: number;
  entryCount: number;
  verifiedFileCount: number;
  hasSha256Manifest: boolean;
  manifest: VerifiedArchiveManifestSummary | null;
  issues: ArchiveVerifyIssue[];
}

interface ParsedZipEntry {
  path: string;
  compressionMethod: number;
  expectedCrc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const textDecoder = new TextDecoder('utf-8');

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    const entry = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = entry ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  // 复制一份独立 ArrayBuffer 以满足 TypeScript 严格 BufferSource 类型要求
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
  const view = new Uint8Array(digest);
  let hex = '';
  for (let i = 0; i < view.length; i += 1) {
    hex += (view[i] ?? 0).toString(16).padStart(2, '0');
  }
  return hex;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('当前浏览器不支持原生 DEFLATE 解压（DecompressionStream）');
  }
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  const stream = new Blob([copy.buffer])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

function findEndOfCentralDirectory(bytes: Uint8Array): number {
  // EOCD 最小 22 字节，注释最长 65535 字节
  const minOffset = Math.max(0, bytes.length - 22 - 65535);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (
      bytes[i] === 0x50 &&
      bytes[i + 1] === 0x4b &&
      bytes[i + 2] === 0x05 &&
      bytes[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function parseCentralDirectory(bytes: Uint8Array): ParsedZipEntry[] {
  const eocdOffset = findEndOfCentralDirectory(bytes);
  if (eocdOffset < 0) {
    throw new Error('未找到有效的 ZIP 尾目录签名（不是合法的 .zip 归档包）');
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const centralDirSize = view.getUint32(eocdOffset + 12, true);
  const centralDirOffset = view.getUint32(eocdOffset + 16, true);

  if (centralDirOffset + centralDirSize > bytes.length) {
    throw new Error('ZIP 中央目录偏移越界，文件可能已截断损坏');
  }

  const entries: ParsedZipEntry[] = [];
  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > bytes.length) {
      throw new Error('ZIP 中央目录条目截断');
    }
    const sig = view.getUint32(cursor, true);
    if (sig !== 0x02014b50) {
      throw new Error('ZIP 中央目录条目标记损坏');
    }
    const compressionMethod = view.getUint16(cursor + 10, true);
    const expectedCrc32 = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > bytes.length) {
      throw new Error('ZIP 条目文件名越界');
    }
    const path = textDecoder.decode(bytes.subarray(nameStart, nameEnd));
    entries.push({
      path,
      compressionMethod,
      expectedCrc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
    cursor = nameEnd + extraLen + commentLen;
  }
  return entries;
}

async function extractZipEntryBytes(
  bytes: Uint8Array,
  entry: ParsedZipEntry,
): Promise<Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const offset = entry.localHeaderOffset;
  if (offset + 30 > bytes.length) {
    throw new Error(`条目「${entry.path}」本地文件头越界`);
  }
  if (view.getUint32(offset, true) !== 0x04034b50) {
    throw new Error(`条目「${entry.path}」本地文件头签名损坏`);
  }
  const nameLen = view.getUint16(offset + 26, true);
  const extraLen = view.getUint16(offset + 28, true);
  const dataStart = offset + 30 + nameLen + extraLen;
  const dataEnd = dataStart + entry.compressedSize;
  if (dataEnd > bytes.length) {
    throw new Error(`条目「${entry.path}」数据区截断`);
  }
  const rawSlice = bytes.subarray(dataStart, dataEnd);
  if (entry.compressionMethod === 0) {
    return rawSlice;
  }
  if (entry.compressionMethod === 8) {
    return inflateRawBytes(rawSlice);
  }
  throw new Error(`不支持的压缩算法（method=${entry.compressionMethod}）`);
}

interface RawManifestFile {
  path?: unknown;
  bytes?: unknown;
  sha256?: unknown;
}

interface RawManifest {
  schemaVersion?: unknown;
  checksumAlgorithm?: unknown;
  exportedAt?: unknown;
  project?: {
    name?: unknown;
    surname?: unknown;
    hallName?: unknown;
  };
  lineages?: Array<{ personCount?: unknown }>;
  articles?: unknown[];
  media?: Array<{ zipPath?: unknown; status?: unknown }>;
  files?: RawManifestFile[];
}

/**
 * 校验传世归档包字节流的完整性（纯内存离线运行，零网络上传）。
 */
export async function verifyHeritageArchiveBytes(
  bytes: Uint8Array,
  fileName: string,
): Promise<HeritageArchiveVerificationReport> {
  const issues: ArchiveVerifyIssue[] = [];
  let entries: ParsedZipEntry[];

  try {
    entries = parseCentralDirectory(bytes);
  } catch (err) {
    return {
      ok: false,
      fileName,
      totalSizeBytes: bytes.byteLength,
      entryCount: 0,
      verifiedFileCount: 0,
      hasSha256Manifest: false,
      manifest: null,
      issues: [
        {
          severity: 'error',
          code: 'invalid_zip',
          message:
            err instanceof Error
              ? err.message
              : '无法解析为有效的 ZIP 归档包',
        },
      ],
    };
  }

  const extractedByPath = new Map<string, Uint8Array>();

  for (const entry of entries) {
    try {
      const content = await extractZipEntryBytes(bytes, entry);
      const actualCrc = computeCrc32(content);
      if (actualCrc !== entry.expectedCrc32) {
        issues.push({
          severity: 'error',
          code: 'crc32_mismatch',
          path: entry.path,
          message: `文件「${entry.path}」CRC32 校验不通过，压缩数据可能已损坏。`,
        });
        continue;
      }
      extractedByPath.set(entry.path, content);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '解压条目失败';
      issues.push({
        severity: 'error',
        code: msg.includes('不支持的压缩算法')
          ? 'unsupported_compression'
          : 'invalid_zip',
        path: entry.path,
        message: `文件「${entry.path}」读取失败：${msg}`,
      });
    }
  }

  const manifestBytes = extractedByPath.get('manifest.json');
  if (!manifestBytes) {
    issues.push({
      severity: 'error',
      code: 'manifest_missing',
      path: 'manifest.json',
      message: '归档包缺少根目录 manifest.json，可能不是由天天族谱导出的传世归档包。',
    });
    return {
      ok: false,
      fileName,
      totalSizeBytes: bytes.byteLength,
      entryCount: entries.length,
      verifiedFileCount: 0,
      hasSha256Manifest: false,
      manifest: null,
      issues,
    };
  }

  let rawManifest: RawManifest;
  try {
    rawManifest = JSON.parse(textDecoder.decode(manifestBytes)) as RawManifest;
  } catch {
    issues.push({
      severity: 'error',
      code: 'manifest_invalid',
      path: 'manifest.json',
      message: 'manifest.json 解析失败，JSON 结构已损坏。',
    });
    return {
      ok: false,
      fileName,
      totalSizeBytes: bytes.byteLength,
      entryCount: entries.length,
      verifiedFileCount: 0,
      hasSha256Manifest: false,
      manifest: null,
      issues,
    };
  }

  const lineages = Array.isArray(rawManifest.lineages) ? rawManifest.lineages : [];
  const articles = Array.isArray(rawManifest.articles) ? rawManifest.articles : [];
  const media = Array.isArray(rawManifest.media) ? rawManifest.media : [];
  const personCount = lineages.reduce(
    (sum, item) =>
      sum + (typeof item?.personCount === 'number' ? item.personCount : 0),
    0,
  );
  const includedMediaCount = media.filter((m) => m?.status === 'included').length;
  const missingMedia = media.filter((m) => m?.status === 'missing');

  const manifestSummary: VerifiedArchiveManifestSummary = {
    projectName:
      typeof rawManifest.project?.name === 'string' &&
      rawManifest.project.name.trim()
        ? rawManifest.project.name.trim()
        : '未命名家族',
    surname:
      typeof rawManifest.project?.surname === 'string'
        ? rawManifest.project.surname
        : null,
    hallName:
      typeof rawManifest.project?.hallName === 'string'
        ? rawManifest.project.hallName
        : null,
    exportedAt:
      typeof rawManifest.exportedAt === 'string' ? rawManifest.exportedAt : null,
    lineageCount: lineages.length,
    personCount,
    articleCount: articles.length,
    includedMediaCount,
    missingMediaCount: missingMedia.length,
  };

  if (missingMedia.length > 0) {
    issues.push({
      severity: 'warning',
      code: 'export_missing_media',
      message: `导出时有 ${missingMedia.length} 个影像对象在存储中缺失（已在 manifest.json 标注为 missing），其余内容完好。`,
    });
  }

  const manifestFiles = Array.isArray(rawManifest.files)
    ? rawManifest.files
    : [];
  const hasSha256Manifest = manifestFiles.length > 0;
  let verifiedFileCount = 0;

  if (!hasSha256Manifest) {
    issues.push({
      severity: 'warning',
      code: 'no_sha256_manifest',
      message:
        '该归档包为旧版格式（不含逐文件 SHA-256 清单），已完成 ZIP 结构与 CRC32 完整性核验；重新导出即可获得 SHA-256 防篡改校验。',
    });
  } else {
    for (const item of manifestFiles) {
      const path = typeof item?.path === 'string' ? item.path : '';
      const expectedSha = typeof item?.sha256 === 'string' ? item.sha256 : '';
      const expectedBytes =
        typeof item?.bytes === 'number' ? item.bytes : undefined;
      if (!path || !expectedSha) continue;

      const fileBytes = extractedByPath.get(path);
      if (!fileBytes) {
        issues.push({
          severity: 'error',
          code: 'missing_file',
          path,
          message: `清单记录的文件「${path}」在压缩包中缺失。`,
        });
        continue;
      }

      if (expectedBytes !== undefined && fileBytes.byteLength !== expectedBytes) {
        issues.push({
          severity: 'error',
          code: 'size_mismatch',
          path,
          message: `文件「${path}」字节大小不匹配（预期 ${expectedBytes} B，实际 ${fileBytes.byteLength} B）。`,
        });
        continue;
      }

      const actualSha = await computeSha256Hex(fileBytes);
      if (actualSha !== expectedSha.toLowerCase()) {
        issues.push({
          severity: 'error',
          code: 'sha256_mismatch',
          path,
          message: `文件「${path}」SHA-256 校验不一致，内容可能已损坏或被修改。`,
        });
        continue;
      }

      verifiedFileCount += 1;
    }
  }

  const hasError = issues.some((issue) => issue.severity === 'error');
  return {
    ok: !hasError,
    fileName,
    totalSizeBytes: bytes.byteLength,
    entryCount: entries.length,
    verifiedFileCount,
    hasSha256Manifest,
    manifest: manifestSummary,
    issues,
  };
}

/**
 * 核验用户从本地选择的传世归档包 File 对象（零上传）。
 */
export async function verifyHeritageArchiveFile(
  file: File,
): Promise<HeritageArchiveVerificationReport> {
  const buffer = await file.arrayBuffer();
  return verifyHeritageArchiveBytes(new Uint8Array(buffer), file.name);
}

import { type FileHandle, open } from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { computeCrc32 } from "./streaming-zip";

/**
 * 传世归档 ZIP 读取 Seam 与双 Adapter（ADR-0246）：
 * - DiskZipReaderAdapter：生产环境基于 FileHandle 按 Central Directory 偏移随机读取单条条目，Node 堆内存 O(1)；
 * - MemoryZipReaderAdapter：单测与端到端往返测试直接读取 Uint8Array，零磁盘 I/O。
 */

export const MAX_ZIP_ENTRIES = 5000;
export const MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
export const MAX_HERITAGE_ARCHIVE_UPLOAD_BYTES = 300 * 1024 * 1024;

export interface ZipEntryMeta {
  path: string;
  compressionMethod: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
}

export interface ArchiveZipReader {
  listEntries(): ZipEntryMeta[];
  hasEntry(path: string): boolean;
  readEntry(path: string): Promise<Uint8Array | null>;
  readTextEntry(path: string): Promise<string | null>;
  close(): Promise<void>;
}

interface InternalZipEntry extends ZipEntryMeta {
  localHeaderOffset: number;
}

const textDecoder = new TextDecoder("utf-8");

export function normalizeSafeZipPath(rawPath: string): string {
  const normalized = rawPath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (
    !normalized ||
    normalized.includes("\0") ||
    normalized.split("/").some((seg) => seg === "..")
  ) {
    throw new Error(`ZIP 条目路径不安全：${rawPath}`);
  }
  return normalized;
}

function findEndOfCentralDirectory(tail: Uint8Array): number {
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (
      tail[i] === 0x50 &&
      tail[i + 1] === 0x4b &&
      tail[i + 2] === 0x05 &&
      tail[i + 3] === 0x06
    ) {
      return i;
    }
  }
  return -1;
}

function parseCentralDirectoryBuffer(
  cdBuf: Uint8Array,
  expectedEntries: number,
  fileSize: number,
): Map<string, InternalZipEntry> {
  if (expectedEntries > MAX_ZIP_ENTRIES) {
    throw new Error(
      `ZIP 条目数量超过上限（${expectedEntries} > ${MAX_ZIP_ENTRIES}）`,
    );
  }
  const view = new DataView(cdBuf.buffer, cdBuf.byteOffset, cdBuf.byteLength);
  const map = new Map<string, InternalZipEntry>();
  let cursor = 0;

  for (let i = 0; i < expectedEntries; i += 1) {
    if (cursor + 46 > cdBuf.length) {
      throw new Error("ZIP 中央目录条目截断");
    }
    const sig = view.getUint32(cursor, true);
    if (sig !== 0x02014b50) {
      throw new Error("ZIP 中央目录条目标记损坏");
    }
    const compressionMethod = view.getUint16(cursor + 10, true);
    const crc32 = view.getUint32(cursor + 16, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const nameStart = cursor + 46;
    const nameEnd = nameStart + nameLen;
    if (nameEnd > cdBuf.length) {
      throw new Error("ZIP 中央目录文件名越界");
    }
    const rawName = textDecoder.decode(cdBuf.subarray(nameStart, nameEnd));
    cursor = nameEnd + extraLen + commentLen;

    // 跳过目录条目
    if (rawName.endsWith("/")) continue;

    const safePath = normalizeSafeZipPath(rawName);
    if (localHeaderOffset >= fileSize) {
      throw new Error(`ZIP 条目偏移越界：${safePath}`);
    }
    if (uncompressedSize > MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES) {
      throw new Error(`ZIP 条目解压体积超过 50MB 上限：${safePath}`);
    }

    map.set(safePath, {
      path: safePath,
      compressionMethod,
      crc32,
      compressedSize,
      uncompressedSize,
      localHeaderOffset,
    });
  }

  return map;
}

function decompressAndVerifyEntry(
  entry: InternalZipEntry,
  compressed: Uint8Array,
): Uint8Array {
  let content: Uint8Array;
  if (entry.compressionMethod === 0) {
    content = compressed;
  } else if (entry.compressionMethod === 8) {
    const inflated = inflateRawSync(compressed, {
      maxOutputLength: MAX_ZIP_ENTRY_UNCOMPRESSED_BYTES,
    });
    content = new Uint8Array(
      inflated.buffer,
      inflated.byteOffset,
      inflated.byteLength,
    );
  } else {
    throw new Error(
      `不支持的 ZIP 压缩方式（method=${entry.compressionMethod}）：${entry.path}`,
    );
  }

  if (content.byteLength !== entry.uncompressedSize) {
    throw new Error(`ZIP 条目解压长度不匹配：${entry.path}`);
  }
  const actualCrc = computeCrc32(content);
  if (actualCrc !== entry.crc32) {
    throw new Error(`ZIP 条目 CRC32 校验失败：${entry.path}`);
  }
  return content;
}

function stripUtf8Bom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

class MemoryZipReaderAdapter implements ArchiveZipReader {
  private readonly bytes: Uint8Array;
  private readonly entries: Map<string, InternalZipEntry>;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    const tailLen = Math.min(bytes.length, 22 + 65535);
    const tailStart = bytes.length - tailLen;
    const tail = bytes.subarray(tailStart);
    const eocdInTail = findEndOfCentralDirectory(tail);
    if (eocdInTail < 0) {
      throw new Error("未找到有效的 ZIP 尾目录签名（不是合法的 .zip 归档包）");
    }
    const eocdOffset = tailStart + eocdInTail;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const centralDirSize = view.getUint32(eocdOffset + 12, true);
    const centralDirOffset = view.getUint32(eocdOffset + 16, true);
    if (centralDirOffset + centralDirSize > bytes.length) {
      throw new Error("ZIP 中央目录偏移越界，文件可能已截断损坏");
    }
    const cdBuf = bytes.subarray(
      centralDirOffset,
      centralDirOffset + centralDirSize,
    );
    this.entries = parseCentralDirectoryBuffer(
      cdBuf,
      totalEntries,
      bytes.length,
    );
  }

  listEntries(): ZipEntryMeta[] {
    return [...this.entries.values()].map(
      ({
        path,
        compressionMethod,
        crc32,
        compressedSize,
        uncompressedSize,
      }) => ({
        path,
        compressionMethod,
        crc32,
        compressedSize,
        uncompressedSize,
      }),
    );
  }

  hasEntry(path: string): boolean {
    return this.entries.has(path.replace(/\\/g, "/").replace(/^\/+/, ""));
  }

  async readEntry(path: string): Promise<Uint8Array | null> {
    const key = path.replace(/\\/g, "/").replace(/^\/+/, "");
    const entry = this.entries.get(key);
    if (!entry) return null;

    const offset = entry.localHeaderOffset;
    if (offset + 30 > this.bytes.length) {
      throw new Error(`ZIP 本地文件头截断：${entry.path}`);
    }
    const view = new DataView(
      this.bytes.buffer,
      this.bytes.byteOffset + offset,
      30,
    );
    if (view.getUint32(0, true) !== 0x04034b50) {
      throw new Error(`ZIP 本地文件头签名损坏：${entry.path}`);
    }
    const nameLen = view.getUint16(26, true);
    const extraLen = view.getUint16(28, true);
    const dataStart = offset + 30 + nameLen + extraLen;
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > this.bytes.length) {
      throw new Error(`ZIP 条目数据越界：${entry.path}`);
    }
    return decompressAndVerifyEntry(
      entry,
      this.bytes.subarray(dataStart, dataEnd),
    );
  }

  async readTextEntry(path: string): Promise<string | null> {
    const data = await this.readEntry(path);
    if (!data) return null;
    return stripUtf8Bom(textDecoder.decode(data));
  }

  async close(): Promise<void> {
    // 内存适配器无外部句柄需要释放
  }
}

class DiskZipReaderAdapter implements ArchiveZipReader {
  private handle: FileHandle | null;
  private readonly fileSize: number;
  private readonly entries: Map<string, InternalZipEntry>;

  constructor(
    handle: FileHandle,
    fileSize: number,
    entries: Map<string, InternalZipEntry>,
  ) {
    this.handle = handle;
    this.fileSize = fileSize;
    this.entries = entries;
  }

  listEntries(): ZipEntryMeta[] {
    return [...this.entries.values()].map(
      ({
        path,
        compressionMethod,
        crc32,
        compressedSize,
        uncompressedSize,
      }) => ({
        path,
        compressionMethod,
        crc32,
        compressedSize,
        uncompressedSize,
      }),
    );
  }

  hasEntry(path: string): boolean {
    return this.entries.has(path.replace(/\\/g, "/").replace(/^\/+/, ""));
  }

  async readEntry(path: string): Promise<Uint8Array | null> {
    if (!this.handle) {
      throw new Error("ZIP 读取器已关闭");
    }
    const key = path.replace(/\\/g, "/").replace(/^\/+/, "");
    const entry = this.entries.get(key);
    if (!entry) return null;

    const headerBuf = Buffer.allocUnsafe(30);
    const { bytesRead: hdrRead } = await this.handle.read(
      headerBuf,
      0,
      30,
      entry.localHeaderOffset,
    );
    if (hdrRead < 30) {
      throw new Error(`ZIP 本地文件头截断：${entry.path}`);
    }
    const view = new DataView(
      headerBuf.buffer,
      headerBuf.byteOffset,
      headerBuf.byteLength,
    );
    if (view.getUint32(0, true) !== 0x04034b50) {
      throw new Error(`ZIP 本地文件头签名损坏：${entry.path}`);
    }
    const nameLen = view.getUint16(26, true);
    const extraLen = view.getUint16(28, true);
    const dataStart = entry.localHeaderOffset + 30 + nameLen + extraLen;
    if (dataStart + entry.compressedSize > this.fileSize) {
      throw new Error(`ZIP 条目数据越界：${entry.path}`);
    }

    const compressedBuf = Buffer.allocUnsafe(entry.compressedSize);
    let totalRead = 0;
    while (totalRead < entry.compressedSize) {
      const { bytesRead } = await this.handle.read(
        compressedBuf,
        totalRead,
        entry.compressedSize - totalRead,
        dataStart + totalRead,
      );
      if (bytesRead <= 0) break;
      totalRead += bytesRead;
    }
    if (totalRead !== entry.compressedSize) {
      throw new Error(`ZIP 条目读取不完整：${entry.path}`);
    }

    return decompressAndVerifyEntry(
      entry,
      new Uint8Array(
        compressedBuf.buffer,
        compressedBuf.byteOffset,
        compressedBuf.byteLength,
      ),
    );
  }

  async readTextEntry(path: string): Promise<string | null> {
    const data = await this.readEntry(path);
    if (!data) return null;
    return stripUtf8Bom(textDecoder.decode(data));
  }

  async close(): Promise<void> {
    if (this.handle) {
      const h = this.handle;
      this.handle = null;
      await h.close();
    }
  }
}

export function createMemoryZipReader(bytes: Uint8Array): ArchiveZipReader {
  return new MemoryZipReaderAdapter(bytes);
}

export async function openDiskZipReader(
  filePath: string,
): Promise<ArchiveZipReader> {
  const handle = await open(filePath, "r");
  try {
    const stat = await handle.stat();
    const fileSize = stat.size;
    if (fileSize < 22) {
      throw new Error("文件过小，不是合法的 .zip 归档包");
    }

    const tailLen = Math.min(fileSize, 22 + 65535);
    const tailOffset = fileSize - tailLen;
    const tailBuf = Buffer.allocUnsafe(tailLen);
    await handle.read(tailBuf, 0, tailLen, tailOffset);
    const tailBytes = new Uint8Array(
      tailBuf.buffer,
      tailBuf.byteOffset,
      tailBuf.byteLength,
    );
    const eocdInTail = findEndOfCentralDirectory(tailBytes);
    if (eocdInTail < 0) {
      throw new Error("未找到有效的 ZIP 尾目录签名（不是合法的 .zip 归档包）");
    }

    const view = new DataView(
      tailBytes.buffer,
      tailBytes.byteOffset + eocdInTail,
      22,
    );
    const totalEntries = view.getUint16(10, true);
    const centralDirSize = view.getUint32(12, true);
    const centralDirOffset = view.getUint32(16, true);
    if (centralDirOffset + centralDirSize > fileSize) {
      throw new Error("ZIP 中央目录偏移越界，文件可能已截断损坏");
    }

    const cdBuf = Buffer.allocUnsafe(centralDirSize);
    let cdRead = 0;
    while (cdRead < centralDirSize) {
      const { bytesRead } = await handle.read(
        cdBuf,
        cdRead,
        centralDirSize - cdRead,
        centralDirOffset + cdRead,
      );
      if (bytesRead <= 0) break;
      cdRead += bytesRead;
    }
    if (cdRead !== centralDirSize) {
      throw new Error("ZIP 中央目录读取不完整");
    }

    const entries = parseCentralDirectoryBuffer(
      new Uint8Array(cdBuf.buffer, cdBuf.byteOffset, cdBuf.byteLength),
      totalEntries,
      fileSize,
    );

    return new DiskZipReaderAdapter(handle, fileSize, entries);
  } catch (err) {
    await handle.close().catch(() => {});
    throw err;
  }
}

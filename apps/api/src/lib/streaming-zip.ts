import { deflateRawSync } from "node:zlib";

export interface ZipEntryInput {
  /** ZIP 内部相对路径，使用 `/` 分隔（支持 UTF-8 中文路径） */
  path: string;
  /** 文件内容（Uint8Array 或 UTF-8 字符串） */
  data: Uint8Array | string;
  /**
   * 压缩策略：
   * - `deflate`：适用于文本（.txt/.ged/.md/.json）
   * - `store`：适用于已压缩图片（.jpg/.png/.webp/.gif），零重压缩开销
   */
  compression?: "deflate" | "store";
  /** 可选修改时间，默认当前时间 */
  modifiedAt?: Date;
}

interface CentralDirectoryEntry {
  nameBytes: Uint8Array;
  compressionMethod: number;
  dosTime: number;
  dosDate: number;
  crc32: number;
  compressedSize: number;
  uncompressedSize: number;
  localHeaderOffset: number;
}

const UTF8_FLAG = 0x0800;
const encoder = new TextEncoder();

// 标准 IEEE 802.3 CRC32 查找表
const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let j = 0; j < 8; j += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function computeCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    const byte = bytes[i] ?? 0;
    const tableValue = CRC32_TABLE[(crc ^ byte) & 0xff] ?? 0;
    crc = tableValue ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = (hours << 11) | (minutes << 5) | seconds;
  const dosDate = ((year - 1980) << 9) | (month << 5) | day;
  return { dosTime, dosDate };
}

function normalizeZipPath(rawPath: string): string {
  return rawPath.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/+/g, "/");
}

function buildLocalFileHeader(entry: CentralDirectoryEntry): Uint8Array {
  const header = new Uint8Array(30 + entry.nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x04034b50, true); // Local file header signature
  view.setUint16(4, 20, true); // Version needed to extract (2.0)
  view.setUint16(6, UTF8_FLAG, true); // General purpose bit flag (UTF-8)
  view.setUint16(8, entry.compressionMethod, true);
  view.setUint16(10, entry.dosTime, true);
  view.setUint16(12, entry.dosDate, true);
  view.setUint32(14, entry.crc32, true);
  view.setUint32(18, entry.compressedSize, true);
  view.setUint32(22, entry.uncompressedSize, true);
  view.setUint16(26, entry.nameBytes.length, true);
  view.setUint16(28, 0, true); // Extra field length
  header.set(entry.nameBytes, 30);
  return header;
}

function buildCentralDirectoryHeader(entry: CentralDirectoryEntry): Uint8Array {
  const header = new Uint8Array(46 + entry.nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, 0x02014b50, true); // Central file header signature
  view.setUint16(4, 20, true); // Version made by
  view.setUint16(6, 20, true); // Version needed to extract
  view.setUint16(8, UTF8_FLAG, true); // UTF-8 filename flag
  view.setUint16(10, entry.compressionMethod, true);
  view.setUint16(12, entry.dosTime, true);
  view.setUint16(14, entry.dosDate, true);
  view.setUint32(16, entry.crc32, true);
  view.setUint32(20, entry.compressedSize, true);
  view.setUint32(24, entry.uncompressedSize, true);
  view.setUint16(28, entry.nameBytes.length, true);
  view.setUint16(30, 0, true); // Extra field length
  view.setUint16(32, 0, true); // File comment length
  view.setUint16(34, 0, true); // Disk number start
  view.setUint16(36, 0, true); // Internal file attributes
  view.setUint32(38, 0, true); // External file attributes
  view.setUint32(42, entry.localHeaderOffset, true);
  header.set(entry.nameBytes, 46);
  return header;
}

function buildEndOfCentralDirectory(
  entryCount: number,
  centralDirSize: number,
  centralDirOffset: number,
): Uint8Array {
  const eocd = new Uint8Array(22);
  const view = new DataView(eocd.buffer);
  view.setUint32(0, 0x06054b50, true); // End of central dir signature
  view.setUint16(4, 0, true); // Number of this disk
  view.setUint16(6, 0, true); // Disk where central directory starts
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, centralDirSize, true);
  view.setUint32(16, centralDirOffset, true);
  view.setUint16(20, 0, true); // Comment length
  return eocd;
}

/**
 * 零外部依赖的流式 ZIP 字节生成器（ADR-0239）：
 * 逐条消费异步条目，立即产出本地头与载荷，最后统一写出 Central Directory + EOCD。
 */
export async function* generateStreamingZipChunks(
  entries: AsyncIterable<ZipEntryInput> | Iterable<ZipEntryInput>,
): AsyncGenerator<Uint8Array> {
  const centralDirectory: CentralDirectoryEntry[] = [];
  let offset = 0;

  for await (const rawEntry of entries) {
    const normalizedPath = normalizeZipPath(rawEntry.path);
    if (!normalizedPath) continue;

    const nameBytes = encoder.encode(normalizedPath);
    const uncompressed =
      typeof rawEntry.data === "string"
        ? encoder.encode(rawEntry.data)
        : rawEntry.data;
    const crc32 = computeCrc32(uncompressed);
    const { dosTime, dosDate } = toDosDateTime(
      rawEntry.modifiedAt ?? new Date(),
    );

    const preferDeflate =
      (rawEntry.compression ?? "deflate") === "deflate" &&
      uncompressed.length > 0;
    let payload: Uint8Array = uncompressed;
    let compressionMethod = 0; // STORE

    if (preferDeflate) {
      const deflated = deflateRawSync(uncompressed, { level: 6 });
      if (deflated.length < uncompressed.length) {
        payload = new Uint8Array(
          deflated.buffer,
          deflated.byteOffset,
          deflated.byteLength,
        );
        compressionMethod = 8; // DEFLATE
      }
    }

    const record: CentralDirectoryEntry = {
      nameBytes,
      compressionMethod,
      dosTime,
      dosDate,
      crc32,
      compressedSize: payload.length,
      uncompressedSize: uncompressed.length,
      localHeaderOffset: offset,
    };

    const localHeader = buildLocalFileHeader(record);
    yield localHeader;
    offset += localHeader.length;

    if (payload.length > 0) {
      yield payload;
      offset += payload.length;
    }

    centralDirectory.push(record);
  }

  const centralDirOffset = offset;
  let centralDirSize = 0;
  for (const record of centralDirectory) {
    const cdHeader = buildCentralDirectoryHeader(record);
    yield cdHeader;
    centralDirSize += cdHeader.length;
  }

  yield buildEndOfCentralDirectory(
    centralDirectory.length,
    centralDirSize,
    centralDirOffset,
  );
}

/**
 * 构造流式 ZIP HTTP Response，含 RFC 5987 UTF-8 文件名头，供浏览器直接下载。
 */
export function createStreamingZipResponse(
  entries: AsyncIterable<ZipEntryInput> | Iterable<ZipEntryInput>,
  fileName: string,
): Response {
  const safeAsciiFallback =
    fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") ||
    "family-archive.zip";
  const encodedUtf8Name = encodeURIComponent(fileName);

  const iterator = generateStreamingZipChunks(entries);
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) {
          controller.close();
          return;
        }
        controller.enqueue(next.value);
      } catch (err) {
        controller.error(err);
      }
    },
    async cancel() {
      await iterator.return?.(undefined);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeAsciiFallback}"; filename*=UTF-8''${encodedUtf8Name}`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

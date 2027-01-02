import { inflateRawSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  computeCrc32,
  createStreamingZipResponse,
  generateStreamingZipChunks,
  type ZipEntryInput,
} from "./streaming-zip";

interface ParsedZipEntry {
  path: string;
  compressionMethod: number;
  data: Uint8Array;
}

function parseZipBuffer(buf: Uint8Array): ParsedZipEntry[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const decoder = new TextDecoder("utf-8");
  const entries: ParsedZipEntry[] = [];
  let offset = 0;

  while (
    offset + 4 <= buf.length &&
    view.getUint32(offset, true) === 0x04034b50
  ) {
    const compressionMethod = view.getUint16(offset + 8, true);
    const expectedCrc = view.getUint32(offset + 14, true);
    const compressedSize = view.getUint32(offset + 18, true);
    const uncompressedSize = view.getUint32(offset + 22, true);
    const nameLen = view.getUint16(offset + 26, true);
    const extraLen = view.getUint16(offset + 28, true);
    const nameStart = offset + 30;
    const path = decoder.decode(buf.subarray(nameStart, nameStart + nameLen));
    const dataStart = nameStart + nameLen + extraLen;
    const compressed = buf.subarray(dataStart, dataStart + compressedSize);
    const data =
      compressionMethod === 8
        ? new Uint8Array(inflateRawSync(compressed))
        : compressed;

    expect(data.length).toBe(uncompressedSize);
    expect(computeCrc32(data)).toBe(expectedCrc);

    entries.push({ path, compressionMethod, data });
    offset = dataStart + compressedSize;
  }

  // Verify Central Directory + EOCD signatures exist at the tail
  expect(view.getUint32(offset, true)).toBe(
    entries.length > 0 ? 0x02014b50 : 0x06054b50,
  );
  const eocdOffset = buf.length - 22;
  expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
  expect(view.getUint16(eocdOffset + 10, true)).toBe(entries.length);

  return entries;
}

describe("streaming-zip (ADR-0239)", () => {
  it("支持 UTF-8 中文路径、DEFLATE 文本压缩与 STORE 图片直出并完整校验 CRC32", async () => {
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);
    const longText = "桐梓毛台陈氏宗谱传世归档测试内容。\n".repeat(40);

    async function* source(): AsyncGenerator<ZipEntryInput> {
      yield {
        path: "README.txt",
        data: longText,
        compression: "deflate",
      };
      yield {
        path: "media/portraits/陈伯温.jpg",
        data: fakeJpeg,
        compression: "store",
      };
    }

    const chunks: Uint8Array[] = [];
    for await (const chunk of generateStreamingZipChunks(source())) {
      chunks.push(chunk);
    }
    const total = chunks.reduce((sum, c) => sum + c.length, 0);
    const merged = new Uint8Array(total);
    let pos = 0;
    for (const c of chunks) {
      merged.set(c, pos);
      pos += c.length;
    }

    const parsed = parseZipBuffer(merged);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]?.path).toBe("README.txt");
    expect(parsed[0]?.compressionMethod).toBe(8);
    expect(new TextDecoder().decode(parsed[0]?.data)).toBe(longText);

    expect(parsed[1]?.path).toBe("media/portraits/陈伯温.jpg");
    expect(parsed[1]?.compressionMethod).toBe(0);
    expect(Array.from(parsed[1]?.data ?? [])).toEqual(Array.from(fakeJpeg));
  });

  it("createStreamingZipResponse 返回标准 application/zip 与 RFC 5987 中文文件名响应头", async () => {
    const response = createStreamingZipResponse(
      [{ path: "lineage.ged", data: "0 HEAD\n1 GEDC\n2 VERS 7.0\n0 TRLR\n" }],
      "桐梓陈氏-传世归档-2027-01-02.zip",
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/zip");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Disposition")).toContain(
      "filename*=UTF-8''",
    );

    const bytes = new Uint8Array(await response.arrayBuffer());
    const parsed = parseZipBuffer(bytes);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.path).toBe("lineage.ged");
  });
});

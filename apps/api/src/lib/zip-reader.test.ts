import { randomUUID } from "node:crypto";
import { unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  createStreamingZipResponse,
  type ZipEntryInput,
} from "./streaming-zip";
import {
  createMemoryZipReader,
  normalizeSafeZipPath,
  openDiskZipReader,
} from "./zip-reader";

async function buildZipBytes(entries: ZipEntryInput[]): Promise<Uint8Array> {
  async function* gen() {
    for (const entry of entries) {
      yield entry;
    }
  }
  const res = createStreamingZipResponse(gen(), "test.zip");
  return new Uint8Array(await res.arrayBuffer());
}

describe("ArchiveZipReader (Memory & Disk Adapters)", () => {
  it("MemoryZipReaderAdapter 与 DiskZipReaderAdapter 均能完整读取 DEFLATE 文本、STORE 二进制与 UTF-8 中文路径", async () => {
    const pngStub = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01, 0x02, 0x03,
    ]);
    const zipBytes = await buildZipBytes([
      {
        path: "README.txt",
        data: "《桐梓毛台陈氏宗谱》传世归档",
        compression: "deflate",
      },
      {
        path: "lineage/01-文祥公支.ged",
        data: "\uFEFF0 HEAD\n1 GEDC\n2 VERS 7.0\n0 TRLR\n",
        compression: "deflate",
      },
      {
        path: "media/portraits/陈文祥-12345678.png",
        data: pngStub,
        compression: "store",
      },
    ]);

    // 1. 内存适配器
    const memReader = createMemoryZipReader(zipBytes);
    expect(memReader.listEntries().map((e) => e.path)).toEqual([
      "README.txt",
      "lineage/01-文祥公支.ged",
      "media/portraits/陈文祥-12345678.png",
    ]);
    expect(await memReader.readTextEntry("README.txt")).toBe(
      "《桐梓毛台陈氏宗谱》传世归档",
    );
    // 自动剥离 UTF-8 BOM
    expect(await memReader.readTextEntry("lineage/01-文祥公支.ged")).toBe(
      "0 HEAD\n1 GEDC\n2 VERS 7.0\n0 TRLR\n",
    );
    expect(
      await memReader.readEntry("media/portraits/陈文祥-12345678.png"),
    ).toEqual(pngStub);
    expect(await memReader.readEntry("non-existent.txt")).toBeNull();
    await memReader.close();

    // 2. 磁盘适配器（流式落盘随机读取）
    const tmpPath = join(tmpdir(), `yunpu-zip-reader-test-${randomUUID()}.zip`);
    await writeFile(tmpPath, zipBytes);
    const diskReader = await openDiskZipReader(tmpPath);
    try {
      expect(diskReader.hasEntry("lineage/01-文祥公支.ged")).toBe(true);
      expect(await diskReader.readTextEntry("README.txt")).toBe(
        "《桐梓毛台陈氏宗谱》传世归档",
      );
      expect(
        await diskReader.readEntry("media/portraits/陈文祥-12345678.png"),
      ).toEqual(pngStub);
    } finally {
      await diskReader.close();
      await unlink(tmpPath).catch(() => {});
    }
  });

  it("拦截 Zip-Slip 路径穿越与被篡改的 CRC32 条目", async () => {
    expect(() => normalizeSafeZipPath("../etc/passwd")).toThrow("不安全");
    expect(() => normalizeSafeZipPath("a/../../b.txt")).toThrow("不安全");
    expect(normalizeSafeZipPath("/lineage/01.ged")).toBe("lineage/01.ged");

    const zipBytes = await buildZipBytes([
      {
        path: "manifest.json",
        data: '{"ok":true}',
        compression: "store",
      },
    ]);
    // 篡改 store 载荷中的一个字节
    const tampered = new Uint8Array(zipBytes);
    const payloadIdx = Buffer.from(tampered).indexOf(
      Buffer.from('{"ok":true}'),
    );
    expect(payloadIdx).toBeGreaterThan(0);
    tampered[payloadIdx + 2] = 0x58; // 'X'

    const reader = createMemoryZipReader(tampered);
    await expect(reader.readEntry("manifest.json")).rejects.toThrow("CRC32");
  });
});

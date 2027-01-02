import { createHash } from 'node:crypto';
import { deflateRawSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { verifyHeritageArchiveBytes } from './heritageArchiveVerifier';

const encoder = new TextEncoder();

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i] ?? 0;
    for (let k = 0; k < 8; k += 1) {
      crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1;
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function buildTestZip(
  entries: Array<{ path: string; data: Uint8Array; compress?: boolean }>,
): Uint8Array {
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path);
    const crc = crc32(entry.data);
    const method = entry.compress ? 8 : 0;
    const payload = entry.compress
      ? new Uint8Array(deflateRawSync(entry.data))
      : entry.data;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, method, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, payload.length, true);
    lv.setUint32(22, entry.data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    lfh.set(nameBytes, 30);

    localParts.push(lfh, payload);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, payload.length, true);
    cv.setUint32(24, entry.data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);
    centralParts.push(cdh);

    offset += lfh.length + payload.length;
  }

  const centralSize = centralParts.reduce((s, p) => s + p.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  const all = [...localParts, ...centralParts, eocd];
  const total = all.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const part of all) {
    out.set(part, pos);
    pos += part.length;
  }
  return out;
}

describe('verifyHeritageArchiveBytes', () => {
  it('校验合法传世归档包（含中文路径、DEFLATE 文本、STORE 图像与 SHA-256 清单）通过', async () => {
    const readmeBytes = encoder.encode('《桐梓毛台陈氏宗谱》家族传世归档包\n');
    const gedBytes = encoder.encode('0 HEAD\n1 GEDC\n2 VERS 7.0\n0 TRLR\n');
    const portraitBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);

    const manifest = {
      schemaVersion: 1,
      checksumAlgorithm: 'sha256',
      exportedAt: '2027-01-02T00:00:00.000Z',
      project: {
        id: 'proj-1',
        name: '桐梓毛台陈氏宗谱',
        surname: '陈',
        hallName: '颍川堂',
      },
      lineages: [
        {
          id: 'lin-1',
          name: '文祥公支',
          filePath: 'lineage/01-文祥公支.ged',
          personCount: 88,
        },
      ],
      articles: [],
      media: [
        {
          kind: 'portrait',
          zipPath: 'media/portraits/陈文祥-12345678.jpg',
          status: 'included',
        },
        {
          kind: 'gallery',
          zipPath: 'media/gallery/old.jpg',
          status: 'missing',
        },
      ],
      files: [
        { path: 'README.txt', bytes: readmeBytes.length, sha256: sha256(readmeBytes) },
        {
          path: 'lineage/01-文祥公支.ged',
          bytes: gedBytes.length,
          sha256: sha256(gedBytes),
        },
        {
          path: 'media/portraits/陈文祥-12345678.jpg',
          bytes: portraitBytes.length,
          sha256: sha256(portraitBytes),
        },
      ],
    };

    const zipBytes = buildTestZip([
      { path: 'README.txt', data: readmeBytes, compress: true },
      { path: 'lineage/01-文祥公支.ged', data: gedBytes, compress: true },
      { path: 'media/portraits/陈文祥-12345678.jpg', data: portraitBytes, compress: false },
      {
        path: 'manifest.json',
        data: encoder.encode(JSON.stringify(manifest)),
        compress: true,
      },
    ]);

    const report = await verifyHeritageArchiveBytes(zipBytes, 'test.zip');
    expect(report.ok).toBe(true);
    expect(report.hasSha256Manifest).toBe(true);
    expect(report.verifiedFileCount).toBe(3);
    expect(report.entryCount).toBe(4);
    expect(report.manifest).toEqual({
      projectName: '桐梓毛台陈氏宗谱',
      surname: '陈',
      hallName: '颍川堂',
      exportedAt: '2027-01-02T00:00:00.000Z',
      lineageCount: 1,
      personCount: 88,
      articleCount: 0,
      includedMediaCount: 1,
      missingMediaCount: 1,
    });
    expect(report.issues.map((i) => i.code)).toEqual(['export_missing_media']);
  });

  it('检出文件 SHA-256 被篡改与清单文件缺失', async () => {
    const readmeBytes = encoder.encode('tampered content');
    const manifest = {
      schemaVersion: 1,
      checksumAlgorithm: 'sha256',
      exportedAt: '2027-01-02T00:00:00.000Z',
      project: { name: '测试家族' },
      lineages: [],
      articles: [],
      media: [],
      files: [
        {
          path: 'README.txt',
          bytes: readmeBytes.length,
          sha256: '0'.repeat(64),
        },
        {
          path: 'lineage/01-主支.ged',
          bytes: 10,
          sha256: '1'.repeat(64),
        },
      ],
    };

    const zipBytes = buildTestZip([
      { path: 'README.txt', data: readmeBytes, compress: true },
      {
        path: 'manifest.json',
        data: encoder.encode(JSON.stringify(manifest)),
        compress: true,
      },
    ]);

    const report = await verifyHeritageArchiveBytes(zipBytes, 'tampered.zip');
    expect(report.ok).toBe(false);
    expect(report.issues.map((i) => i.code)).toEqual([
      'sha256_mismatch',
      'missing_file',
    ]);
  });

  it('拒绝非法非 ZIP 文件', async () => {
    const report = await verifyHeritageArchiveBytes(
      encoder.encode('not a zip file'),
      'fake.zip',
    );
    expect(report.ok).toBe(false);
    expect(report.issues[0]?.code).toBe('invalid_zip');
  });
});

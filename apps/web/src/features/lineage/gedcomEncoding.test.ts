import { describe, expect, it } from 'vitest';
import { decodeGedcomBytes } from './gedcomEncoding';
import {
  formatGedcomReportJson,
  formatGedcomReportText,
} from './gedcomDiagnosticsExport';

function toArrayBuffer(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

describe('gedcomEncoding', () => {
  it('detects UTF-8 with BOM and clean UTF-8 without BOM', () => {
    const encoder = new TextEncoder();
    const raw = encoder.encode('0 HEAD\n1 CHAR UTF-8\n0 @I1@ INDI\n1 NAME 张三 /张/\n0 TRLR');
    const withBom = new Uint8Array(raw.length + 3);
    withBom.set([0xef, 0xbb, 0xbf], 0);
    withBom.set(raw, 3);

    const bomRes = decodeGedcomBytes(withBom.buffer, 'auto');
    expect(bomRes.encoding).toBe('utf-8');
    expect(bomRes.text).toContain('张三');
    expect(bomRes.replacementCharCount).toBe(0);

    const plainRes = decodeGedcomBytes(raw.buffer, 'auto');
    expect(plainRes.encoding).toBe('utf-8');
    expect(plainRes.text).toContain('张三');
  });

  it('auto-falls back to GB18030 for non-UTF-8 GBK bytes', () => {
    // "0 @I1@ INDI\n1 NAME " + GBK("张三") [0xD5, 0xC5, 0xC8, 0xFD]
    const prefix = Array.from(new TextEncoder().encode('0 @I1@ INDI\n1 NAME '));
    const gbkName = [0xd5, 0xc5, 0xc8, 0xfd];
    const buf = toArrayBuffer([...prefix, ...gbkName]);

    const res = decodeGedcomBytes(buf, 'auto');
    expect(res.encoding).toBe('gb18030');
    expect(res.text).toContain('张三');
  });

  it('detects UTF-16 LE BOM and supports manual override', () => {
    // BOM FF FE + '0 HEAD' in UTF-16LE
    const chars = '0 HEAD';
    const bytes: number[] = [0xff, 0xfe];
    for (let i = 0; i < chars.length; i += 1) {
      bytes.push(chars.charCodeAt(i), 0x00);
    }
    const res = decodeGedcomBytes(toArrayBuffer(bytes), 'auto');
    expect(res.encoding).toBe('utf-16le');
    expect(res.text).toContain('0 HEAD');

    const forced = decodeGedcomBytes(
      new TextEncoder().encode('0 HEAD').buffer,
      'utf-8',
    );
    expect(forced.encoding).toBe('utf-8');
    expect(forced.detectionReason).toContain('手动指定');
  });
});

describe('gedcomDiagnosticsExport', () => {
  it('formats readable TXT and valid JSON diagnostic reports', () => {
    const payload = {
      fileName: 'chen.ged',
      mode: 'create' as const,
      lineageName: '陈氏宗谱',
      encoding: 'utf-8',
      detectionReason: '自动识别为 UTF-8',
      generatedAt: '2026-12-21T00:00:00Z',
      stats: {
        personCount: 10,
        relationCount: 9,
        eventCount: 12,
        errorCount: 0,
        warningCount: 1,
        infoCount: 1,
      },
      stages: [
        {
          id: 's1',
          timestamp: '00:00:01',
          phase: 'parse',
          status: 'completed' as const,
          message: '解析完成',
          durationMs: 12,
        },
      ],
      diagnostics: [
        {
          severity: 'warning' as const,
          code: 'DANGLING_XREF' as const,
          lineNumber: 42,
          rawLine: '1 CHIL @I999@',
          xref: '@F1@',
          message: '家庭 @F1@ 中 CHIL 引用了不存在的人物 @I999@，已忽略',
          suggestion: '检查是否缺少 0 @I999@ INDI 记录。',
        },
      ],
      unknownTagSummary: [{ tag: 'INDI._CUSTOM', count: 3, sampleLineNumber: 15 }],
    };

    const txt = formatGedcomReportText(payload);
    expect(txt).toContain('chen.ged');
    expect(txt).toContain('[WARN] [DANGLING_XREF] [L42]');
    expect(txt).toContain('原文: 1 CHIL @I999@');
    expect(txt).toContain('INDI._CUSTOM: 3 处');

    const json = JSON.parse(formatGedcomReportJson(payload)) as typeof payload;
    expect(json.fileName).toBe('chen.ged');
    expect(json.diagnostics).toHaveLength(1);
  });
});

import { describe, expect, it } from 'vitest';
import type { GedcomStageLogEntry } from './gedcomDiagnosticsExport';
import { deriveDisplayStageLogs } from './gedcomStageLogs';

function makeEntry(
  overrides: Partial<GedcomStageLogEntry> &
    Pick<GedcomStageLogEntry, 'phase' | 'status' | 'message'>,
): GedcomStageLogEntry {
  return {
    id: `${overrides.phase}-${overrides.status}`,
    timestamp: '12:00:00',
    ...overrides,
  };
}

describe('deriveDisplayStageLogs', () => {
  it('merges repeated events for the same phase in-place while preserving first-seen order', () => {
    const raw: GedcomStageLogEntry[] = [
      makeEntry({ phase: 'client', status: 'completed', message: '已提交文件' }),
      makeEntry({ phase: 'parse', status: 'started', message: '正在解析…' }),
      makeEntry({
        phase: 'parse',
        status: 'completed',
        message: '解析完成',
        durationMs: 120,
      }),
      makeEntry({
        phase: 'write_persons',
        status: 'progress',
        message: '写入人物 50/100',
        current: 50,
        total: 100,
      }),
      makeEntry({
        phase: 'write_persons',
        status: 'progress',
        message: '写入人物 100/100',
        current: 100,
        total: 100,
      }),
    ];

    const snapshot = raw.map((e) => ({ ...e }));
    const display = deriveDisplayStageLogs(raw, 'running');
    expect(display).toHaveLength(3);
    expect(display.map((r) => r.phase)).toEqual([
      'client',
      'parse',
      'write_persons',
    ]);
    expect(display[1]).toMatchObject({
      id: 'phase-parse',
      status: 'completed',
      message: '解析完成',
      durationMs: 120,
    });
    expect(display[2]).toMatchObject({
      id: 'phase-write_persons',
      status: 'progress',
      message: '写入人物 100/100',
      current: 100,
      total: 100,
    });
    expect(raw).toEqual(snapshot);
  });

  it('auto-converges lingering started/progress rows to completed when import succeeds', () => {
    const raw: GedcomStageLogEntry[] = [
      makeEntry({ phase: 'parse', status: 'started', message: '正在解析…' }),
      makeEntry({ phase: 'write', status: 'progress', message: '正在写入…' }),
      makeEntry({
        phase: 'done',
        status: 'completed',
        message: '写入完成',
        durationMs: 340,
      }),
    ];

    const display = deriveDisplayStageLogs(raw, 'completed');
    expect(display.map((r) => r.status)).toEqual([
      'completed',
      'completed',
      'completed',
    ]);
  });

  it('auto-converges lingering rows to failed on error/disconnect without overwriting already completed rows', () => {
    const raw: GedcomStageLogEntry[] = [
      makeEntry({ phase: 'parse', status: 'completed', message: '解析完成' }),
      makeEntry({ phase: 'write', status: 'progress', message: '正在写入…' }),
    ];

    const display = deriveDisplayStageLogs(raw, 'failed');
    expect(display.map((r) => r.status)).toEqual(['completed', 'failed']);
  });

  it('handles empty logs, preserves prior failed rows, and ignores out-of-order progress after terminal status', () => {
    expect(deriveDisplayStageLogs([], 'running')).toEqual([]);
    expect(deriveDisplayStageLogs([], 'completed')).toEqual([]);
    expect(deriveDisplayStageLogs([], 'failed')).toEqual([]);

    const raw: GedcomStageLogEntry[] = [
      makeEntry({
        phase: 'parse',
        status: 'completed',
        message: '解析完成',
        durationMs: 88,
      }),
      makeEntry({
        phase: 'parse',
        status: 'progress',
        message: '乱序进度',
      }),
      makeEntry({
        phase: 'validate',
        status: 'failed',
        message: '校验失败',
      }),
    ];

    const display = deriveDisplayStageLogs(raw, 'completed');
    expect(display[0]).toMatchObject({
      phase: 'parse',
      status: 'completed',
      durationMs: 88,
    });
    expect(display[1]).toMatchObject({
      phase: 'validate',
      status: 'failed',
    });
  });
});

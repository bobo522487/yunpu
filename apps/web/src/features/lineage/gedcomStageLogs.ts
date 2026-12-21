import type { GedcomStageLogEntry } from './gedcomDiagnosticsExport';

export type GedcomImportOutcome = 'running' | 'completed' | 'failed';

function isTerminalStatus(status: GedcomStageLogEntry['status']): boolean {
  return status === 'completed' || status === 'failed';
}

/**
 * 将原始 SSE 阶段事件流按 `phase` 原地归并为「1 阶段 1 行」的展示列表（ADR-0144）。
 * - 同一 `phase` 的 `started` / `progress` / `completed` / `failed` 在原地更新，保持首次出现顺序；
 * - 已进入终态（`completed` / `failed`）的阶段行不会因乱序的 `started` / `progress` 回退回转圈；
 * - 当整次导入已结束（`completed` 或 `failed`）时，自动将任何仍停留在 `started` / `progress` 的行收敛为终态，彻底杜绝残留转圈。
 * 原始全量事件流仍保留给 `.txt` / `.json` 诊断报告导出使用。
 */
export function deriveDisplayStageLogs(
  rawLogs: readonly GedcomStageLogEntry[],
  outcome: GedcomImportOutcome,
): GedcomStageLogEntry[] {
  const rows: GedcomStageLogEntry[] = [];
  const indexByPhase = new Map<string, number>();

  for (const entry of rawLogs) {
    const existingIdx = indexByPhase.get(entry.phase);
    const prev = existingIdx === undefined ? undefined : rows[existingIdx];
    if (existingIdx === undefined || prev === undefined) {
      indexByPhase.set(entry.phase, rows.length);
      rows.push({
        ...entry,
        id: `phase-${entry.phase}`,
      });
      continue;
    }

    const nextStatus =
      isTerminalStatus(prev.status) && !isTerminalStatus(entry.status)
        ? prev.status
        : entry.status;

    rows[existingIdx] = {
      ...prev,
      timestamp: entry.timestamp,
      status: nextStatus,
      message: entry.message,
      current: entry.current ?? prev.current,
      total: entry.total ?? prev.total,
      durationMs: entry.durationMs ?? prev.durationMs,
    };
  }

  if (outcome === 'running') {
    return rows;
  }

  return rows.map((row) =>
    row.status === 'started' || row.status === 'progress'
      ? { ...row, status: outcome }
      : row,
  );
}

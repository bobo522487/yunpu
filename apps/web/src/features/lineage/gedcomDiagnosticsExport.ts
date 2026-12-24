import type {
  GedcomDiagnostic,
  GedcomPreviewMode,
  GedcomUnknownTagSummary,
} from '@yunpu/shared';

export interface GedcomStageLogEntry {
  id: string;
  timestamp: string;
  phase: string;
  status: 'started' | 'progress' | 'completed' | 'failed';
  message: string;
  current?: number;
  total?: number;
  durationMs?: number;
}

export interface GedcomReportExportPayload {
  fileName: string;
  mode: GedcomPreviewMode;
  lineageName?: string;
  encoding: string;
  detectionReason?: string;
  generatedAt: string;
  stats?: {
    personCount: number;
    relationCount: number;
    eventCount: number;
    errorCount?: number;
    warningCount?: number;
    infoCount?: number;
  };
  stages: GedcomStageLogEntry[];
  diagnostics: GedcomDiagnostic[];
  unknownTagSummary: GedcomUnknownTagSummary[];
}

const SEVERITY_LABEL: Record<GedcomDiagnostic['severity'], string> = {
  error: 'ERROR',
  warning: 'WARN',
  info: 'INFO',
};

export function formatGedcomReportText(
  payload: GedcomReportExportPayload,
): string {
  const lines: string[] = [];
  lines.push('=== 云谱 GEDCOM 导入诊断日志报告 ===');
  lines.push(`导出时间: ${payload.generatedAt}`);
  lines.push(`源文件: ${payload.fileName}`);
  lines.push(
    `导入模式: ${payload.mode === 'replace' ? '覆盖替换现有世系' : payload.mode === 'merge' ? '追加合并到已有世系' : '新建世系'}${payload.lineageName ? `（${payload.lineageName}）` : ''}`,
  );
  lines.push(
    `字符编码: ${payload.encoding}${payload.detectionReason ? `（${payload.detectionReason}）` : ''}`,
  );
  if (payload.stats) {
    lines.push(
      `数据统计: 人物 ${payload.stats.personCount} 人 / 关系 ${payload.stats.relationCount} 条 / 事件 ${payload.stats.eventCount} 条`,
    );
  }
  lines.push('');

  if (payload.stages.length > 0) {
    lines.push('--- 执行阶段日志 ---');
    for (const st of payload.stages) {
      const dur =
        typeof st.durationMs === 'number' ? ` (${st.durationMs}ms)` : '';
      lines.push(
        `[${st.timestamp}] [${st.phase.toUpperCase()}:${st.status.toUpperCase()}] ${st.message}${dur}`,
      );
    }
    lines.push('');
  }

  lines.push(`--- 诊断明细（共 ${payload.diagnostics.length} 条）---`);
  if (payload.diagnostics.length === 0) {
    lines.push('无异常或告警记录。');
  } else {
    for (const d of payload.diagnostics) {
      const loc = d.lineNumber ? `L${d.lineNumber}` : '-';
      const target = [d.xref, d.personName].filter(Boolean).join(' ');
      lines.push(
        `[${SEVERITY_LABEL[d.severity]}] [${d.code}] [${loc}]${target ? ` [${target}]` : ''} ${d.message}`,
      );
      if (d.rawLine) {
        lines.push(`    原文: ${d.rawLine}`);
      }
      if (d.suggestion) {
        lines.push(`    建议: ${d.suggestion}`);
      }
    }
  }

  if (payload.unknownTagSummary.length > 0) {
    lines.push('');
    lines.push('--- 未映射扩展/私有标签汇总 ---');
    for (const item of payload.unknownTagSummary) {
      lines.push(
        `  - ${item.tag}: ${item.count} 处${item.sampleLineNumber ? `（首次出现于第 ${item.sampleLineNumber} 行）` : ''}`,
      );
    }
  }

  return lines.join('\n');
}

export function formatGedcomReportJson(
  payload: GedcomReportExportPayload,
): string {
  return JSON.stringify(payload, null, 2);
}

export function triggerTextDownload(
  content: string,
  fileName: string,
  mimeType: string,
): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

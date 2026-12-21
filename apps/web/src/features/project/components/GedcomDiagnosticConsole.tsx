import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Info,
  Search,
} from 'lucide-react';
import type {
  GedcomDiagnostic,
  GedcomDiagnosticSeverity,
  GedcomUnknownTagSummary,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  formatGedcomReportJson,
  formatGedcomReportText,
  triggerTextDownload,
  type GedcomReportExportPayload,
} from '@/features/lineage/gedcomDiagnosticsExport';

export interface GedcomDiagnosticConsoleProps {
  diagnostics: GedcomDiagnostic[];
  unknownTagSummary: GedcomUnknownTagSummary[];
  diagnosticsTruncated?: boolean;
  totalDiagnosticCount?: number;
  exportPayload: Omit<
    GedcomReportExportPayload,
    'generatedAt' | 'diagnostics' | 'unknownTagSummary'
  >;
  defaultSeverity?: 'all' | GedcomDiagnosticSeverity;
  maxHeightClassName?: string;
}

type FilterKey = 'all' | GedcomDiagnosticSeverity;

export const GedcomDiagnosticConsole: React.FC<GedcomDiagnosticConsoleProps> = ({
  diagnostics,
  unknownTagSummary,
  diagnosticsTruncated = false,
  totalDiagnosticCount,
  exportPayload,
  defaultSeverity = 'all',
  maxHeightClassName = 'max-h-[260px]',
}) => {
  const [severityFilter, setSeverityFilter] =
    useState<FilterKey>(defaultSeverity);
  const [keyword, setKeyword] = useState('');
  const [copied, setCopied] = useState(false);
  const [showUnknownTags, setShowUnknownTags] = useState(false);

  const counts = useMemo(() => {
    let error = 0;
    let warning = 0;
    let info = 0;
    for (const d of diagnostics) {
      if (d.severity === 'error') error += 1;
      else if (d.severity === 'warning') warning += 1;
      else info += 1;
    }
    return { all: diagnostics.length, error, warning, info };
  }, [diagnostics]);

  const filtered = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return diagnostics.filter((d) => {
      if (severityFilter !== 'all' && d.severity !== severityFilter) {
        return false;
      }
      if (!q) return true;
      return (
        d.message.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.xref?.toLowerCase().includes(q) ?? false) ||
        (d.personName?.toLowerCase().includes(q) ?? false) ||
        (d.rawLine?.toLowerCase().includes(q) ?? false) ||
        (d.lineNumber ? `l${d.lineNumber}`.includes(q) : false)
      );
    });
  }, [diagnostics, severityFilter, keyword]);

  const buildReportPayload = (): GedcomReportExportPayload => ({
    ...exportPayload,
    generatedAt: new Date().toISOString(),
    diagnostics,
    unknownTagSummary,
  });

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(
        formatGedcomReportText(buildReportPayload()),
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // 忽略剪贴板权限异常
    }
  };

  const handleDownloadTxt = () => {
    const base = exportPayload.fileName.replace(/\.ged(com)?$/i, '') || 'gedcom';
    triggerTextDownload(
      formatGedcomReportText(buildReportPayload()),
      `${base}-import-log.txt`,
      'text/plain;charset=utf-8',
    );
  };

  const handleDownloadJson = () => {
    const base = exportPayload.fileName.replace(/\.ged(com)?$/i, '') || 'gedcom';
    triggerTextDownload(
      formatGedcomReportJson(buildReportPayload()),
      `${base}-import-log.json`,
      'application/json;charset=utf-8',
    );
  };

  const filterTabs: ReadonlyArray<{
    key: FilterKey;
    label: string;
    count: number;
  }> = [
    { key: 'all', label: '全部', count: counts.all },
    { key: 'error', label: '错误', count: counts.error },
    { key: 'warning', label: '警告', count: counts.warning },
    { key: 'info', label: '信息', count: counts.info },
  ];

  return (
    <div className="rounded-lg border border-border bg-background overflow-hidden">
      {/* 顶部工具栏 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-[var(--surface-subtle)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="诊断日志级别筛选">
          {filterTabs.map((tab) => {
            const active = severityFilter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSeverityFilter(tab.key)}
                className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                }`}
              >
                <span>{tab.label}</span>
                <span className="tabular-nums opacity-85">({tab.count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="搜索行号 / 姓名 / @I1@"
              aria-label="搜索诊断日志"
              className="h-7 w-44 pl-7 pr-2 text-[12px]"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[12px]"
            onClick={() => void handleCopy()}
          >
            {copied ? <Check size={13} className="mr-1" /> : <Copy size={13} className="mr-1" />}
            {copied ? '已复制' : '复制'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[12px]"
            onClick={handleDownloadTxt}
          >
            <Download size={13} className="mr-1" />
            .txt
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 px-2 text-[12px]"
            onClick={handleDownloadJson}
          >
            <Download size={13} className="mr-1" />
            .json
          </Button>
        </div>
      </div>

      {diagnosticsTruncated && (
        <div className="border-b border-border bg-muted/40 px-3 py-1.5 text-[12px] text-muted-foreground">
          诊断条数较多（共 {totalDiagnosticCount ?? diagnostics.length} 条），当前优先展示前{' '}
          {diagnostics.length} 条（错误与警告优先）。可点击右上角导出报告留存。
        </div>
      )}

      {/* 日志明细列表 */}
      <div className={`${maxHeightClassName} overflow-y-auto divide-y divide-border/70`}>
        {filtered.length === 0 ? (
          <div className="px-4 py-6 text-center text-[12px] text-muted-foreground">
            {diagnostics.length === 0
              ? '未发现异常，文件结构完整。'
              : '当前筛选条件下无匹配日志。'}
          </div>
        ) : (
          filtered.map((item, index) => (
            <div
              key={`${item.code}-${item.lineNumber ?? 'na'}-${index}`}
              className="flex items-start gap-2.5 px-3 py-2 text-[12px] leading-relaxed hover:bg-[var(--surface-hover)]"
            >
              <span className="mt-0.5 shrink-0">
                {item.severity === 'error' ? (
                  <AlertCircle size={14} className="text-destructive" />
                ) : item.severity === 'warning' ? (
                  <AlertTriangle size={14} className="text-amber-600 dark:text-amber-400" />
                ) : (
                  <Info size={14} className="text-muted-foreground" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  {typeof item.lineNumber === 'number' && (
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium text-foreground">
                      L{item.lineNumber}
                    </span>
                  )}
                  <span className="rounded bg-muted/70 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                    {item.code}
                  </span>
                  {item.xref && (
                    <span className="font-mono text-[11px] text-primary">
                      {item.xref}
                    </span>
                  )}
                  {item.personName && (
                    <span className="font-medium text-foreground">
                      {item.personName}
                    </span>
                  )}
                </div>
                <p
                  className={
                    item.severity === 'error'
                      ? 'font-medium text-destructive'
                      : 'text-foreground'
                  }
                >
                  {item.message}
                </p>
                {item.rawLine && (
                  <pre className="overflow-x-auto rounded bg-muted/60 px-2 py-1 font-mono text-[11px] text-muted-foreground">
                    {item.rawLine}
                  </pre>
                )}
                {item.suggestion && (
                  <p className="text-[11px] text-muted-foreground">
                    建议：{item.suggestion}
                  </p>
                )}
              </div>
            </div>
          ))
        )}
      </div>

      {/* 未映射扩展/私有标签聚合折叠区 */}
      {unknownTagSummary.length > 0 && (
        <div className="border-t border-border bg-[var(--surface-subtle)] px-3 py-2">
          <button
            type="button"
            onClick={() => setShowUnknownTags((v) => !v)}
            className="flex w-full items-center justify-between text-left text-[12px] font-medium text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <span className="inline-flex items-center gap-1">
              {showUnknownTags ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              未映射扩展 / 私有标签汇总（{unknownTagSummary.length} 种，已自动忽略）
            </span>
          </button>
          {showUnknownTags && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {unknownTagSummary.map((item) => (
                <span
                  key={item.tag}
                  className="inline-flex items-center gap-1 rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
                >
                  <span className="text-foreground">{item.tag}</span>
                  <span>×{item.count}</span>
                  {item.sampleLineNumber ? (
                    <span className="opacity-70">L{item.sampleLineNumber}</span>
                  ) : null}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

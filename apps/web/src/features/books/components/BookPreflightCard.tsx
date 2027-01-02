import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import { downloadBlob } from '../../../lib/browserFileActions';
import {
  formatBookPreflightReportMarkdown,
  type BookPreflightAction,
  type BookPreflightIssue,
  type BookPreflightReport,
} from '../domain/bookPreflightAudit';

export interface BookPreflightCardProps {
  bookName?: string;
  report: BookPreflightReport;
  expanded: boolean;
  onExpandedChange: (next: boolean) => void;
  onAction: (action: BookPreflightAction) => void;
}

type FilterKey = 'all' | 'error' | 'warning';

export const BookPreflightCard: React.FC<BookPreflightCardProps> = ({
  bookName = '谱书',
  report,
  expanded,
  onExpandedChange,
  onAction,
}) => {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [expandedIssueIds, setExpandedIssueIds] = useState<
    Record<string, boolean>
  >({});

  const filteredIssues = useMemo(() => {
    if (filter === 'all') return report.issues;
    return report.issues.filter((item) => item.severity === filter);
  }, [filter, report.issues]);

  const toggleSubList = (issueId: string) => {
    setExpandedIssueIds((prev) => ({ ...prev, [issueId]: !prev[issueId] }));
  };

  const renderIssueRow = (issue: BookPreflightIssue) => {
    const isError = issue.severity === 'error';
    const hasSubItems = Boolean(issue.items && issue.items.length > 0);
    const subExpanded = Boolean(expandedIssueIds[issue.id]);

    return (
      <div
        key={issue.id}
        data-testid={`preflight-issue-${issue.code}`}
        className="rounded-lg border border-border/70 bg-background/70 px-3 py-2.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2">
            {isError ? (
              <AlertCircle
                size={15}
                className="mt-0.5 shrink-0 text-destructive"
                aria-hidden="true"
              />
            ) : (
              <AlertTriangle
                size={15}
                className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400"
                aria-hidden="true"
              />
            )}
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-foreground">
                {issue.title}
              </div>
              <p className="mt-0.5 text-[12px] text-muted-foreground">
                {issue.detail}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            {hasSubItems ? (
              <button
                type="button"
                data-testid={`preflight-toggle-${issue.code}`}
                onClick={() => toggleSubList(issue.id)}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 text-[12px] font-medium text-foreground transition-colors hover:bg-accent"
              >
                <span>{subExpanded ? '收起名单' : '查看名单'}</span>
                {subExpanded ? (
                  <ChevronDown size={13} aria-hidden="true" />
                ) : (
                  <ChevronRight size={13} aria-hidden="true" />
                )}
              </button>
            ) : issue.action ? (
              <button
                type="button"
                data-testid={`preflight-action-${issue.code}`}
                onClick={() => onAction(issue.action!)}
                className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-primary/35 bg-primary/5 px-2.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/10"
              >
                <span>{issue.action.label}</span>
                <ArrowRight size={12} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {hasSubItems && subExpanded && issue.items && (
          <div className="mt-2.5 border-t border-border/60 pt-2">
            <div className="flex flex-wrap gap-1.5">
              {issue.items.map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => onAction(sub.action)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[12px] text-foreground transition-colors hover:border-primary/50 hover:text-primary"
                >
                  <span>{sub.label}</span>
                  <ArrowRight
                    size={11}
                    className="text-muted-foreground"
                    aria-hidden="true"
                  />
                </button>
              ))}
              {typeof issue.totalAffectedCount === 'number' &&
                issue.totalAffectedCount > issue.items.length && (
                  <span className="inline-flex items-center px-2 py-1 text-[12px] text-muted-foreground">
                    等共 {issue.totalAffectedCount} 人
                  </span>
                )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <section
      data-testid="book-preflight-card"
      aria-label="谱书印前体检中心"
      className="rounded-xl border border-border bg-card shadow-2xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 lg:px-5">
        <div className="flex min-w-0 items-center gap-2.5">
          {report.passed ? (
            <CheckCircle2
              size={18}
              className="shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : report.errorCount > 0 ? (
            <AlertCircle
              size={18}
              className="shrink-0 text-destructive"
              aria-hidden="true"
            />
          ) : (
            <ShieldCheck
              size={18}
              className="shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
          )}

          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <h2 className="text-[14px] font-semibold text-foreground">
              印前体检
            </h2>

            {report.passed ? (
              <span
                data-testid="preflight-status-passed"
                className="text-[12px] text-emerald-700 dark:text-emerald-400"
              >
                全部通过 · 已核验 {report.scannedPersonCount} 位入谱人物，可放心生成印刷版
              </span>
            ) : (
              <>
                {report.errorCount > 0 && (
                  <span
                    data-testid="preflight-error-badge"
                    className="inline-flex items-center rounded-full bg-destructive/12 px-2 py-0.5 text-[11px] font-semibold text-destructive tabular-nums"
                  >
                    {report.errorCount} 项严重问题
                  </span>
                )}
                {report.warningCount > 0 && (
                  <span
                    data-testid="preflight-warning-badge"
                    className="inline-flex items-center rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400 tabular-nums"
                  >
                    {report.warningCount} 项建议完善
                  </span>
                )}
                {report.scannedPersonCount > 0 && (
                  <span className="text-[12px] text-muted-foreground tabular-nums">
                    已扫描 {report.scannedPersonCount} 位入谱人物
                  </span>
                )}
              </>
            )}
          </div>
        </div>

        {!report.passed && (
          <button
            type="button"
            data-testid="preflight-expand-toggle"
            onClick={() => onExpandedChange(!expanded)}
            className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent"
          >
            <span>{expanded ? '收起详情' : '查看详情'}</span>
            {expanded ? (
              <ChevronDown size={13} aria-hidden="true" />
            ) : (
              <ChevronRight size={13} aria-hidden="true" />
            )}
          </button>
        )}
      </div>

      {!report.passed && expanded && (
        <div
          data-testid="preflight-detail-body"
          className="border-t border-border/70 px-4 py-3.5 lg:px-5"
        >
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { key: 'all', label: `全部 (${report.totalCount})` },
                  { key: 'error', label: `严重问题 (${report.errorCount})` },
                  { key: 'warning', label: `建议完善 (${report.warningCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  data-testid={`preflight-filter-${tab.key}`}
                  onClick={() => setFilter(tab.key)}
                  className={
                    filter === tab.key
                      ? 'h-7 cursor-pointer rounded-md bg-primary/10 px-2.5 text-[12px] font-medium text-primary'
                      : 'h-7 cursor-pointer rounded-md px-2.5 text-[12px] font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground'
                  }
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              data-testid="preflight-export-btn"
              onClick={() => {
                const md = formatBookPreflightReportMarkdown(bookName, report);
                const safeName =
                  bookName.replace(/[/\\:*?"<>|]/g, '_').trim() || '谱书';
                const dateTag = new Date().toISOString().slice(0, 10);
                const fileName = `${safeName}-印前体检清单-${dateTag}.md`;
                downloadBlob(
                  new Blob([md], { type: 'text/markdown;charset=utf-8' }),
                  fileName,
                );
                toast.success(`已导出体检清单：${fileName}`);
              }}
              className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium text-foreground transition-colors hover:bg-accent"
            >
              <Download size={12} aria-hidden="true" />
              <span>导出清单</span>
            </button>
          </div>

          {filteredIssues.length === 0 ? (
            <p className="py-3 text-center text-[12px] text-muted-foreground">
              当前筛选下没有问题项。
            </p>
          ) : (
            <div className="space-y-2">{filteredIssues.map(renderIssueRow)}</div>
          )}
        </div>
      )}
    </section>
  );
};

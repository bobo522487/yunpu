import {
  AlertCircle,
  ArchiveRestore,
  CheckCircle2,
  FileArchive,
  Loader2,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Input } from '../../../components/ui/input';
import {
  type HeritageArchiveVerificationReport,
  MAX_HERITAGE_ARCHIVE_BYTES,
  verifyHeritageArchiveFile,
} from '../../project/domain/heritageArchiveVerifier';
import {
  type HeritageArchiveRestoreResult,
  importProjectHeritageArchive,
} from '../api';

export interface RestoreHeritageArchivePanelProps {
  onRestored: (result: HeritageArchiveRestoreResult) => void;
  onCancel?: () => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function RestoreHeritageArchivePanel({
  onRestored,
  onCancel,
}: RestoreHeritageArchivePanelProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [report, setReport] =
    useState<HeritageArchiveVerificationReport | null>(null);
  const [sizeError, setSizeError] = useState<string | null>(null);
  const [projectName, setProjectName] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const handleSelectFile = async (selected: File | null) => {
    setSubmitError(null);
    setSizeError(null);
    setReport(null);
    setFile(selected);
    if (!selected) return;

    if (selected.size > MAX_HERITAGE_ARCHIVE_BYTES) {
      setSizeError(
        `归档包体积为 ${formatFileSize(selected.size)}，超出 300 MB 上限`,
      );
      return;
    }

    setVerifying(true);
    try {
      const nextReport = await verifyHeritageArchiveFile(selected);
      setReport(nextReport);
      if (nextReport.manifest?.projectName) {
        setProjectName(nextReport.manifest.projectName);
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '归档包本地核验失败，请检查文件',
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleRestore = async () => {
    if (!file || !report?.ok || restoring) return;
    setRestoring(true);
    setSubmitError(null);
    try {
      const result = await importProjectHeritageArchive(file, {
        name: projectName.trim() || undefined,
      });
      onRestored(result);
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : '传世归档恢复失败，请稍后重试',
      );
    } finally {
      setRestoring(false);
    }
  };

  const canRestore = Boolean(file && report?.ok && !sizeError && !verifying);

  return (
    <div
      data-testid="restore-heritage-archive-panel"
      className="flex h-full min-h-0 flex-col justify-between p-6"
    >
      <div className="space-y-5 overflow-y-auto pr-1">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground">
            从传世归档包一键恢复为新家族
          </h2>
          <p className="text-xs leading-relaxed text-muted-foreground">
            支持天天族谱导出的 .zip 传世归档包（上限 300
            MB）。选择文件后先在浏览器本地完成 SHA-256
            完整性核验，再还原为独立新家族，不影响现有家族数据。
          </p>
        </div>

        <input
          ref={inputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          aria-label="选择传世归档包 .zip 文件"
          onChange={(e) => {
            const chosen = e.target.files?.[0] ?? null;
            e.target.value = '';
            void handleSelectFile(chosen);
          }}
        />

        <button
          type="button"
          data-testid="restore-archive-file-picker"
          disabled={verifying || restoring}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-muted/25 px-5 py-7 text-center transition-colors hover:border-primary/50 hover:bg-muted/40 cursor-pointer disabled:cursor-not-allowed disabled:opacity-60"
        >
          {verifying ? (
            <Loader2 className="h-7 w-7 animate-spin text-primary" />
          ) : file ? (
            <FileArchive className="h-7 w-7 text-primary" />
          ) : (
            <Upload className="h-7 w-7 text-muted-foreground" />
          )}
          <div className="text-sm font-medium text-foreground">
            {verifying
              ? '正在本地核验 ZIP 结构与 SHA-256 校验和…'
              : file
                ? `${file.name}（${formatFileSize(file.size)}）`
                : '点击选择传世归档包（.zip）'}
          </div>
          <div className="text-xs text-muted-foreground">
            {file
              ? '点击可重新选择其他归档包'
              : '包含全族 GEDCOM 7.0 世系、谱文、人物肖像与家族相册'}
          </div>
        </button>

        {sizeError && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{sizeError}</span>
          </div>
        )}

        {report && (
          <div
            data-testid="restore-archive-verify-card"
            className={
              report.ok
                ? 'rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 text-xs space-y-3'
                : 'rounded-xl border border-destructive/35 bg-destructive/5 p-4 text-xs space-y-2'
            }
          >
            <div className="flex items-start gap-2">
              {report.ok ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              )}
              <div className="space-y-1">
                <div className="font-semibold text-foreground">
                  {report.ok
                    ? report.hasSha256Manifest
                      ? `本地核验通过 · 已校验 ${report.verifiedFileCount} 个文件 SHA-256`
                      : `ZIP 结构核验通过 · 共 ${report.entryCount} 个条目`
                    : '归档包核验未通过，无法还原'}
                </div>
                {report.manifest && (
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                    <span>原家族：《{report.manifest.projectName}》</span>
                    {report.manifest.exportedAt && (
                      <span>
                        导出日期：{report.manifest.exportedAt.slice(0, 10)}
                      </span>
                    )}
                    <span>{report.manifest.lineageCount} 个支系</span>
                    <span>{report.manifest.personCount} 位族人</span>
                    <span>{report.manifest.articleCount} 篇谱文</span>
                    <span>{report.manifest.includedMediaCount} 张影像</span>
                  </div>
                )}
              </div>
            </div>

            {report.issues.length > 0 && (
              <ul className="space-y-1 border-t border-border/60 pt-2">
                {report.issues.slice(0, 6).map((issue, idx) => (
                  <li
                    key={`${issue.code}-${issue.path ?? idx}`}
                    className={
                      issue.severity === 'error'
                        ? 'text-destructive'
                        : 'text-amber-700 dark:text-amber-300'
                    }
                  >
                    [{issue.severity === 'error' ? '错误' : '提示'}]{' '}
                    {issue.message}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {report?.ok && (
          <div className="space-y-1.5">
            <label
              htmlFor="restore-archive-project-name"
              className="block text-xs font-medium text-foreground"
            >
              还原后的家族名称
            </label>
            <Input
              id="restore-archive-project-name"
              data-testid="restore-archive-project-name-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              maxLength={100}
              placeholder={report.manifest?.projectName ?? '输入新家族名称'}
              disabled={restoring}
            />
            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              将创建为独立新家族并保留原支系结构、谱文富文本、肖像与相册原图。
            </p>
          </div>
        )}

        {submitError && (
          <div
            data-testid="restore-archive-error"
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{submitError}</span>
          </div>
        )}
      </div>

      <div className="mt-4 flex items-center justify-end gap-2 border-t border-border pt-4">
        {onCancel && (
          <Button
            type="button"
            variant="outline"
            disabled={restoring}
            onClick={onCancel}
          >
            取消
          </Button>
        )}
        <Button
          type="button"
          data-testid="restore-archive-submit-btn"
          disabled={!canRestore || restoring}
          onClick={() => void handleRestore()}
          className="gap-1.5"
        >
          {restoring ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <ArchiveRestore className="h-4 w-4" />
          )}
          <span>{restoring ? '正在还原家族…' : '确认还原为新家族'}</span>
        </Button>
      </div>
    </div>
  );
}

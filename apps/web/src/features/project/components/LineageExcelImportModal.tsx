import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
} from 'lucide-react';
import type {
  CommitExcelLineageInput,
  ExcelImportMode,
  ImportGedcomPayload,
  LineageDto,
  PreviewExcelLineagePayload,
} from '@yunpu/shared';
import { ModalBody, ModalFooter, ModalHeader, ModalShell } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  commitExcelLineageRequest,
  downloadExcelImportTemplateRequest,
  previewExcelLineageRequest,
} from '../../lineage/api';
import { downloadBlob } from '../../../lib/browserFileActions';

interface LineageExcelImportModalProps {
  open: boolean;
  projectId: string;
  availableLineages: LineageDto[];
  defaultTargetLineageId?: string;
  onImportSuccess: (result: ImportGedcomPayload, mode: ExcelImportMode) => void;
  onFinishAndView: (result: ImportGedcomPayload) => void;
  onClose: () => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取本地文件失败，请重试'));
    reader.readAsDataURL(file);
  });
}

export function LineageExcelImportModal({
  open,
  projectId,
  availableLineages,
  defaultTargetLineageId,
  onImportSuccess,
  onFinishAndView,
  onClose,
}: LineageExcelImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [mode, setMode] = useState<ExcelImportMode>('create');
  const [lineageName, setLineageName] = useState('');
  const [targetLineageId, setTargetLineageId] = useState(
    defaultTargetLineageId ?? availableLineages[0]?.id ?? '',
  );
  const [fileName, setFileName] = useState('');
  const [contentBase64, setContentBase64] = useState('');
  const [downloadingTpl, setDownloadingTpl] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewExcelLineagePayload | null>(
    null,
  );
  const [commitResult, setCommitResult] = useState<ImportGedcomPayload | null>(
    null,
  );

  const errorDiagnostics = useMemo(
    () => (preview?.diagnostics ?? []).filter((d) => d.severity === 'error'),
    [preview],
  );
  const warningDiagnostics = useMemo(
    () => (preview?.diagnostics ?? []).filter((d) => d.severity === 'warning'),
    [preview],
  );

  const handleDownloadTemplate = async () => {
    setDownloadingTpl(true);
    setErrorMsg(null);
    try {
      const { blob, fileName: tplName } =
        await downloadExcelImportTemplateRequest(projectId);
      downloadBlob(blob, tplName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '模板下载失败');
    } finally {
      setDownloadingTpl(false);
    }
  };

  const runPreview = async (
    nextFileName: string,
    nextBase64: string,
    nextMode: ExcelImportMode,
    nextTargetId: string,
    nextLineageName: string,
  ) => {
    setPreviewing(true);
    setErrorMsg(null);
    setPreview(null);
    try {
      const res = await previewExcelLineageRequest(projectId, {
        fileName: nextFileName,
        contentBase64: nextBase64,
        lineageName: nextLineageName.trim() || undefined,
        mode: nextMode,
        targetLineageId:
          nextMode === 'merge' && nextTargetId ? nextTargetId : undefined,
      });
      setPreview(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '表格解析失败');
    } finally {
      setPreviewing(false);
    }
  };

  const handleSelectFile = async (file: File | null) => {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.xlsx') && !lower.endsWith('.csv')) {
      setErrorMsg('请选择 .xlsx 或 .csv 格式的表格文件');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('表格文件大小不能超过 5MB');
      return;
    }
    setErrorMsg(null);
    setCommitResult(null);
    try {
      const b64 = await readFileAsBase64(file);
      const baseName = file.name.replace(/\.(xlsx|csv)$/i, '');
      const nextName = lineageName.trim() || baseName;
      setFileName(file.name);
      setContentBase64(b64);
      if (!lineageName.trim()) {
        setLineageName(baseName);
      }
      await runPreview(file.name, b64, mode, targetLineageId, nextName);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '读取文件失败');
    }
  };

  const handleCommit = async () => {
    if (!fileName || !contentBase64 || !preview || preview.hasBlockingErrors) {
      return;
    }
    setCommitting(true);
    setErrorMsg(null);
    try {
      const payload: CommitExcelLineageInput = {
        fileName,
        contentBase64,
        mode,
        ...(mode === 'create'
          ? { lineageName: lineageName.trim() || undefined }
          : { targetLineageId }),
      };
      const result = await commitExcelLineageRequest(projectId, payload);
      setCommitResult(result);
      onImportSuccess(result, mode);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '批量导入失败');
    } finally {
      setCommitting(false);
    }
  };

  const canCommit =
    Boolean(preview) &&
    !preview?.hasBlockingErrors &&
    !previewing &&
    !committing &&
    (mode === 'create' || Boolean(targetLineageId));

  return (
    <ModalShell open={open} onClose={onClose} size="2xl">
      <ModalHeader
        title="Excel / CSV 批量导入"
        subtitle="先下载标准模板在线下汇总人员与亲属关系，上传后自动逐行校验并生成世系图。"
        onClose={onClose}
      />
      <ModalBody className="space-y-4">
        {/* Step 1: 模板下载与目标模式 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600" />
            <div className="min-w-0">
              <div className="text-[13px] font-medium text-foreground">
                标准人员信息模板（含 3 行示例与填写说明页）
              </div>
              <div className="text-[12px] text-muted-foreground">
                仅「姓名」必填，亲属直接填姓名；含手机（仅管理员可见，支持自动绑定）、生地/葬地与学业履历选填列
              </div>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleDownloadTemplate()}
            disabled={downloadingTpl}
          >
            {downloadingTpl ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="mr-1.5 h-3.5 w-3.5" />
            )}
            下载标准模板 (.xlsx)
          </Button>
        </div>

        {/* 导入方式与名称 */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-[12px] font-medium text-muted-foreground">
              导入方式
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setMode('create');
                  if (fileName && contentBase64) {
                    void runPreview(
                      fileName,
                      contentBase64,
                      'create',
                      targetLineageId,
                      lineageName,
                    );
                  }
                }}
                className={`h-8 rounded-md border text-[12px] font-medium transition-colors cursor-pointer ${
                  mode === 'create'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-background text-foreground hover:bg-muted/50'
                }`}
              >
                新建世系
              </button>
              <button
                type="button"
                disabled={availableLineages.length === 0}
                onClick={() => {
                  setMode('merge');
                  const nextId = targetLineageId || availableLineages[0]?.id || '';
                  setTargetLineageId(nextId);
                  if (fileName && contentBase64) {
                    void runPreview(
                      fileName,
                      contentBase64,
                      'merge',
                      nextId,
                      lineageName,
                    );
                  }
                }}
                className={`h-8 rounded-md border text-[12px] font-medium transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                  mode === 'merge'
                    ? 'border-primary bg-primary/10 text-primary'
                    : 'border-border bg-background text-foreground hover:bg-muted/50'
                }`}
              >
                追加合并到已有世系
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {mode === 'create' ? (
              <>
                <label className="text-[12px] font-medium text-muted-foreground">
                  新建世系名称
                </label>
                <Input
                  value={lineageName}
                  onChange={(e) => setLineageName(e.target.value)}
                  placeholder="例如：桐梓陈氏大房"
                  className="h-8 text-[13px]"
                />
              </>
            ) : (
              <>
                <label className="text-[12px] font-medium text-muted-foreground">
                  目标世系
                </label>
                <select
                  value={targetLineageId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setTargetLineageId(nextId);
                    if (fileName && contentBase64) {
                      void runPreview(
                        fileName,
                        contentBase64,
                        'merge',
                        nextId,
                        lineageName,
                      );
                    }
                  }}
                  className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-[13px] text-foreground"
                >
                  {availableLineages.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </>
            )}
          </div>
        </div>

        {/* Step 2: 上传文件 */}
        <div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              void handleSelectFile(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={previewing || committing}
            className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-border bg-background px-4 py-6 text-center transition-colors hover:border-primary/60 hover:bg-muted/20 cursor-pointer disabled:opacity-50"
          >
            {previewing ? (
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            ) : (
              <Upload className="h-6 w-6 text-muted-foreground" />
            )}
            <div className="text-[13px] font-medium text-foreground">
              {fileName
                ? `已选择：${fileName}（点击重新选择）`
                : '点击选择 Excel（.xlsx）或 CSV 文件'}
            </div>
            <div className="text-[12px] text-muted-foreground">
              单文件上限 5MB，上传后自动执行行级校验与世系预览
            </div>
          </button>
        </div>

        {errorMsg && (
          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive">
            {errorMsg}
          </div>
        )}

        {/* 预检结果与行级诊断 */}
        {preview && !commitResult && (
          <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-md bg-muted/40 py-2">
                <div className="text-[11px] text-muted-foreground">读取行数</div>
                <div className="text-[16px] font-semibold text-foreground">
                  {preview.rowCount}
                </div>
              </div>
              <div className="rounded-md bg-muted/40 py-2">
                <div className="text-[11px] text-muted-foreground">识别人物</div>
                <div className="text-[16px] font-semibold text-foreground">
                  {preview.personCount}
                </div>
              </div>
              <div className="rounded-md bg-muted/40 py-2">
                <div className="text-[11px] text-muted-foreground">亲属关系</div>
                <div className="text-[16px] font-semibold text-foreground">
                  {preview.relationCount}
                </div>
              </div>
            </div>

            {errorDiagnostics.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[12px] font-medium text-destructive">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  发现 {errorDiagnostics.length} 处阻断错误（请修正表格后重新上传）
                </div>
                <div className="max-h-40 overflow-y-auto rounded border border-destructive/25 bg-destructive/5 divide-y divide-destructive/15 text-[12px]">
                  {errorDiagnostics.map((d, idx) => (
                    <div
                      key={`${d.rowNumber}-${d.code}-${idx}`}
                      className="flex items-start gap-2 px-2.5 py-1.5"
                    >
                      <span className="shrink-0 font-mono text-destructive">
                        第 {d.rowNumber} 行 · {d.column}
                      </span>
                      <span className="text-foreground">{d.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {warningDiagnostics.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[12px] font-medium text-amber-700">
                  {warningDiagnostics.length} 条提醒（不阻断导入，可继续）
                </div>
                <div className="max-h-28 overflow-y-auto rounded border border-amber-300/60 bg-amber-50/70 divide-y divide-amber-200/60 text-[12px]">
                  {warningDiagnostics.map((d, idx) => (
                    <div
                      key={`${d.rowNumber}-${d.code}-${idx}`}
                      className="flex items-start gap-2 px-2.5 py-1.5"
                    >
                      <span className="shrink-0 font-mono text-amber-800">
                        第 {d.rowNumber} 行 · {d.column}
                      </span>
                      <span className="text-amber-950">{d.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {!preview.hasBlockingErrors &&
              preview.gedcomPreview &&
              preview.gedcomPreview.samplePersons.length > 0 && (
                <div className="space-y-1.5">
                  <div className="text-[12px] font-medium text-muted-foreground">
                    人物抽样预览（前 {preview.gedcomPreview.samplePersons.length}{' '}
                    人）
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {preview.gedcomPreview.samplePersons.map((p) => (
                      <span
                        key={p.xref}
                        className="inline-flex items-center rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[12px] text-foreground"
                      >
                        {p.displayName}
                        {p.birthYear ? ` (${p.birthYear})` : ''}
                      </span>
                    ))}
                  </div>
                </div>
              )}
          </div>
        )}

        {/* 完成态 */}
        {commitResult && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-4 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
              <div className="text-[13px] text-emerald-950">
                导入成功！已写入世系「{commitResult.lineage.name}」（
                {commitResult.stats.personCount} 人、
                {commitResult.stats.relationCount} 条关系）
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => onFinishAndView(commitResult)}
            >
              立即查看世系图
            </Button>
          </div>
        )}

      </ModalBody>
      <ModalFooter>
        <Button type="button" variant="outline" size="sm" onClick={onClose}>
          {commitResult ? '关闭' : '取消'}
        </Button>
        {!commitResult && (
          <Button
            type="button"
            size="sm"
            disabled={!canCommit}
            onClick={() => void handleCommit()}
          >
            {committing && (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            )}
            {mode === 'merge' ? '确认追加合并' : '确认导入并新建世系'}
          </Button>
        )}
      </ModalFooter>
    </ModalShell>
  );
}

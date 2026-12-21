import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileText,
  GitMerge,
  Loader2,
  PlusCircle,
  RefreshCw,
  Replace,
  Upload,
  XCircle,
} from 'lucide-react';
import type {
  GedcomDiagnostic,
  GedcomMergeDecision,
  GedcomPreviewMode,
  ImportGedcomPayload,
  LineageDto,
  PreviewGedcomPayload,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  previewLineageGedcomRequest,
  streamImportLineageGedcomRequest,
  streamMergeLineageGedcomRequest,
  streamReplaceLineageGedcomRequest,
  type GedcomImportStreamStageEvent,
} from '@/features/lineage/api';
import {
  decodeGedcomBytes,
  GEDCOM_ENCODING_OPTIONS,
  type DecodedGedcomFile,
  type GedcomEncodingChoice,
} from '@/features/lineage/gedcomEncoding';
import type { GedcomStageLogEntry } from '@/features/lineage/gedcomDiagnosticsExport';
import {
  deriveDisplayStageLogs,
  type GedcomImportOutcome,
} from '@/features/lineage/gedcomStageLogs';
import {
  summarizeMergePlan,
  type MergeDecisionMap,
} from '@/features/lineage/gedcomMergePlan';
import { GedcomDiagnosticConsole } from './GedcomDiagnosticConsole';
import { GedcomMergePlanReview } from './GedcomMergePlanReview';

const MAX_GEDCOM_BYTES = 10 * 1024 * 1024;

type ImportStep = 'select' | 'preflight' | 'plan' | 'execute';
export type GedcomTargetMode = GedcomPreviewMode;

export interface LineageGedcomImportModalProps {
  open: boolean;
  projectId: string;
  availableLineages: ReadonlyArray<Pick<LineageDto, 'id' | 'name'>>;
  defaultTargetLineageId?: string;
  initialMode?: GedcomTargetMode;
  onBackupLineage?: (lineageId: string) => Promise<void> | void;
  onImportSuccess: (
    result: ImportGedcomPayload,
    mode: GedcomTargetMode,
  ) => void;
  onFinishAndView: (result: ImportGedcomPayload) => void;
  onClose: () => void;
}

function stripGedExtension(fileName: string): string {
  return fileName.replace(/\.ged(com)?$/i, '').trim();
}

function formatNowTime(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`;
}

function formatSexLabel(sex: string): string {
  if (sex === 'male') return '男';
  if (sex === 'female') return '女';
  if (sex === 'other') return '其他';
  return '未知';
}

function formatLifeSpan(
  birthYear?: number | null,
  deathYear?: number | null,
  isLiving?: boolean,
): string {
  if (birthYear && deathYear) return `${birthYear} – ${deathYear}`;
  if (birthYear && !isLiving) return `${birthYear} – 卒年不详`;
  if (birthYear) return `${birthYear} – 今`;
  if (deathYear) return `生年不详 – ${deathYear}`;
  return isLiving ? '在世' : '已故';
}

export const LineageGedcomImportModal: React.FC<
  LineageGedcomImportModalProps
> = ({
  open,
  projectId,
  availableLineages,
  defaultTargetLineageId,
  initialMode = 'create',
  onBackupLineage,
  onImportSuccess,
  onFinishAndView,
  onClose,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageLogEndRef = useRef<HTMLDivElement>(null);
  const preflightReqIdRef = useRef(0);

  const hasExistingLineages = availableLineages.length > 0;
  const resolvedDefaultTargetId =
    (defaultTargetLineageId &&
    availableLineages.some((l) => l.id === defaultTargetLineageId)
      ? defaultTargetLineageId
      : availableLineages[0]?.id) ?? '';

  const [step, setStep] = useState<ImportStep>('select');
  const [dragging, setDragging] = useState(false);
  const [targetMode, setTargetMode] = useState<GedcomTargetMode>(
    hasExistingLineages ? initialMode : 'create',
  );
  const [selectedTargetLineageId, setSelectedTargetLineageId] = useState<string>(
    resolvedDefaultTargetId,
  );
  const [lineageName, setLineageName] = useState('');
  const [selectedFileName, setSelectedFileName] = useState<string | null>(null);
  const [rawBuffer, setRawBuffer] = useState<ArrayBuffer | null>(null);
  const [encodingChoice, setEncodingChoice] =
    useState<GedcomEncodingChoice>('auto');
  const [decoded, setDecoded] = useState<DecodedGedcomFile | null>(null);

  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflightError, setPreflightError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewGedcomPayload | null>(null);

  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backedUp, setBackedUp] = useState(false);
  const [mergeDecisions, setMergeDecisions] = useState<MergeDecisionMap>({});

  const [importing, setImporting] = useState(false);
  const [stageLogs, setStageLogs] = useState<GedcomStageLogEntry[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<ImportGedcomPayload | null>(
    null,
  );

  const selectedTargetLineage = useMemo(
    () =>
      availableLineages.find((l) => l.id === selectedTargetLineageId) ?? null,
    [availableLineages, selectedTargetLineageId],
  );

  const isCreate = targetMode === 'create';
  const isMerge = targetMode === 'merge';
  const isReplace = targetMode === 'replace';

  const stageOutcome: GedcomImportOutcome = importing
    ? 'running'
    : importError
      ? 'failed'
      : importResult
        ? 'completed'
        : 'running';

  const displayStageLogs = useMemo(
    () => deriveDisplayStageLogs(stageLogs, stageOutcome),
    [stageLogs, stageOutcome],
  );

  useEffect(() => {
    if (displayStageLogs.length > 0) {
      stageLogEndRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'end',
      });
    }
  }, [displayStageLogs.length]);

  const runPreflight = useCallback(
    async (
      buffer: ArrayBuffer,
      choice: GedcomEncodingChoice,
      nextMode: GedcomTargetMode,
      nextTargetId: string,
    ) => {
      const reqId = ++preflightReqIdRef.current;
      setPreflightLoading(true);
      setPreflightError(null);
      try {
        const dec = decodeGedcomBytes(buffer, choice);
        if (reqId !== preflightReqIdRef.current) return;
        setDecoded(dec);
        if (!dec.text.trim()) {
          setPreflightError('所选文件内容为空');
          setPreview(null);
          return;
        }
        const effectiveTargetId =
          nextMode !== 'create' && nextTargetId ? nextTargetId : undefined;
        const res = await previewLineageGedcomRequest(projectId, {
          gedcomText: dec.text,
          encoding: dec.encoding.toUpperCase(),
          mode: nextMode,
          targetLineageId: effectiveTargetId,
        });
        if (reqId !== preflightReqIdRef.current) return;
        setPreview(res);
        setStep('preflight');
      } catch (err) {
        if (reqId !== preflightReqIdRef.current) return;
        const msg = err instanceof Error ? err.message : '预检解析失败';
        setPreflightError(msg);
      } finally {
        if (reqId === preflightReqIdRef.current) {
          setPreflightLoading(false);
        }
      }
    },
    [projectId],
  );

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    setPreflightError(null);
    setImportError(null);
    setImportResult(null);
    setReplaceConfirmed(false);
    setBackedUp(false);
    setMergeDecisions({});
    setStageLogs([]);

    if (file.size === 0) {
      setPreflightError('所选文件内容为空');
      return;
    }
    if (file.size > MAX_GEDCOM_BYTES) {
      setPreflightError('GEDCOM 文件不能超过 10MB');
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      setRawBuffer(buffer);
      setSelectedFileName(file.name);
      setEncodingChoice('auto');
      if (!lineageName.trim()) {
        setLineageName(stripGedExtension(file.name).slice(0, 120));
      }
      await runPreflight(buffer, 'auto', targetMode, selectedTargetLineageId);
    } catch {
      setPreflightError('读取文件失败，请确认文件可读后重试');
    }
  };

  const handleEncodingChange = async (nextChoice: GedcomEncodingChoice) => {
    setEncodingChoice(nextChoice);
    setMergeDecisions({});
    if (!rawBuffer) return;
    await runPreflight(rawBuffer, nextChoice, targetMode, selectedTargetLineageId);
  };

  const handleTargetModeChange = async (nextMode: GedcomTargetMode) => {
    if (nextMode === targetMode) return;
    if (nextMode !== 'create' && !hasExistingLineages) return;
    const nextTargetId =
      nextMode !== 'create'
        ? selectedTargetLineageId || resolvedDefaultTargetId
        : selectedTargetLineageId;
    setTargetMode(nextMode);
    if (nextTargetId !== selectedTargetLineageId) {
      setSelectedTargetLineageId(nextTargetId);
    }
    setReplaceConfirmed(false);
    setBackedUp(false);
    setMergeDecisions({});
    if (!rawBuffer) return;
    await runPreflight(rawBuffer, encodingChoice, nextMode, nextTargetId);
  };

  const handleTargetLineageChange = async (nextLineageId: string) => {
    setSelectedTargetLineageId(nextLineageId);
    setReplaceConfirmed(false);
    setBackedUp(false);
    setMergeDecisions({});
    if (!rawBuffer || targetMode === 'create') return;
    await runPreflight(rawBuffer, encodingChoice, targetMode, nextLineageId);
  };

  const handleBackupClick = async () => {
    if (!onBackupLineage || !selectedTargetLineageId || backingUp) return;
    setBackingUp(true);
    try {
      await onBackupLineage(selectedTargetLineageId);
      setBackedUp(true);
    } finally {
      setBackingUp(false);
    }
  };

  const appendStageLog = (ev: GedcomImportStreamStageEvent) => {
    setStageLogs((prev) => [
      ...prev,
      {
        id: `${ev.phase}-${ev.status}-${prev.length}-${Date.now()}`,
        timestamp: formatNowTime(),
        phase: ev.phase,
        status: ev.status,
        message: ev.message,
        current: ev.current,
        total: ev.total,
        durationMs: ev.durationMs,
      },
    ]);
  };

  const currentMergePreview = preview?.mergePreview;
  const mergePlanSummary = useMemo(
    () =>
      currentMergePreview
        ? summarizeMergePlan(currentMergePreview, mergeDecisions)
        : null,
    [currentMergePreview, mergeDecisions],
  );

  const handleMergeDecisionChange = useCallback(
    (xref: string, decision: GedcomMergeDecision | null) => {
      setMergeDecisions((prev) => {
        if (!decision) {
          if (!(xref in prev)) return prev;
          const next = { ...prev };
          delete next[xref];
          return next;
        }
        return { ...prev, [xref]: decision };
      });
    },
    [],
  );

  const handleStartImport = async () => {
    if (!decoded?.text || !preview?.canImport) return;
    if (!isCreate && !selectedTargetLineageId) return;
    if (isReplace && !replaceConfirmed) return;
    if (
      isMerge &&
      (!preview.mergePreview ||
        !mergePlanSummary ||
        mergePlanSummary.duplicateTargetConflicts.length > 0)
    ) {
      return;
    }

    const committedMode = targetMode;
    setStep('execute');
    setImporting(true);
    setImportError(null);
    setImportResult(null);
    setStageLogs([
      {
        id: `client-start-${Date.now()}`,
        timestamp: formatNowTime(),
        phase: 'client',
        status: 'completed',
        message: `已提交 ${selectedFileName ?? 'GEDCOM 文件'}（编码：${decoded.encoding.toUpperCase()}），等待服务端写入流…`,
      },
    ]);

    try {
      const result =
        committedMode === 'create'
          ? await streamImportLineageGedcomRequest(
              projectId,
              {
                name: lineageName.trim() || undefined,
                gedcomText: decoded.text,
                encoding: decoded.encoding.toUpperCase(),
              },
              { onStage: appendStageLog },
            )
          : committedMode === 'merge'
            ? await streamMergeLineageGedcomRequest(
                projectId,
                selectedTargetLineageId,
                {
                  gedcomText: decoded.text,
                  encoding: decoded.encoding.toUpperCase(),
                  decisions: mergePlanSummary?.decisionList ?? [],
                },
                { onStage: appendStageLog },
              )
            : await streamReplaceLineageGedcomRequest(
                projectId,
                selectedTargetLineageId,
                {
                  gedcomText: decoded.text,
                  encoding: decoded.encoding.toUpperCase(),
                  mode: 'replace',
                },
                { onStage: appendStageLog },
              );
      setImportResult(result);
      onImportSuccess(result, committedMode);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '导入失败，事务已回滚';
      setImportError(msg);
    } finally {
      setImporting(false);
    }
  };

  const effectiveDiagnostics: GedcomDiagnostic[] = (() => {
    const base = importResult?.diagnostics ?? preview?.diagnostics ?? [];
    if (!importError) return base;
    return [
      {
        severity: 'error',
        code: 'WRITE_FAILED',
        message: `写入阶段失败（已原子回滚）：${importError}`,
        suggestion:
          '请检查上方执行阶段日志定位失败环节，或导出日志报告反馈排查。',
      },
      ...base,
    ];
  })();

  const steps: ReadonlyArray<{ key: ImportStep; num: number; label: string }> =
    isMerge
      ? [
          { key: 'select', num: 1, label: '选择与解码' },
          { key: 'preflight', num: 2, label: '预检与目标配置' },
          { key: 'plan', num: 3, label: '对比与合并方案' },
          { key: 'execute', num: 4, label: '写入与结果报告' },
        ]
      : [
          { key: 'select', num: 1, label: '选择与解码' },
          { key: 'preflight', num: 2, label: '预检与目标配置' },
          { key: 'execute', num: 3, label: '写入与结果报告' },
        ];
  const currentStepIdx = steps.findIndex((s) => s.key === step);

  const activeLineageLabel = isCreate
    ? lineageName.trim() || undefined
    : selectedTargetLineage?.name;

  const canConfirmImport =
    !preflightLoading &&
    Boolean(preview?.canImport) &&
    (isCreate || Boolean(selectedTargetLineageId)) &&
    (!isReplace || replaceConfirmed) &&
    (!isMerge || Boolean(preview?.mergePreview));

  const canConfirmMergePlan =
    isMerge &&
    Boolean(preview?.mergePreview) &&
    mergePlanSummary !== null &&
    mergePlanSummary.duplicateTargetConflicts.length === 0 &&
    (mergePlanSummary.finalNewCount > 0 ||
      mergePlanSummary.finalMatchedCount > 0);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !importing) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle>导入 GEDCOM 谱系工作台</DialogTitle>
          <DialogDescription className="sr-only">
            GEDCOM 预检与导入工作台
          </DialogDescription>
        </DialogHeader>

        {/* 三步进度条 */}
        <ol className="flex items-center gap-2 rounded-lg border border-border bg-[var(--surface-subtle)] px-3 py-2 text-[12px]">
          {steps.map((s, idx) => {
            const done =
              idx < currentStepIdx ||
              (s.key === 'execute' && Boolean(importResult));
            const active = idx === currentStepIdx;
            return (
              <li key={s.key} className="flex items-center gap-2">
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-semibold ${
                    done
                      ? 'bg-primary text-primary-foreground'
                      : active
                        ? 'border border-primary bg-primary/10 text-primary'
                        : 'border border-border bg-background text-muted-foreground'
                  }`}
                >
                  {done ? '✓' : s.num}
                </span>
                <span
                  className={
                    active || done
                      ? 'font-medium text-foreground'
                      : 'text-muted-foreground'
                  }
                >
                  {s.label}
                </span>
                {idx < steps.length - 1 && (
                  <span className="mx-1 text-border">/</span>
                )}
              </li>
            );
          })}
        </ol>

        {/* 主内容区 */}
        <div className="flex-1 overflow-y-auto pr-1 space-y-4">
          {/* 隐藏文件输入框（步骤 1 与步骤 2 复用） */}
          <input
            ref={fileInputRef}
            id="lineage-gedcom-file-input"
            type="file"
            accept=".ged,.gedcom,text/plain"
            className="sr-only"
            disabled={importing || preflightLoading}
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          {/* STEP 1: 选择文件 */}
          {step === 'select' && (
            <div className="space-y-4 py-2">
              <div
                role="button"
                tabIndex={0}
                onClick={() => !preflightLoading && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (!preflightLoading && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!preflightLoading) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  if (!preflightLoading) {
                    void handleFile(e.dataTransfer.files?.[0]);
                  }
                }}
                className={`flex flex-col items-center justify-center gap-2.5 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  dragging
                    ? 'border-primary bg-primary/5'
                    : 'border-border bg-[var(--surface-subtle)] hover:border-primary/50 hover:bg-[var(--surface-hover)]'
                }`}
              >
                {preflightLoading ? (
                  <>
                    <Loader2 size={26} className="animate-spin text-primary" />
                    <span className="text-[14px] font-medium text-foreground">
                      正在解码并执行只读预检…
                    </span>
                    <span className="text-[12px] text-muted-foreground">
                      {selectedFileName}
                    </span>
                  </>
                ) : (
                  <>
                    <Upload size={26} className="text-muted-foreground" />
                    <span className="text-[14px] font-medium text-foreground">
                      点击选择或拖拽 .ged 文件至此
                    </span>
                    <span className="text-[12px] text-muted-foreground">
                      自动识别 UTF-8 / GB18030(GBK) / UTF-16，最大 10MB；预检后可选择新建、合并或覆盖谱系
                    </span>
                  </>
                )}
              </div>

              {preflightError && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <span>{preflightError}</span>
                </div>
              )}
            </div>
          )}

          {/* STEP 2: 预检与目标配置 */}
          {step === 'preflight' && preview && decoded && (
            <div className="space-y-4">
              {/* 顶部：导入目标三模式切换与目标谱系选择 */}
              <div className="space-y-3 rounded-lg border border-border bg-card p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-[12px] font-medium text-foreground">
                    导入目标模式
                  </Label>
                  {preflightLoading && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Loader2 size={12} className="animate-spin text-primary" />
                      正在刷新预检…
                    </span>
                  )}
                </div>

                <div
                  role="radiogroup"
                  aria-label="导入目标模式"
                  className="grid grid-cols-1 gap-2 sm:grid-cols-3"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={isCreate}
                    disabled={preflightLoading}
                    onClick={() => void handleTargetModeChange('create')}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
                      isCreate
                        ? 'border-primary bg-primary/5 text-foreground'
                        : 'border-border bg-background text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
                    }`}
                  >
                    <PlusCircle
                      size={16}
                      className={`mt-0.5 shrink-0 ${isCreate ? 'text-primary' : 'text-muted-foreground'}`}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium">新建谱系</div>
                      <div className="text-[11px] text-muted-foreground">
                        创建独立新谱系，不影响既有数据
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={isMerge}
                    disabled={preflightLoading || !hasExistingLineages}
                    title={
                      hasExistingLineages
                        ? '保留既有族人与绑定，增量合入新分支'
                        : '当前家族暂无已有谱系'
                    }
                    onClick={() => void handleTargetModeChange('merge')}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      !hasExistingLineages
                        ? 'cursor-not-allowed border-border bg-[var(--surface-subtle)] opacity-55'
                        : isMerge
                          ? 'cursor-pointer border-primary bg-primary/5 text-foreground'
                          : 'cursor-pointer border-border bg-background text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
                    }`}
                  >
                    <GitMerge
                      size={16}
                      className={`mt-0.5 shrink-0 ${isMerge ? 'text-primary' : 'text-muted-foreground'}`}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium">
                        追加合并到已有谱系
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        高置信度自动复用，只补空不覆盖
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    role="radio"
                    aria-checked={isReplace}
                    disabled={preflightLoading || !hasExistingLineages}
                    title={
                      hasExistingLineages
                        ? '清空所选谱系并替换为本次导入内容'
                        : '当前家族暂无已有谱系'
                    }
                    onClick={() => void handleTargetModeChange('replace')}
                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-left transition-colors ${
                      !hasExistingLineages
                        ? 'cursor-not-allowed border-border bg-[var(--surface-subtle)] opacity-55'
                        : isReplace
                          ? 'cursor-pointer border-destructive/60 bg-destructive/5 text-foreground'
                          : 'cursor-pointer border-border bg-background text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground'
                    }`}
                  >
                    <Replace
                      size={16}
                      className={`mt-0.5 shrink-0 ${isReplace ? 'text-destructive' : 'text-muted-foreground'}`}
                    />
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium">覆盖已有谱系</div>
                      <div className="text-[11px] text-muted-foreground">
                        清空所选谱系旧数据并整谱替换
                      </div>
                    </div>
                  </button>
                </div>

                {/* 目标谱系输入或选择 */}
                {isCreate ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="lineage-gedcom-name" className="text-[12px]">
                      新建谱系名称
                    </Label>
                    <Input
                      id="lineage-gedcom-name"
                      value={lineageName}
                      onChange={(e) => setLineageName(e.target.value)}
                      maxLength={120}
                      autoComplete="off"
                    />
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label
                      htmlFor="lineage-gedcom-target-select"
                      className="text-[12px]"
                    >
                      目标已有谱系
                    </Label>
                    <select
                      id="lineage-gedcom-target-select"
                      value={selectedTargetLineageId}
                      disabled={preflightLoading}
                      onChange={(e) =>
                        void handleTargetLineageChange(e.target.value)
                      }
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-[13px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {availableLineages.map((lin) => (
                        <option key={lin.id} value={lin.id}>
                          {lin.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {/* 文件信息与编码切换栏 */}
              <div className="flex flex-wrap items-end justify-between gap-3 rounded-lg border border-border bg-[var(--surface-subtle)] p-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <FileText size={18} className="shrink-0 text-primary" />
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium text-foreground">
                      {selectedFileName}
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      {decoded.detectionReason} · 共 {preview.meta.lineCount} 行
                      {preview.meta.sourceVersion
                        ? ` · GEDCOM ${preview.meta.sourceVersion}`
                        : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    <Label
                      htmlFor="gedcom-encoding-select"
                      className="text-[12px] text-muted-foreground"
                    >
                      编码
                    </Label>
                    <select
                      id="gedcom-encoding-select"
                      value={encodingChoice}
                      disabled={preflightLoading}
                      onChange={(e) =>
                        void handleEncodingChange(
                          e.target.value as GedcomEncodingChoice,
                        )
                      }
                      className="h-8 rounded-md border border-input bg-background px-2 text-[12px] text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {GEDCOM_ENCODING_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-[12px]"
                    disabled={preflightLoading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <RefreshCw size={13} className="mr-1" />
                    更换文件
                  </Button>
                </div>
              </div>

              {preflightError && (
                <div
                  role="alert"
                  className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-[13px] text-destructive"
                >
                  {preflightError}
                </div>
              )}

              {/* 合并模式预检摘要与强门禁提示 */}
              {isMerge && !preflightLoading && !preview.mergePreview && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-[12px] text-destructive"
                >
                  <AlertCircle size={15} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">
                      服务端未返回合并对比方案，已阻止继续合并
                    </p>
                    <p className="opacity-85">
                      请刷新页面重试或确认后端服务已更新至最新版本；系统不会降级为覆盖替换。
                    </p>
                  </div>
                </div>
              )}

              {isMerge && preview.mergePreview && (
                <div className="space-y-2.5 rounded-lg border border-primary/30 bg-primary/5 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                      <GitMerge size={15} className="text-primary shrink-0" />
                      <span>
                        合并对比已就绪 · 目标「
                        {selectedTargetLineage?.name ?? '目标谱系'}」
                      </span>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      下一步可逐条核对与改判合并方案
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-md border border-border bg-background px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        目标既有族人
                      </div>
                      <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-foreground">
                        {preview.mergePreview.existingPersonCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        预计新增族人
                      </div>
                      <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-primary">
                        +{preview.mergePreview.newPersonCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        高置信度自动复用
                      </div>
                      <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-foreground">
                        {preview.mergePreview.matchedPersonCount}
                      </div>
                    </div>
                    <div className="rounded-md border border-border bg-background px-2.5 py-2">
                      <div className="text-[11px] text-muted-foreground">
                        需核对（疑似重名）
                      </div>
                      <div className="mt-0.5 text-[16px] font-semibold tabular-nums text-foreground">
                        {preview.mergePreview.possibleDuplicateCount}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* 覆盖模式三重安全护栏 */}
              {isReplace && (
                <div className="space-y-2.5 rounded-lg border border-destructive/35 bg-destructive/5 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2 text-[12px] text-destructive">
                      <AlertTriangle size={15} className="mt-0.5 shrink-0" />
                      <div>
                        <p className="font-medium">
                          覆盖范围：将清空「
                          {selectedTargetLineage?.name ?? '目标谱系'}」全部旧数据
                          {typeof preview.targetLineagePersonCount === 'number'
                            ? `（现有 ${preview.targetLineagePersonCount} 人 → 导入后 ${preview.stats.personCount} 人）`
                            : `（导入后 ${preview.stats.personCount} 人）`}
                        </p>
                        <p className="opacity-85">
                          建议先导出当前谱系备份，确认下方抽样人名无乱码后再执行覆盖。
                        </p>
                      </div>
                    </div>
                    {onBackupLineage && selectedTargetLineageId && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 shrink-0 border-destructive/40 bg-background text-[12px]"
                        disabled={backingUp}
                        onClick={() => void handleBackupClick()}
                      >
                        {backingUp ? (
                          <Loader2 size={13} className="mr-1 animate-spin" />
                        ) : (
                          <Download size={13} className="mr-1" />
                        )}
                        {backedUp ? '已导出备份' : '先备份当前谱系 .ged'}
                      </Button>
                    )}
                  </div>

                  <label className="flex items-center gap-2 text-[12px] text-foreground cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={replaceConfirmed}
                      onChange={(e) => setReplaceConfirmed(e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-destructive"
                    />
                    <span>
                      我已核对预检数据与编码，确认清空「
                      {selectedTargetLineage?.name ?? '目标谱系'}
                      」并替换为本次导入内容
                    </span>
                  </label>
                </div>
              )}

              {/* 概览指标卡 */}
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">
                    文件人物数
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                    {preview.stats.personCount}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">
                    亲属关系
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                    {preview.stats.relationCount}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">
                    生平事件
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                    {preview.stats.eventCount}
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">
                    始祖 / 估算代数
                  </div>
                  <div className="mt-0.5 text-[18px] font-semibold tabular-nums text-foreground">
                    {preview.stats.rootCount} /{' '}
                    {preview.stats.estimatedGenerations} 世
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-background px-3 py-2">
                  <div className="text-[11px] text-muted-foreground">
                    诊断统计
                  </div>
                  <div className="mt-0.5 flex items-center gap-2 text-[13px] font-semibold tabular-nums">
                    <span
                      className={
                        preview.stats.errorCount > 0
                          ? 'text-destructive'
                          : 'text-muted-foreground'
                      }
                    >
                      错 {preview.stats.errorCount}
                    </span>
                    <span
                      className={
                        preview.stats.warningCount > 0
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-muted-foreground'
                      }
                    >
                      警 {preview.stats.warningCount}
                    </span>
                    <span className="text-muted-foreground">
                      息 {preview.stats.infoCount}
                    </span>
                  </div>
                </div>
              </div>

              {/* 抽样人物预览表（一眼检查乱码） */}
              {preview.samplePersons.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-[12px] font-medium text-foreground">
                      人物抽样预览（前 {preview.samplePersons.length}{' '}
                      位，如人名乱码请切换上方「编码」）
                    </h4>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full text-left text-[12px]">
                      <thead className="border-b border-border bg-[var(--surface-subtle)] text-muted-foreground">
                        <tr>
                          <th className="px-3 py-1.5 font-medium">标识</th>
                          <th className="px-3 py-1.5 font-medium">谱名</th>
                          <th className="px-3 py-1.5 font-medium">性别</th>
                          <th className="px-3 py-1.5 font-medium">
                            生卒 / 状态
                          </th>
                          <th className="px-3 py-1.5 font-medium text-right">
                            事件数
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/70">
                        {preview.samplePersons.map((p) => (
                          <tr
                            key={p.xref}
                            className="hover:bg-[var(--surface-hover)]"
                          >
                            <td className="px-3 py-1.5 font-mono text-[11px] text-muted-foreground">
                              {p.xref}
                            </td>
                            <td className="px-3 py-1.5 font-medium text-foreground">
                              {p.displayName}
                            </td>
                            <td className="px-3 py-1.5 text-muted-foreground">
                              {formatSexLabel(p.sex)}
                            </td>
                            <td className="px-3 py-1.5 text-muted-foreground">
                              {formatLifeSpan(
                                p.birthYear,
                                p.deathYear,
                                p.isLiving,
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right tabular-nums text-muted-foreground">
                              {p.eventCount}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* 屏幕诊断日志控制台 */}
              <div className="space-y-1.5">
                <h4 className="text-[12px] font-medium text-foreground">
                  预检诊断日志
                </h4>
                <GedcomDiagnosticConsole
                  diagnostics={preview.diagnostics}
                  unknownTagSummary={preview.unknownTagSummary}
                  diagnosticsTruncated={preview.diagnosticsTruncated}
                  totalDiagnosticCount={preview.totalDiagnosticCount}
                  defaultSeverity={
                    preview.stats.errorCount > 0
                      ? 'error'
                      : preview.stats.warningCount > 0
                        ? 'warning'
                        : 'all'
                  }
                  exportPayload={{
                    fileName: selectedFileName ?? 'import.ged',
                    mode: targetMode,
                    lineageName: activeLineageLabel,
                    encoding: decoded.encoding.toUpperCase(),
                    detectionReason: decoded.detectionReason,
                    stats: preview.stats,
                    stages: stageLogs,
                  }}
                />
              </div>
            </div>
          )}

          {/* STEP 3 (合并模式专属): 对比与合并方案确认 */}
          {step === 'plan' &&
            isMerge &&
            preview?.mergePreview &&
            mergePlanSummary && (
              <GedcomMergePlanReview
                targetLineageName={selectedTargetLineage?.name ?? '目标谱系'}
                preview={preview.mergePreview}
                decisions={mergeDecisions}
                summary={mergePlanSummary}
                onChangeDecision={handleMergeDecisionChange}
                onResetDecisions={() => setMergeDecisions({})}
              />
            )}

          {/* STEP 3/4: 实时写入日志与结果报告 */}
          {step === 'execute' && (
            <div className="space-y-4">
              {/* 状态横幅 */}
              {importing ? (
                <div className="flex items-center gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-3 text-[13px] text-foreground">
                  <Loader2
                    size={18}
                    className="animate-spin text-primary shrink-0"
                  />
                  <span>正在单事务写入数据库并重建世系投影，请勿关闭窗口…</span>
                </div>
              ) : importError ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-destructive/40 bg-destructive/5 px-3.5 py-3 text-[13px] text-destructive">
                  <XCircle size={18} className="mt-0.5 shrink-0" />
                  <div>
                    <p className="font-medium">导入失败，数据库事务已完整回滚</p>
                    <p className="mt-0.5 text-[12px] opacity-90">{importError}</p>
                  </div>
                </div>
              ) : importResult ? (
                <div className="flex items-start gap-2.5 rounded-lg border border-primary/30 bg-primary/5 px-3.5 py-3 text-[13px] text-foreground">
                  <CheckCircle2
                    size={18}
                    className="mt-0.5 shrink-0 text-primary"
                  />
                  <div>
                    <p className="font-medium">
                      {isMerge
                        ? '合并导入完成'
                        : isReplace
                          ? '覆盖导入完成'
                          : '新谱系导入完成'}
                      ：「{importResult.lineage.name}」
                    </p>
                    <p className="mt-0.5 text-[12px] text-muted-foreground">
                      {isMerge
                        ? `新增 ${importResult.stats.newPersonCount ?? importResult.stats.personCount} 位人物、合并复用 ${importResult.stats.matchedPersonCount ?? 0} 位人物${importResult.stats.skippedPersonCount ? `、跳过 ${importResult.stats.skippedPersonCount} 位` : ''}、新增 ${importResult.stats.relationCount} 条关系、${importResult.stats.eventCount} 条生平事件`
                        : `共写入 ${importResult.stats.personCount} 位人物、${importResult.stats.relationCount} 条关系、${importResult.stats.eventCount} 条生平事件`}
                      {importResult.warnings.length > 0
                        ? `，含 ${importResult.warnings.length} 条诊断告警（可在下方核查或导出报告）`
                        : '，无告警'}
                    </p>
                  </div>
                </div>
              ) : null}

              {/* 实时执行阶段日志面板 */}
              <div className="space-y-1.5">
                <h4 className="text-[12px] font-medium text-foreground">
                  实时写入阶段日志
                </h4>
                <div className="max-h-[200px] overflow-y-auto rounded-lg border border-border bg-[var(--surface-subtle)] p-3 font-mono text-[12px] space-y-1.5">
                  {displayStageLogs.map((log) => (
                    <div
                      key={log.id}
                      className="flex items-start gap-2 leading-relaxed"
                    >
                      <span className="shrink-0 text-muted-foreground">
                        [{log.timestamp}]
                      </span>
                      <span className="mt-0.5 shrink-0">
                        {log.status === 'failed' ? (
                          <XCircle size={13} className="text-destructive" />
                        ) : log.status === 'completed' ? (
                          <CheckCircle2 size={13} className="text-primary" />
                        ) : (
                          <Loader2
                            size={13}
                            className="animate-spin text-muted-foreground"
                          />
                        )}
                      </span>
                      <span
                        className={
                          log.status === 'failed'
                            ? 'text-destructive font-medium'
                            : 'text-foreground'
                        }
                      >
                        {log.message}
                        {typeof log.durationMs === 'number' && (
                          <span className="ml-1.5 text-[11px] text-muted-foreground">
                            ({log.durationMs}ms)
                          </span>
                        )}
                      </span>
                    </div>
                  ))}
                  <div ref={stageLogEndRef} />
                </div>
              </div>

              {/* 完整诊断日志与导出 */}
              <div className="space-y-1.5">
                <h4 className="text-[12px] font-medium text-foreground">
                  结构化诊断明细与报告导出
                </h4>
                <GedcomDiagnosticConsole
                  diagnostics={effectiveDiagnostics}
                  unknownTagSummary={
                    importResult?.unknownTagSummary ??
                    preview?.unknownTagSummary ??
                    []
                  }
                  diagnosticsTruncated={
                    importResult?.diagnosticsTruncated ??
                    preview?.diagnosticsTruncated
                  }
                  totalDiagnosticCount={
                    importResult?.totalDiagnosticCount ??
                    preview?.totalDiagnosticCount
                  }
                  maxHeightClassName="max-h-[220px]"
                  exportPayload={{
                    fileName: selectedFileName ?? 'import.ged',
                    mode: targetMode,
                    lineageName:
                      importResult?.lineage.name ?? activeLineageLabel,
                    encoding: decoded?.encoding.toUpperCase() ?? 'UTF-8',
                    detectionReason: decoded?.detectionReason,
                    stats: importResult?.stats ?? preview?.stats,
                    stages: stageLogs,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        {/* 底部操作栏 */}
        <DialogFooter className="border-t border-border pt-3">
          {step === 'select' && (
            <Button
              type="button"
              variant="outline"
              disabled={preflightLoading}
              onClick={onClose}
            >
              取消
            </Button>
          )}

          {step === 'preflight' && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={preflightLoading}
                onClick={() => setStep('select')}
              >
                <ArrowLeft size={14} className="mr-1" />
                重新选文件
              </Button>
              {isMerge ? (
                <Button
                  type="button"
                  disabled={!canConfirmImport}
                  onClick={() => setStep('plan')}
                >
                  查看方案
                </Button>
              ) : (
                <Button
                  type="button"
                  variant={isReplace ? 'destructive' : 'default'}
                  disabled={!canConfirmImport}
                  onClick={() => void handleStartImport()}
                >
                  {isReplace ? '确认覆盖' : '导入新建'}
                </Button>
              )}
            </>
          )}

          {step === 'plan' && (
            <>
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep('preflight')}
              >
                <ArrowLeft size={14} className="mr-1" />
                返回预检
              </Button>
              <Button
                type="button"
                disabled={!canConfirmMergePlan}
                onClick={() => void handleStartImport()}
              >
                确认合并
              </Button>
            </>
          )}

          {step === 'execute' && (
            <>
              {importError && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setStep(isMerge && preview?.mergePreview ? 'plan' : 'preflight')
                  }
                >
                  <ArrowLeft size={14} className="mr-1" />
                  {isMerge && preview?.mergePreview ? '返回方案' : '返回预检'}
                </Button>
              )}
              {importResult ? (
                <Button
                  type="button"
                  onClick={() => onFinishAndView(importResult)}
                >
                  完成并查看谱系
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  disabled={importing}
                  onClick={onClose}
                >
                  关闭
                </Button>
              )}
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

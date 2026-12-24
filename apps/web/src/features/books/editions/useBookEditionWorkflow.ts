import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MAX_EDITIONS_PER_BOOK,
  type BookPrintFallbackGlyphDto,
  type BookPrintMissingImageDto,
  type BookPrintJobDto,
  type BookPrintJobMode,
} from '@yunpu/shared';
import { errorMessage } from '../../../lib/api';
import { downloadBlob } from '../../../lib/browserFileActions';
import { useBookEditionExport } from '../hooks/useBookEditionExport';
import type { BookEdition, BookEditionSummary, BookRecord } from '../types';
import {
  buildBuildAndPublishSuccessMessage,
  buildDraftCreatedMessage,
  buildPublishSuccessMessage,
  buildUnpublishSuccessMessage,
  isEditionLimitReached,
  resolveEditionFreshness,
  resolvePublishedEdition,
  type EditionFreshnessContext,
  type EditionFreshnessResult,
  type GenerateEditionOptions,
  type PublishedEditionSummary,
} from './bookEditionWorkflow';

export interface BookEditionWorkflowActions {
  setEditionPublished: (
    bookId: string,
    editionId: string,
    published: boolean,
  ) => Promise<unknown>;
  deleteEdition?: (bookId: string, editionId: string) => Promise<unknown>;
  uploadEditionPdf: (
    bookId: string,
    editionId: string,
    pdfBlob: Blob,
    filename?: string,
  ) => Promise<unknown>;
  createEditionPrintJob: (
    bookId: string,
    editionId: string,
    options?: {
      mode?: BookPrintJobMode;
      includeCropMarks?: boolean;
      displayListPayload?: string;
    },
  ) => Promise<BookPrintJobDto>;
  fetchEditionPrintJob: (
    bookId: string,
    editionId: string,
    jobId: string,
  ) => Promise<BookPrintJobDto>;
  downloadEditionPrintPdf?: (
    bookId: string,
    editionId: string,
  ) => Promise<Blob>;
  loadEditionDetail: (
    bookId: string,
    editionId: string,
  ) => Promise<BookEdition>;
}

export interface UseBookEditionWorkflowParams {
  book: BookRecord;
  editions: readonly BookEditionSummary[];
  resolvedHall?: string;
  liveContext?: EditionFreshnessContext;
  freshnessEnabled?: boolean;
  onGenerateNewEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  actions: BookEditionWorkflowActions;
}

export interface WorkflowActionResult {
  ok: boolean;
  message?: string;
  error?: string;
}

export interface BookEditionFallbackAudit {
  editionLabel: string;
  glyphs: BookPrintFallbackGlyphDto[];
}

export interface BookEditionMissingImagesAudit {
  editionLabel: string;
  images: BookPrintMissingImageDto[];
}

export interface BookEditionWorkflowHandle {
  publishedSummary: PublishedEditionSummary | null;
  publishedEdition: BookEditionSummary | null;
  publishedSeq: number | null;
  publishedFreshness: EditionFreshnessResult;
  atLimit: boolean;
  creatingDraft: boolean;
  publishing: boolean;
  publishStage: string;
  unpublishing: boolean;
  busy: boolean;
  publishingId: string | null;
  publishingStage: string;
  syncingPdfId: string | null;
  syncingPdfStage: string;
  downloadingId: string | null;
  downloadingStage: string;
  exportingPrintId: string | null;
  exportingPrintStage: string;
  deleting: boolean;
  fallbackAudit: BookEditionFallbackAudit | null;
  clearFallbackAudit: () => void;
  missingImagesAudit: BookEditionMissingImagesAudit | null;
  clearMissingImagesAudit: () => void;
  getEditionFreshness: (edition: BookEditionSummary) => EditionFreshnessResult;
  createDraft: (includeVisibilityHint?: boolean) => Promise<WorkflowActionResult>;
  buildAndPublish: () => Promise<WorkflowActionResult>;
  unpublishCurrent: () => Promise<WorkflowActionResult>;
  togglePublish: (
    edition: BookEditionSummary,
    seq: number,
  ) => Promise<WorkflowActionResult>;
  syncPublishedPdf: (
    edition: BookEditionSummary,
    seq: number,
  ) => Promise<WorkflowActionResult>;
  downloadDigitalPdf: (
    edition: BookEditionSummary,
    seq: number,
  ) => Promise<WorkflowActionResult>;
  exportPrintPdf: (
    edition: BookEditionSummary,
    seq: number,
  ) => Promise<WorkflowActionResult>;
  deleteEditionById: (
    edition: BookEditionSummary,
    seq: number,
  ) => Promise<WorkflowActionResult>;
}

const FRESH_RESULT: EditionFreshnessResult = {
  isOutdated: false,
  reason: 'fresh',
  badgeLabel: null,
};

/**
 * 谱书版本生命周期与发布深模块（BookEdition Workflow）：
 * 统一承载草稿生成、电子版 PDF 预检与补传、单一线上版本发布/取消发布、
 * 印刷级 PDF 导出、印前审计与统一新鲜度计算，将 BookPublishModal / BookEditionsStep 降维为薄展示层。
 */
export function useBookEditionWorkflow({
  book,
  editions,
  resolvedHall,
  liveContext,
  freshnessEnabled = true,
  onGenerateNewEdition,
  actions,
}: UseBookEditionWorkflowParams): BookEditionWorkflowHandle {
  const [creatingDraft, setCreatingDraft] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishStage, setPublishStage] = useState('');
  const [unpublishing, setUnpublishing] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishingStage, setPublishingStage] = useState('');
  const [syncingPdfId, setSyncingPdfId] = useState<string | null>(null);
  const [syncingPdfStage, setSyncingPdfStage] = useState('');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingStage, setDownloadingStage] = useState('');
  const [exportingPrintId, setExportingPrintId] = useState<string | null>(null);
  const [exportingPrintStage, setExportingPrintStage] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [fallbackAudit, setFallbackAudit] =
    useState<BookEditionFallbackAudit | null>(null);
  const [missingImagesAudit, setMissingImagesAudit] =
    useState<BookEditionMissingImagesAudit | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const {
    invalidatePdfCache,
    ensureLocalDigitalPdfBlob,
    runServerPdfExportJob,
    ensureSharedDigitalPdfForMobile,
  } = useBookEditionExport({
    book,
    resolvedHall,
    includeCropMarks: false,
    loadEditionDetail: actions.loadEditionDetail,
    createEditionPrintJob: actions.createEditionPrintJob,
    fetchEditionPrintJob: actions.fetchEditionPrintJob,
    uploadEditionPdf: actions.uploadEditionPdf,
  });

  const publishedSummary = useMemo(
    () => resolvePublishedEdition(editions),
    [editions],
  );
  const publishedEdition = publishedSummary?.edition ?? null;
  const publishedSeq = publishedSummary?.seq ?? null;
  const atLimit = isEditionLimitReached(editions);
  const busy = creatingDraft || publishing || unpublishing;

  const effectiveFreshnessContext = useMemo<EditionFreshnessContext>(
    () => ({
      ...liveContext,
      fallbackBookLayout: liveContext?.fallbackBookLayout ?? book.layoutConfig,
    }),
    [liveContext, book.layoutConfig],
  );

  const getEditionFreshness = useCallback(
    (edition: BookEditionSummary): EditionFreshnessResult => {
      if (!freshnessEnabled) return FRESH_RESULT;
      return resolveEditionFreshness(edition, effectiveFreshnessContext);
    },
    [freshnessEnabled, effectiveFreshnessContext],
  );

  const publishedFreshness = useMemo(
    () => (publishedEdition ? getEditionFreshness(publishedEdition) : FRESH_RESULT),
    [publishedEdition, getEditionFreshness],
  );

  const createDraft = useCallback(
    async (includeVisibilityHint = false): Promise<WorkflowActionResult> => {
      if (busy) return { ok: false };
      if (atLimit) {
        return {
          ok: false,
          error: `已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧草稿后再制作`,
        };
      }
      setCreatingDraft(true);
      try {
        const created = await onGenerateNewEdition({ publishToMobile: false });
        if (!created || !mountedRef.current) return { ok: false };
        return {
          ok: true,
          message: buildDraftCreatedMessage(
            created.editionSeq,
            includeVisibilityHint,
          ),
        };
      } catch (err) {
        return { ok: false, error: `制作草稿失败：${errorMessage(err)}` };
      } finally {
        if (mountedRef.current) setCreatingDraft(false);
      }
    },
    [busy, atLimit, onGenerateNewEdition],
  );

  const buildAndPublish = useCallback(async (): Promise<WorkflowActionResult> => {
    if (busy) return { ok: false };
    if (atLimit) {
      return {
        ok: false,
        error: `已达 ${MAX_EDITIONS_PER_BOOK} 份上限，请先删除旧草稿后再制作`,
      };
    }
    const prevSeq = publishedSeq;
    setPublishing(true);
    setPublishStage('制作草稿…');
    try {
      const created = await onGenerateNewEdition({ publishToMobile: false });
      if (!created || !mountedRef.current) return { ok: false };
      setPublishStage('生成电子谱…');
      const ready = await ensureSharedDigitalPdfForMobile(
        created,
        (stage: string) => {
          if (mountedRef.current) setPublishStage(stage || '生成电子谱…');
        },
      );
      if (!ready || !mountedRef.current) return { ok: false };
      setPublishStage('发布上线…');
      await actions.setEditionPublished(book.id, created.id, true);
      return {
        ok: true,
        message: buildBuildAndPublishSuccessMessage(created.editionSeq, prevSeq),
      };
    } catch (err) {
      return { ok: false, error: `制作并发布失败：${errorMessage(err)}` };
    } finally {
      if (mountedRef.current) {
        setPublishing(false);
        setPublishStage('');
      }
    }
  }, [
    busy,
    atLimit,
    publishedSeq,
    onGenerateNewEdition,
    ensureSharedDigitalPdfForMobile,
    actions,
    book.id,
  ]);

  const unpublishCurrent = useCallback(async (): Promise<WorkflowActionResult> => {
    if (!publishedEdition || busy) return { ok: false };
    setUnpublishing(true);
    try {
      await actions.setEditionPublished(book.id, publishedEdition.id, false);
      return {
        ok: true,
        message: buildUnpublishSuccessMessage(publishedSeq),
      };
    } catch (err) {
      return { ok: false, error: `取消发布失败：${errorMessage(err)}` };
    } finally {
      if (mountedRef.current) setUnpublishing(false);
    }
  }, [publishedEdition, publishedSeq, busy, actions, book.id]);

  const togglePublish = useCallback(
    async (
      edition: BookEditionSummary,
      seq: number,
    ): Promise<WorkflowActionResult> => {
      if (publishingId || syncingPdfId) return { ok: false };
      const nextPublished = !edition.publishedAt;
      const prevPublishedSeq =
        nextPublished &&
        publishedSummary &&
        publishedSummary.edition.id !== edition.id
          ? publishedSummary.seq
          : null;

      setPublishingId(edition.id);
      setPublishingStage(
        nextPublished && !edition.hasPdf ? '生成电子谱…' : '处理中…',
      );
      try {
        if (nextPublished && !edition.hasPdf) {
          const ready = await ensureSharedDigitalPdfForMobile(
            edition,
            (stage: string) => {
              if (mountedRef.current) setPublishingStage(stage);
            },
          );
          if (!ready || !mountedRef.current) return { ok: false };
        }
        setPublishingStage('处理中…');
        await actions.setEditionPublished(book.id, edition.id, nextPublished);
        return {
          ok: true,
          message: nextPublished
            ? buildPublishSuccessMessage(seq, prevPublishedSeq)
            : buildUnpublishSuccessMessage(seq),
        };
      } catch (err) {
        return {
          ok: false,
          error: `更新发布状态失败：${errorMessage(err)}`,
        };
      } finally {
        if (mountedRef.current) {
          setPublishingId(null);
          setPublishingStage('');
        }
      }
    },
    [
      publishingId,
      syncingPdfId,
      publishedSummary,
      ensureSharedDigitalPdfForMobile,
      actions,
      book.id,
    ],
  );

  const syncPublishedPdf = useCallback(
    async (
      edition: BookEditionSummary,
      seq: number,
    ): Promise<WorkflowActionResult> => {
      if (publishingId || syncingPdfId) return { ok: false };
      setSyncingPdfId(edition.id);
      setSyncingPdfStage('生成电子谱…');
      try {
        const ready = await ensureSharedDigitalPdfForMobile(
          edition,
          (stage: string) => {
            if (mountedRef.current) setSyncingPdfStage(stage);
          },
        );
        if (!ready || !mountedRef.current) return { ok: false };
        return { ok: true, message: `已补传 #${seq} 电子版` };
      } catch (err) {
        return { ok: false, error: `补传 PDF 失败：${errorMessage(err)}` };
      } finally {
        if (mountedRef.current) {
          setSyncingPdfId(null);
          setSyncingPdfStage('');
        }
      }
    },
    [publishingId, syncingPdfId, ensureSharedDigitalPdfForMobile],
  );

  const downloadDigitalPdf = useCallback(
    async (
      edition: BookEditionSummary,
      seq: number,
    ): Promise<WorkflowActionResult> => {
      if (downloadingId) return { ok: false };
      setDownloadingId(edition.id);
      setDownloadingStage('准备中…');
      try {
        const blob = await ensureLocalDigitalPdfBlob(
          edition,
          (current, total) => {
            if (mountedRef.current) {
              setDownloadingStage(`生成中 ${current}/${total}`);
            }
          },
        );
        if (!blob || !mountedRef.current) return { ok: false };
        downloadBlob(blob, `${book.bookName}-电子版-#${seq}.pdf`);
        return { ok: true, message: `已开始下载 #${seq} 电子版` };
      } catch (err) {
        return { ok: false, error: `下载失败：${errorMessage(err)}` };
      } finally {
        if (mountedRef.current) {
          setDownloadingId(null);
          setDownloadingStage('');
        }
      }
    },
    [downloadingId, ensureLocalDigitalPdfBlob, book.bookName],
  );

  const exportPrintPdf = useCallback(
    async (
      edition: BookEditionSummary,
      seq: number,
    ): Promise<WorkflowActionResult> => {
      if (exportingPrintId || !actions.downloadEditionPrintPdf) {
        return { ok: false };
      }
      setExportingPrintId(edition.id);
      setExportingPrintStage('准备印刷稿…');
      try {
        const result = await runServerPdfExportJob(
          edition,
          'print',
          (stage: string) => {
            if (mountedRef.current) setExportingPrintStage(stage);
          },
        );
        if (!result || !mountedRef.current) return { ok: false };
        const editionLabel = `#${seq}`;
        if (result.fallbackGlyphs && result.fallbackGlyphs.length > 0) {
          setFallbackAudit({
            editionLabel,
            glyphs: result.fallbackGlyphs,
          });
        }
        if (result.missingImages && result.missingImages.length > 0) {
          setMissingImagesAudit({
            editionLabel,
            images: result.missingImages,
          });
        }
        setExportingPrintStage('下载中…');
        const blob = await actions.downloadEditionPrintPdf(book.id, edition.id);
        if (!blob || !mountedRef.current) return { ok: false };
        downloadBlob(blob, `${book.bookName}-印刷版-#${seq}.pdf`);
        return { ok: true, message: `已开始下载 #${seq} 印刷级 PDF` };
      } catch (err) {
        return {
          ok: false,
          error: `导出印刷级 PDF 失败：${errorMessage(err)}`,
        };
      } finally {
        if (mountedRef.current) {
          setExportingPrintId(null);
          setExportingPrintStage('');
        }
      }
    },
    [exportingPrintId, actions, runServerPdfExportJob, book.id, book.bookName],
  );

  const deleteEditionById = useCallback(
    async (
      edition: BookEditionSummary,
      seq: number,
    ): Promise<WorkflowActionResult> => {
      if (deleting || !actions.deleteEdition) return { ok: false };
      setDeleting(true);
      try {
        await actions.deleteEdition(book.id, edition.id);
        invalidatePdfCache(edition.id);
        return { ok: true, message: `已删除 #${seq}` };
      } catch (err) {
        return { ok: false, error: `删除失败：${errorMessage(err)}` };
      } finally {
        if (mountedRef.current) setDeleting(false);
      }
    },
    [deleting, actions, book.id, invalidatePdfCache],
  );

  const clearFallbackAudit = useCallback(() => setFallbackAudit(null), []);
  const clearMissingImagesAudit = useCallback(
    () => setMissingImagesAudit(null),
    [],
  );

  return {
    publishedSummary,
    publishedEdition,
    publishedSeq,
    publishedFreshness,
    atLimit,
    creatingDraft,
    publishing,
    publishStage,
    unpublishing,
    busy,
    publishingId,
    publishingStage,
    syncingPdfId,
    syncingPdfStage,
    downloadingId,
    downloadingStage,
    exportingPrintId,
    exportingPrintStage,
    deleting,
    fallbackAudit,
    clearFallbackAudit,
    missingImagesAudit,
    clearMissingImagesAudit,
    getEditionFreshness,
    createDraft,
    buildAndPublish,
    unpublishCurrent,
    togglePublish,
    syncPublishedPdf,
    downloadDigitalPdf,
    exportPrintPdf,
    deleteEditionById,
  };
}

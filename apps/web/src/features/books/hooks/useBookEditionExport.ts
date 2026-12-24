import { useCallback, useEffect, useRef } from 'react';
import type {
  BookPdfExportProfile,
  BookPrintJobDto,
  CreateBookPrintJobInput,
} from '@yunpu/shared';
import {
  generateBookPdfBlob,
  recordBookEditionDisplayListGzipBase64,
} from '../domain/bookPdfGenerator';
import type { BookEdition, BookEditionSummary, BookRecord } from '../types';

const EXPORT_POLL_INTERVAL_MS = 1500;
const EXPORT_TIMEOUT_MS = 300_000;
const MAX_CONSECUTIVE_POLL_ERRORS = 3;

export interface UseBookEditionExportParams {
  book: BookRecord;
  resolvedHall?: string;
  includeCropMarks: boolean;
  loadEditionDetail: (bookId: string, editionId: string) => Promise<BookEdition>;
  createEditionPrintJob: (
    bookId: string,
    editionId: string,
    input: CreateBookPrintJobInput,
  ) => Promise<BookPrintJobDto>;
  fetchEditionPrintJob: (
    bookId: string,
    editionId: string,
    jobId: string,
  ) => Promise<BookPrintJobDto>;
  uploadEditionPdf: (
    bookId: string,
    editionId: string,
    blob: Blob,
  ) => Promise<unknown>;
}

/**
 * Encapsulates book edition PDF export orchestration (DisplayList recording,
 * server job submission, bounded retry/timeout polling, unmount cancellation,
 * and local PDF fallback blob caching) extracted from `BookEditionsStep`.
 */
export function useBookEditionExport({
  book,
  resolvedHall,
  includeCropMarks,
  loadEditionDetail,
  createEditionPrintJob,
  fetchEditionPrintJob,
  uploadEditionPdf,
}: UseBookEditionExportParams) {
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pdfBlobCacheRef = useRef<Map<string, Blob>>(new Map());
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    const cache = pdfBlobCacheRef.current;
    return () => {
      mountedRef.current = false;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      cache.clear();
    };
  }, []);

  const isMounted = useCallback(() => mountedRef.current, []);

  const invalidatePdfCache = useCallback((editionId: string) => {
    pdfBlobCacheRef.current.delete(editionId);
  }, []);

  const ensureLocalFallbackPdfBlob = useCallback(
    async (
      edition: BookEditionSummary,
      onProgress?: (current: number, total: number) => void,
    ): Promise<Blob> => {
      let blob = pdfBlobCacheRef.current.get(edition.id);
      if (!blob) {
        const fullEdition = await loadEditionDetail(book.id, edition.id);
        const result = await generateBookPdfBlob(book, fullEdition, {
          mode: 'print',
          resolvedHall,
          onProgress,
        });
        blob = result.blob;
        pdfBlobCacheRef.current.set(edition.id, blob);
      }
      return blob;
    },
    [book, loadEditionDetail, resolvedHall],
  );

  const runServerPdfExportJob = useCallback(
    async (
      edition: BookEditionSummary,
      profile: BookPdfExportProfile,
      onStage: (stage: string) => void,
    ): Promise<BookPrintJobDto | null> => {
      const label = profile === 'digital' ? '电子版 PDF' : '印刷级 PDF';
      onStage('录制矢量指令…');
      const fullEdition = await loadEditionDetail(book.id, edition.id);
      if (!mountedRef.current) return null;
      const displayListGzipBase64 =
        await recordBookEditionDisplayListGzipBase64(book, fullEdition, {
          resolvedHall,
        });
      if (!mountedRef.current) return null;
      onStage('提交排队…');
      let job = await createEditionPrintJob(book.id, edition.id, {
        profile,
        includeCropMarks: profile === 'print' ? includeCropMarks : false,
        displayListGzipBase64,
      });
      const deadline = Date.now() + EXPORT_TIMEOUT_MS;
      let consecutivePollErrors = 0;
      while (
        mountedRef.current &&
        (job.status === 'queued' || job.status === 'running')
      ) {
        onStage(job.status === 'running' ? '矢量渲染中…' : '排队中…');
        if (Date.now() > deadline) {
          throw new Error(`${label}生成超时，请稍后重试`);
        }
        await new Promise<void>((resolve) => {
          pollTimerRef.current = setTimeout(() => {
            pollTimerRef.current = null;
            resolve();
          }, EXPORT_POLL_INTERVAL_MS);
        });
        if (!mountedRef.current) return null;
        try {
          job = await fetchEditionPrintJob(book.id, edition.id, job.jobId);
          consecutivePollErrors = 0;
        } catch (pollErr) {
          consecutivePollErrors += 1;
          if (consecutivePollErrors >= MAX_CONSECUTIVE_POLL_ERRORS) {
            throw pollErr;
          }
        }
      }
      if (!mountedRef.current) return null;
      if (job.status === 'failed') {
        throw new Error(job.errorMessage || `${label}渲染失败`);
      }
      return job;
    },
    [
      book,
      createEditionPrintJob,
      fetchEditionPrintJob,
      includeCropMarks,
      loadEditionDetail,
      resolvedHall,
    ],
  );

  const ensureSharedDigitalPdfForMobile = useCallback(
    async (
      edition: BookEditionSummary,
      onStage: (stage: string) => void,
    ): Promise<boolean> => {
      try {
        const job = await runServerPdfExportJob(edition, 'digital', onStage);
        return Boolean(job);
      } catch {
        onStage('本地生成 PDF 中…');
        const blob = await ensureLocalFallbackPdfBlob(edition);
        if (!mountedRef.current) return false;
        onStage('上传 PDF 中…');
        await uploadEditionPdf(book.id, edition.id, blob);
        return true;
      }
    },
    [book.id, ensureLocalFallbackPdfBlob, runServerPdfExportJob, uploadEditionPdf],
  );

  return {
    isMounted,
    invalidatePdfCache,
    ensureLocalFallbackPdfBlob,
    ensureLocalDigitalPdfBlob: ensureLocalFallbackPdfBlob,
    runServerPdfExportJob,
    ensureSharedDigitalPdfForMobile,
  };
}

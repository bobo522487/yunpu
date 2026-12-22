import { randomUUID } from "node:crypto";
import type {
  BookPdfExportProfile,
  BookPrintFallbackGlyphDto,
  BookPrintJobDto,
  BookPrintJobStatus,
  BookPrintMissingImageDto,
} from "@yunpu/shared";

export interface EnqueuePrintJobParams {
  projectId: string;
  bookId: string;
  editionId: string;
  profile?: BookPdfExportProfile;
  includeCropMarks: boolean;
  execute: () => Promise<{
    pageCount: number;
    fallbackGlyphs?: BookPrintFallbackGlyphDto[];
    missingImages?: BookPrintMissingImageDto[];
  }>;
}

interface InternalPrintJobRecord {
  dto: BookPrintJobDto;
  dedupKey: string;
  finishedAtMs: number | null;
}

const MAX_RETAINED_JOBS = 200;
const COMPLETED_JOB_TTL_MS = 60 * 60 * 1000;
const DEFAULT_MAX_ACTIVE_JOBS = 8;

export class PrintJobQueueFullError extends Error {
  constructor() {
    super("当前印刷级 PDF 渲染排队已满，请稍后重试");
    this.name = "PrintJobQueueFullError";
  }
}

/**
 * Single-concurrency (`concurrency = 1`) in-process serial print job queue
 * protecting the 2C1G production container from OOM during CMYK vector PDF
 * rendering (ADR-0152 §6).
 */
export class PrintJobQueue {
  private readonly jobs = new Map<string, InternalPrintJobRecord>();
  private readonly activeByDedupKey = new Map<string, string>();
  private readonly maxActiveJobs: number;
  private tail: Promise<void> = Promise.resolve();

  constructor(options?: { maxActiveJobs?: number }) {
    this.maxActiveJobs = Math.max(
      1,
      options?.maxActiveJobs ?? DEFAULT_MAX_ACTIVE_JOBS,
    );
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [id, rec] of this.jobs) {
      if (
        rec.finishedAtMs !== null &&
        now - rec.finishedAtMs > COMPLETED_JOB_TTL_MS
      ) {
        this.jobs.delete(id);
      }
    }
    if (this.jobs.size <= MAX_RETAINED_JOBS) return;
    // Evict oldest finished jobs first
    const finished = Array.from(this.jobs.entries())
      .filter(([, rec]) => rec.finishedAtMs !== null)
      .sort((a, b) => (a[1].finishedAtMs ?? 0) - (b[1].finishedAtMs ?? 0));
    const excess = this.jobs.size - MAX_RETAINED_JOBS;
    for (let i = 0; i < Math.min(excess, finished.length); i += 1) {
      this.jobs.delete(finished[i][0]);
    }
  }

  enqueue(params: EnqueuePrintJobParams): BookPrintJobDto {
    this.pruneExpired();

    const profile: BookPdfExportProfile = params.profile ?? "print";
    const dedupKey = `${params.projectId}:${params.bookId}:${params.editionId}:${profile}:${params.includeCropMarks ? "1" : "0"}`;
    const existingId = this.activeByDedupKey.get(dedupKey);
    if (existingId) {
      const existing = this.jobs.get(existingId);
      if (
        existing &&
        (existing.dto.status === "queued" || existing.dto.status === "running")
      ) {
        return { ...existing.dto };
      }
      this.activeByDedupKey.delete(dedupKey);
    }

    if (this.activeByDedupKey.size >= this.maxActiveJobs) {
      throw new PrintJobQueueFullError();
    }

    const jobId = randomUUID();
    const nowIso = new Date().toISOString();
    const record: InternalPrintJobRecord = {
      dedupKey,
      finishedAtMs: null,
      dto: {
        jobId,
        projectId: params.projectId,
        bookId: params.bookId,
        editionId: params.editionId,
        profile,
        status: "queued",
        includeCropMarks: params.includeCropMarks,
        pageCount: null,
        errorMessage: null,
        createdAt: nowIso,
        startedAt: null,
        completedAt: null,
      },
    };
    this.jobs.set(jobId, record);
    this.activeByDedupKey.set(dedupKey, jobId);

    // Strictly serialize execution onto `this.tail` (concurrency = 1)
    const runTask = async (): Promise<void> => {
      const startedMs = Date.now();
      record.dto = {
        ...record.dto,
        status: "running",
        startedAt: new Date(startedMs).toISOString(),
      };
      console.info("[book:print] job started", {
        jobId,
        bookId: params.bookId,
        editionId: params.editionId,
        includeCropMarks: params.includeCropMarks,
      });
      try {
        const result = await params.execute();
        record.dto = {
          ...record.dto,
          status: "completed" satisfies BookPrintJobStatus,
          pageCount: result.pageCount,
          fallbackGlyphs:
            result.fallbackGlyphs && result.fallbackGlyphs.length > 0
              ? result.fallbackGlyphs
              : undefined,
          missingImages:
            result.missingImages && result.missingImages.length > 0
              ? result.missingImages
              : undefined,
          completedAt: new Date().toISOString(),
        };
        console.info("[book:print] job completed", {
          jobId,
          editionId: params.editionId,
          pageCount: result.pageCount,
          durationMs: Date.now() - startedMs,
        });
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : "印刷级 PDF 生成失败";
        console.error("[book:print] job failed", {
          jobId,
          editionId: params.editionId,
          durationMs: Date.now() - startedMs,
          error: message,
        });
        record.dto = {
          ...record.dto,
          status: "failed" satisfies BookPrintJobStatus,
          errorMessage: message,
          completedAt: new Date().toISOString(),
        };
      } finally {
        record.finishedAtMs = Date.now();
        if (this.activeByDedupKey.get(dedupKey) === jobId) {
          this.activeByDedupKey.delete(dedupKey);
        }
      }
    };

    this.tail = this.tail.then(runTask, runTask);
    return { ...record.dto };
  }

  getJob(scope: {
    projectId: string;
    bookId: string;
    editionId: string;
    jobId: string;
  }): BookPrintJobDto | null {
    this.pruneExpired();
    const rec = this.jobs.get(scope.jobId);
    if (!rec) return null;
    if (
      rec.dto.projectId !== scope.projectId ||
      rec.dto.bookId !== scope.bookId ||
      rec.dto.editionId !== scope.editionId
    ) {
      return null;
    }
    return { ...rec.dto };
  }

  /** Wait until all currently queued jobs finish (useful for tests & graceful shutdown). */
  async drain(): Promise<void> {
    await this.tail;
  }
}

export const defaultPrintJobQueue = new PrintJobQueue();

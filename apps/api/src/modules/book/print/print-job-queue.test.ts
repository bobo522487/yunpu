import { describe, expect, it } from "vitest";
import { PrintJobQueue, PrintJobQueueFullError } from "./print-job-queue";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("PrintJobQueue (ADR-0152 concurrency = 1)", () => {
  it("strictly serializes concurrent print jobs with max concurrency = 1", async () => {
    const queue = new PrintJobQueue();
    let activeCount = 0;
    let maxConcurrent = 0;
    const order: string[] = [];

    const d1 = createDeferred<{ pageCount: number }>();
    const d2 = createDeferred<{ pageCount: number }>();

    const job1 = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      includeCropMarks: false,
      execute: async () => {
        activeCount += 1;
        maxConcurrent = Math.max(maxConcurrent, activeCount);
        order.push("start-1");
        const res = await d1.promise;
        order.push("end-1");
        activeCount -= 1;
        return res;
      },
    });

    const job2 = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-2",
      includeCropMarks: true,
      execute: async () => {
        activeCount += 1;
        maxConcurrent = Math.max(maxConcurrent, activeCount);
        order.push("start-2");
        const res = await d2.promise;
        order.push("end-2");
        activeCount -= 1;
        return res;
      },
    });

    // Wait a microtask for job1 to enter running state
    await Promise.resolve();
    expect(
      queue.getJob({
        projectId: "proj-1",
        bookId: "book-1",
        editionId: "ed-1",
        jobId: job1.jobId,
      })?.status,
    ).toBe("running");
    expect(
      queue.getJob({
        projectId: "proj-1",
        bookId: "book-1",
        editionId: "ed-2",
        jobId: job2.jobId,
      })?.status,
    ).toBe("queued");

    d1.resolve({ pageCount: 24 });
    d2.resolve({ pageCount: 36 });
    await queue.drain();

    expect(maxConcurrent).toBe(1);
    expect(order).toEqual(["start-1", "end-1", "start-2", "end-2"]);

    const done1 = queue.getJob({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      jobId: job1.jobId,
    });
    const done2 = queue.getJob({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-2",
      jobId: job2.jobId,
    });
    expect(done1?.status).toBe("completed");
    expect(done1?.pageCount).toBe(24);
    expect(done2?.status).toBe("completed");
    expect(done2?.pageCount).toBe(36);
  });

  it("deduplicates identical in-flight jobs and allows re-enqueue after completion", async () => {
    const queue = new PrintJobQueue();
    let executions = 0;
    const d1 = createDeferred<{ pageCount: number }>();

    const first = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      includeCropMarks: false,
      execute: async () => {
        executions += 1;
        return d1.promise;
      },
    });

    const dup = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      includeCropMarks: false,
      execute: async () => {
        executions += 1;
        return { pageCount: 99 };
      },
    });

    expect(dup.jobId).toBe(first.jobId);

    d1.resolve({ pageCount: 12 });
    await queue.drain();
    expect(executions).toBe(1);

    const afterDone = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      includeCropMarks: false,
      execute: async () => {
        executions += 1;
        return { pageCount: 14 };
      },
    });

    expect(afterDone.jobId).not.toBe(first.jobId);
    await queue.drain();
    expect(executions).toBe(2);
  });

  it("isolates failures so subsequent queued jobs still run", async () => {
    const queue = new PrintJobQueue();

    const failing = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-fail",
      includeCropMarks: false,
      execute: async () => {
        throw new Error("字体缺失");
      },
    });

    const succeeding = queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-ok",
      includeCropMarks: false,
      execute: async () => ({ pageCount: 8 }),
    });

    await queue.drain();

    const failedRecord = queue.getJob({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-fail",
      jobId: failing.jobId,
    });
    expect(failedRecord?.status).toBe("failed");
    expect(failedRecord?.errorMessage).toBe("字体缺失");

    const okRecord = queue.getJob({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-ok",
      jobId: succeeding.jobId,
    });
    expect(okRecord?.status).toBe("completed");
    expect(okRecord?.pageCount).toBe(8);
  });

  it("enforces tenant/book/edition scoping on getJob", async () => {
    const queue = new PrintJobQueue();
    const job = queue.enqueue({
      projectId: "proj-a",
      bookId: "book-a",
      editionId: "ed-a",
      includeCropMarks: false,
      execute: async () => ({ pageCount: 4 }),
    });
    await queue.drain();

    expect(
      queue.getJob({
        projectId: "proj-b",
        bookId: "book-a",
        editionId: "ed-a",
        jobId: job.jobId,
      }),
    ).toBeNull();
    expect(
      queue.getJob({
        projectId: "proj-a",
        bookId: "book-b",
        editionId: "ed-a",
        jobId: job.jobId,
      }),
    ).toBeNull();
    expect(
      queue.getJob({
        projectId: "proj-a",
        bookId: "book-a",
        editionId: "ed-b",
        jobId: job.jobId,
      }),
    ).toBeNull();
  });

  it("rejects excess queued jobs when maxActiveJobs cap is reached", async () => {
    const queue = new PrintJobQueue({ maxActiveJobs: 2 });
    const d1 = createDeferred<{ pageCount: number }>();
    const d2 = createDeferred<{ pageCount: number }>();

    queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-1",
      includeCropMarks: false,
      execute: () => d1.promise,
    });
    queue.enqueue({
      projectId: "proj-1",
      bookId: "book-1",
      editionId: "ed-2",
      includeCropMarks: false,
      execute: () => d2.promise,
    });

    expect(() =>
      queue.enqueue({
        projectId: "proj-1",
        bookId: "book-1",
        editionId: "ed-3",
        includeCropMarks: false,
        execute: async () => ({ pageCount: 1 }),
      }),
    ).toThrow(PrintJobQueueFullError);

    d1.resolve({ pageCount: 2 });
    d2.resolve({ pageCount: 2 });
    await queue.drain();
  });

  it("exposes per-glyph fallback audit entries on completed print job records (ADR-0152 Slice C)", async () => {
    const queue = new PrintJobQueue();
    const job = queue.enqueue({
      projectId: "proj-audit",
      bookId: "book-audit",
      editionId: "ed-audit",
      includeCropMarks: false,
      execute: async () => ({
        pageCount: 10,
        fallbackGlyphs: [
          {
            char: "※",
            codePoint: "U+203B",
            requestedFont: "qijic",
            fallbackFont: "song",
            count: 3,
          },
        ],
      }),
    });
    await queue.drain();

    const completed = queue.getJob({
      projectId: "proj-audit",
      bookId: "book-audit",
      editionId: "ed-audit",
      jobId: job.jobId,
    });
    expect(completed?.status).toBe("completed");
    expect(completed?.fallbackGlyphs).toEqual([
      {
        char: "※",
        codePoint: "U+203B",
        requestedFont: "qijic",
        fallbackFont: "song",
        count: 3,
      },
    ]);
  });
});

import { gzipSync } from "node:zlib";
import { BOOK_DISPLAY_LIST_VERSION } from "@yunpu/book-engine";
import type { MemberRole, ProjectAction } from "@yunpu/shared";
import { describe, expect, it, vi } from "vitest";
import { evaluateProjectAction } from "../../access-helpers";
import type { TxDatabase } from "../../db/with-tenant-transaction";
import { AppError } from "../../lib/errors";
import {
  buildBookEditionPdfObjectKey,
  buildBookEditionPrintPdfObjectKey,
  createBookPrintJobForProject,
  downloadBookEditionPdfForProject,
  downloadBookEditionPrintPdfForProject,
  type EditionPdfActionRunner,
  type EditionPdfStore,
  getBookPrintJobForProject,
  type PdfRenderExecutor,
} from "./edition-pdf";
import { PrintJobQueue } from "./print/print-job-queue";
import type { BookEditionPdfMeta, BookRecord } from "./queries";

const PID = "11111111-1111-4111-8111-111111111111";
const BID = "22222222-2222-4222-8222-222222222222";
const EID = "33333333-3333-4333-8333-333333333333";

function encodedValidDisplayList(): string {
  const json = JSON.stringify({
    version: BOOK_DISPLAY_LIST_VERSION,
    trimWidthMm: 185,
    trimHeightMm: 290,
    pages: [
      { pageNo: 1, kind: "cover", ops: [{ op: "save" }, { op: "restore" }] },
    ],
  });
  return gzipSync(Buffer.from(json, "utf8")).toString("base64");
}

function makeHarness(role: MemberRole, publishedAt: string | null) {
  const objects = new Map<string, Uint8Array>();
  const meta: BookEditionPdfMeta = {
    id: EID,
    bookName: "清河张氏宗谱",
    volumeNo: "卷一",
    publishedAt,
    pdfObjectKey: null,
    printPdfObjectKey: null,
  };
  const storage = {
    getObject: vi.fn(async (key: string) => objects.get(key)),
    putObject: vi.fn(async (key: string, body: Uint8Array) => {
      objects.set(key, body);
    }),
  };
  const store: EditionPdfStore = {
    getBook: vi.fn(
      async () =>
        ({
          id: BID,
          bookName: "清河张氏宗谱",
          editor: "张明德",
        }) as BookRecord,
    ),
    getBookEdition: vi.fn(async () => ({ id: EID }) as never),
    getBookEditionPdfMeta: vi.fn(async () => ({ ...meta })),
    setBookEditionPdfObjectKey: vi.fn(
      async (_db, _p, _b, _e, objectKey: string | null) => {
        meta.pdfObjectKey = objectKey;
        return { id: EID } as never;
      },
    ),
    setBookEditionPrintPdfObjectKey: vi.fn(
      async (_db, _p, _b, _e, objectKey: string | null) => {
        meta.printPdfObjectKey = objectKey;
        return { id: EID } as never;
      },
    ),
  };
  const runAction: EditionPdfActionRunner = async (
    userId,
    projectId,
    action: ProjectAction,
    fn,
  ) => {
    if (!evaluateProjectAction({ deletedAt: null, role }, action)) {
      throw new AppError("FORBIDDEN", "无权执行此操作", 403);
    }
    return fn({
      db: {} as TxDatabase,
      userId,
      projectId,
      role,
      isOwner: role === "owner",
    });
  };
  const queue = new PrintJobQueue({ maxActiveJobs: 2 });
  const renderExecutor: PdfRenderExecutor = vi.fn(async () => ({
    pdfBuffer: Buffer.from("%PDF-1.6\nfake\n"),
    pageCount: 1,
    bleedAudit: {
      passed: true,
      maxDeltaMm: 0,
      limitMm: 0.5,
      metrics: [],
      failures: [],
    },
    fallbackGlyphs: [],
    missingImages: [],
    fontsUsed: [],
    boxSpec: {} as never,
  }));

  return { objects, meta, storage, store, runAction, queue, renderExecutor };
}

async function waitForJobDone(
  h: ReturnType<typeof makeHarness>,
  jobId: string,
) {
  for (let i = 0; i < 30; i += 1) {
    const job = await getBookPrintJobForProject({
      userId: "u1",
      projectId: PID,
      bookId: BID,
      editionId: EID,
      jobId,
      queue: h.queue,
      runAction: h.runAction,
    });
    if (job.status === "completed" || job.status === "failed") return job;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error("job timed out");
}

describe("BookEdition dual-track PDF lifecycle (edition-pdf.ts)", () => {
  it("allows editor/admin/owner to export and immediately download an unpublished digital PDF", async () => {
    for (const role of ["owner", "admin", "editor"] as const) {
      const h = makeHarness(role, null);
      const job = await createBookPrintJobForProject({
        userId: "u1",
        projectId: PID,
        bookId: BID,
        editionId: EID,
        input: {
          profile: "digital",
          includeCropMarks: false,
          displayListGzipBase64: encodedValidDisplayList(),
        },
        storage: h.storage,
        queue: h.queue,
        renderExecutor: h.renderExecutor,
        runAction: h.runAction,
        store: h.store,
      });

      const done = await waitForJobDone(h, job.jobId);
      expect(done.status).toBe("completed");
      expect(h.meta.pdfObjectKey).toBe(
        buildBookEditionPdfObjectKey(PID, BID, EID),
      );
      expect(h.meta.printPdfObjectKey).toBeNull();

      const downloaded = await downloadBookEditionPdfForProject({
        userId: "u1",
        projectId: PID,
        bookId: BID,
        editionId: EID,
        storage: h.storage,
        runAction: h.runAction,
        store: h.store,
      });
      expect(Buffer.from(downloaded.bytes).toString("utf8")).toContain(
        "%PDF-1.6",
      );
      expect(downloaded.fileName).toBe("清河张氏宗谱-卷一.pdf");
    }
  });

  it("blocks viewer from downloading unpublished digital PDF while allowing published ones", async () => {
    const unpublished = makeHarness("viewer", null);
    unpublished.meta.pdfObjectKey = buildBookEditionPdfObjectKey(PID, BID, EID);
    unpublished.objects.set(
      unpublished.meta.pdfObjectKey,
      new Uint8Array(Buffer.from("%PDF-1.6\n")),
    );

    await expect(
      downloadBookEditionPdfForProject({
        userId: "u-viewer",
        projectId: PID,
        bookId: BID,
        editionId: EID,
        storage: unpublished.storage,
        runAction: unpublished.runAction,
        store: unpublished.store,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });

    const published = makeHarness("viewer", "2026-12-23T00:00:00Z");
    published.meta.pdfObjectKey = buildBookEditionPdfObjectKey(PID, BID, EID);
    published.objects.set(
      published.meta.pdfObjectKey,
      new Uint8Array(Buffer.from("%PDF-1.6\nok")),
    );

    const res = await downloadBookEditionPdfForProject({
      userId: "u-viewer",
      projectId: PID,
      bookId: BID,
      editionId: EID,
      storage: published.storage,
      runAction: published.runAction,
      store: published.store,
    });
    expect(Buffer.from(res.bytes).toString("utf8")).toBe("%PDF-1.6\nok");
  });

  it("stores print-track jobs under printPdfObjectKey and downloads via print policy", async () => {
    const h = makeHarness("editor", null);
    const job = await createBookPrintJobForProject({
      userId: "u1",
      projectId: PID,
      bookId: BID,
      editionId: EID,
      input: {
        profile: "print",
        includeCropMarks: true,
        displayListGzipBase64: encodedValidDisplayList(),
      },
      storage: h.storage,
      queue: h.queue,
      renderExecutor: h.renderExecutor,
      runAction: h.runAction,
      store: h.store,
    });
    const done = await waitForJobDone(h, job.jobId);
    expect(done.status).toBe("completed");
    expect(h.meta.printPdfObjectKey).toBe(
      buildBookEditionPrintPdfObjectKey(PID, BID, EID),
    );

    const res = await downloadBookEditionPrintPdfForProject({
      userId: "u1",
      projectId: PID,
      bookId: BID,
      editionId: EID,
      storage: h.storage,
      runAction: h.runAction,
      store: h.store,
    });
    expect(res.fileName).toBe("清河张氏宗谱-卷一-印刷级.pdf");
  });

  it("rejects malformed DisplayList payloads via shared validateBookDisplayList", async () => {
    const h = makeHarness("editor", null);
    const bad = gzipSync(
      Buffer.from(
        JSON.stringify({
          version: BOOK_DISPLAY_LIST_VERSION,
          trimWidthMm: 185,
          trimHeightMm: 290,
          pages: [{ pageNo: 1, kind: "cover", ops: [{ op: "evil" }] }],
        }),
      ),
    ).toString("base64");

    await expect(
      createBookPrintJobForProject({
        userId: "u1",
        projectId: PID,
        bookId: BID,
        editionId: EID,
        input: {
          profile: "print",
          includeCropMarks: false,
          displayListGzipBase64: bad,
        },
        storage: h.storage,
        queue: h.queue,
        renderExecutor: h.renderExecutor,
        runAction: h.runAction,
        store: h.store,
      }),
    ).rejects.toMatchObject({ code: "VALIDATION", status: 400 });
  });
});

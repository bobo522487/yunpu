import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  withProjectAction: vi.fn(),
  lockBookForUpdate: vi.fn(),
  countBookEditions: vi.fn(),
  allocateNextBookEditionSeq: vi.fn(),
  unpublishOtherBookEditions: vi.fn(),
  insertBookEdition: vi.fn(),
  getBookEdition: vi.fn(),
  updateBookEdition: vi.fn(),
  getBook: vi.fn(),
  recordBookPublishedActivity: vi.fn(),
}));

vi.mock("../../access", () => ({
  withProjectAction: mocks.withProjectAction,
}));

vi.mock("./queries", () => ({
  allocateNextBookEditionSeq: mocks.allocateNextBookEditionSeq,
  cascadePruneBookSectionsInTx: vi.fn(),
  casUpdateBook: vi.fn(),
  countBookEditions: mocks.countBookEditions,
  deleteBook: vi.fn(),
  deleteBookEdition: vi.fn(),
  getBook: mocks.getBook,
  getBookEdition: mocks.getBookEdition,
  getBookEditionPdfMeta: vi.fn(),
  insertBook: vi.fn(),
  insertBookEdition: mocks.insertBookEdition,
  listBookEditions: vi.fn(),
  listBookEditionsWithPages: vi.fn(),
  listBooks: vi.fn(),
  lockBookForUpdate: mocks.lockBookForUpdate,
  setBookEditionPdfObjectKey: vi.fn(),
  setBookEditionPrintPdfObjectKey: vi.fn(),
  unpublishOtherBookEditions: mocks.unpublishOtherBookEditions,
  updateBookEdition: mocks.updateBookEdition,
  updateBookSeq: vi.fn(),
}));

vi.mock("../project/family-reminders", () => ({
  recordBookPublishedActivity: mocks.recordBookPublishedActivity,
}));

import {
  createBookEditionForProject,
  updateBookEditionForProject,
} from "./service";

describe("book service single-published edition transitions", () => {
  const fakeDb = {} as never;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.withProjectAction.mockImplementation(
      async (
        _userId: string,
        _projectId: string,
        _perm: string,
        fn: (ctx: { db: never }) => Promise<unknown>,
      ) => fn({ db: fakeDb }),
    );
  });

  it("publishes on create with row lock, unpublishes prior editions, and records activity without redundant getBook", async () => {
    mocks.lockBookForUpdate.mockResolvedValue({
      id: "book-1",
      bookName: "清河张氏宗谱",
    });
    mocks.countBookEditions.mockResolvedValue(2);
    mocks.allocateNextBookEditionSeq.mockResolvedValue(3);
    mocks.insertBookEdition.mockResolvedValue({
      id: "ed-3",
      editionSeq: 3,
      publishedAt: "2026-12-24T00:00:00.000Z",
    });

    const created = await createBookEditionForProject("u1", "p1", "book-1", {
      pageCount: 10,
      memberCount: 20,
      wordCount: 500,
      layoutSnapshot: {} as never,
      pages: [],
      publishToMobile: true,
    });

    expect(created.id).toBe("ed-3");
    expect(mocks.lockBookForUpdate).toHaveBeenCalledWith(
      fakeDb,
      "p1",
      "book-1",
    );
    expect(mocks.unpublishOtherBookEditions).toHaveBeenCalledWith(
      fakeDb,
      "p1",
      "book-1",
      undefined,
    );
    expect(mocks.recordBookPublishedActivity).toHaveBeenCalledWith(fakeDb, {
      projectId: "p1",
      bookId: "book-1",
      bookName: "清河张氏宗谱",
      editionId: "ed-3",
      actorUserId: "u1",
    });
    expect(mocks.getBook).not.toHaveBeenCalled();
  });

  it("publishes an existing draft atomically and skips duplicate activity when already published", async () => {
    mocks.lockBookForUpdate.mockResolvedValue({
      id: "book-1",
      bookName: "清河张氏宗谱",
    });
    mocks.getBookEdition.mockResolvedValue({
      id: "ed-2",
      publishedAt: null,
    });
    mocks.updateBookEdition.mockResolvedValue({
      id: "ed-2",
      publishedAt: "2026-12-24T00:00:00.000Z",
    });

    await updateBookEditionForProject("u1", "p1", "book-1", "ed-2", {
      publishToMobile: true,
    });

    expect(mocks.unpublishOtherBookEditions).toHaveBeenCalledWith(
      fakeDb,
      "p1",
      "book-1",
      "ed-2",
    );
    expect(mocks.recordBookPublishedActivity).toHaveBeenCalledTimes(1);
    expect(mocks.getBook).not.toHaveBeenCalled();

    // Already published -> no duplicate family activity
    vi.clearAllMocks();
    mocks.withProjectAction.mockImplementation(
      async (
        _userId: string,
        _projectId: string,
        _perm: string,
        fn: (ctx: { db: never }) => Promise<unknown>,
      ) => fn({ db: fakeDb }),
    );
    mocks.lockBookForUpdate.mockResolvedValue({
      id: "book-1",
      bookName: "清河张氏宗谱",
    });
    mocks.getBookEdition.mockResolvedValue({
      id: "ed-2",
      publishedAt: "2026-12-23T00:00:00.000Z",
    });
    mocks.updateBookEdition.mockResolvedValue({
      id: "ed-2",
      publishedAt: "2026-12-24T00:00:00.000Z",
    });

    await updateBookEditionForProject("u1", "p1", "book-1", "ed-2", {
      publishToMobile: true,
    });

    expect(mocks.recordBookPublishedActivity).not.toHaveBeenCalled();
  });

  it("unpublishes without acquiring book row lock or unpublishing other editions", async () => {
    mocks.updateBookEdition.mockResolvedValue({
      id: "ed-2",
      publishedAt: null,
    });

    const updated = await updateBookEditionForProject(
      "u1",
      "p1",
      "book-1",
      "ed-2",
      { publishToMobile: false },
    );

    expect(updated.publishedAt).toBeNull();
    expect(mocks.lockBookForUpdate).not.toHaveBeenCalled();
    expect(mocks.unpublishOtherBookEditions).not.toHaveBeenCalled();
    expect(mocks.recordBookPublishedActivity).not.toHaveBeenCalled();
  });
});

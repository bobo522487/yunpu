import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);

const {
  PDF_NOT_READY_MESSAGE,
  shouldAllowPdfMenu,
  buildBookEditionPdfUrl,
  getCachedPdfPath,
  openPublishedBookPdf,
} = require("../../apps/miniprogram/lib/book-pdf-preview.js") as {
  PDF_NOT_READY_MESSAGE: string;
  shouldAllowPdfMenu: (myRole?: string | null) => boolean;
  buildBookEditionPdfUrl: (
    apiBaseUrl: string,
    projectId: string,
    bookId: string,
    editionId: string,
  ) => string;
  getCachedPdfPath: (userDataPath: string, editionId: string) => string;
  openPublishedBookPdf: (params: {
    projectId: string;
    bookId: string;
    editionId: string;
    myRole?: string;
    onProgress?: (progress: number) => void;
    deps?: {
      wxApi?: Record<string, unknown>;
      apiBaseUrl?: string;
      getToken?: () => Promise<string>;
    };
  }) => Promise<{ filePath: string; fromCache: boolean }>;
};

const { buildBookCoverModel } =
  require("../../apps/miniprogram/lib/family-cover.js") as {
    buildBookCoverModel: (
      book: Record<string, unknown> | null | undefined,
      project?: Record<string, unknown> | null,
    ) => {
      style: string;
      isThreadBound: boolean;
      isThreadBinding: boolean;
      spineSide: string;
      title: string;
      subtitle: string;
      volumeNo: string;
      eyebrow: string;
      sealChars: string[];
    };
  };

describe("miniprogram book-pdf-preview", () => {
  it("gates wx.openDocument showMenu by project role", () => {
    expect(shouldAllowPdfMenu("owner")).toBe(true);
    expect(shouldAllowPdfMenu("admin")).toBe(true);
    expect(shouldAllowPdfMenu("editor")).toBe(true);
    expect(shouldAllowPdfMenu("viewer")).toBe(false);
    expect(shouldAllowPdfMenu("")).toBe(false);
    expect(shouldAllowPdfMenu(undefined)).toBe(false);
  });

  it("builds normalized edition PDF URLs and cache paths", () => {
    expect(
      buildBookEditionPdfUrl(
        "https://yunpu.t-plus.com.cn/",
        "proj_1",
        "book_1",
        "ed_1",
      ),
    ).toBe(
      "https://yunpu.t-plus.com.cn/api/v1/projects/proj_1/books/book_1/editions/ed_1/pdf",
    );
    expect(getCachedPdfPath("/wx/user/", "ed_123-abc")).toBe(
      "/wx/user/book-pdfs/ed_123-abc.pdf",
    );
    expect(getCachedPdfPath("", "ed_123")).toBe("");
  });

  it("opens immediately from local cache without network download", async () => {
    const openDocument = vi.fn(({ success }) => success());
    const downloadFile = vi.fn();
    const wxApi = {
      env: { USER_DATA_PATH: "/wx/user" },
      getFileSystemManager: () => ({
        accessSync: vi.fn(),
      }),
      openDocument,
      downloadFile,
    };

    const res = await openPublishedBookPdf({
      projectId: "p1",
      bookId: "b1",
      editionId: "e1",
      myRole: "viewer",
      deps: { wxApi, apiBaseUrl: "https://yunpu.t-plus.com.cn" },
    });

    expect(res).toEqual({
      filePath: "/wx/user/book-pdfs/e1.pdf",
      fromCache: true,
    });
    expect(downloadFile).not.toHaveBeenCalled();
    expect(openDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        filePath: "/wx/user/book-pdfs/e1.pdf",
        fileType: "pdf",
        showMenu: false,
      }),
    );
  });

  it("downloads with Bearer token, reports progress, caches, and opens with showMenu for editor", async () => {
    const progressValues: number[] = [];
    const saveFileSync = vi.fn();
    const mkdirSync = vi.fn();
    const openDocument = vi.fn(({ success }) => success());
    const downloadFile = vi.fn(({ url, header, success }) => {
      expect(url).toBe(
        "https://yunpu.t-plus.com.cn/api/v1/projects/p1/books/b1/editions/e2/pdf",
      );
      expect(header).toEqual({ Authorization: "Bearer test-token" });
      let progressCb: ((ev: { progress: number }) => void) | undefined;
      queueMicrotask(() => {
        progressCb?.({ progress: 42.4 });
        progressCb?.({ progress: 100 });
        success({ statusCode: 200, tempFilePath: "/tmp/e2.pdf" });
      });
      return {
        onProgressUpdate: (cb: (ev: { progress: number }) => void) => {
          progressCb = cb;
        },
      };
    });

    const wxApi = {
      env: { USER_DATA_PATH: "/wx/user" },
      getFileSystemManager: () => ({
        accessSync: vi.fn(() => {
          throw new Error("not found");
        }),
        mkdirSync,
        saveFileSync,
      }),
      downloadFile,
      openDocument,
    };

    const res = await openPublishedBookPdf({
      projectId: "p1",
      bookId: "b1",
      editionId: "e2",
      myRole: "editor",
      onProgress: (p) => progressValues.push(p),
      deps: {
        wxApi,
        apiBaseUrl: "https://yunpu.t-plus.com.cn",
        getToken: async () => "test-token",
      },
    });

    expect(res).toEqual({
      filePath: "/wx/user/book-pdfs/e2.pdf",
      fromCache: false,
    });
    expect(progressValues).toEqual([42, 100]);
    expect(mkdirSync).toHaveBeenCalledWith("/wx/user/book-pdfs", true);
    expect(saveFileSync).toHaveBeenCalledWith(
      "/tmp/e2.pdf",
      "/wx/user/book-pdfs/e2.pdf",
    );
    expect(openDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        filePath: "/wx/user/book-pdfs/e2.pdf",
        fileType: "pdf",
        showMenu: true,
      }),
    );
  });

  it("evicts oldest cached PDFs on storage full and falls back to tempFilePath if save still fails", async () => {
    const unlinked: string[] = [];
    const openDocument = vi.fn(({ success }) => success());
    const wxApi = {
      env: { USER_DATA_PATH: "/wx/user" },
      getFileSystemManager: () => ({
        accessSync: vi.fn((p: string) => {
          if (p.endsWith(".pdf")) throw new Error("miss");
        }),
        readdirSync: vi.fn(() => ["old1.pdf", "old2.pdf", "note.txt"]),
        statSync: vi.fn((p: string) => ({
          lastModifiedTime: p.includes("old2") ? 100 : 200,
        })),
        unlinkSync: vi.fn((p: string) => unlinked.push(p)),
        saveFileSync: vi.fn(() => {
          throw new Error("storage limit exceeded");
        }),
      }),
      downloadFile: vi.fn(({ success }) => {
        success({ statusCode: 200, tempFilePath: "/tmp/fallback.pdf" });
      }),
      openDocument,
    };

    const res = await openPublishedBookPdf({
      projectId: "p1",
      bookId: "b1",
      editionId: "e3",
      myRole: "owner",
      deps: {
        wxApi,
        apiBaseUrl: "https://yunpu.t-plus.com.cn",
        getToken: async () => "tok",
      },
    });

    expect(unlinked).toEqual([
      "/wx/user/book-pdfs/old2.pdf",
      "/wx/user/book-pdfs/old1.pdf",
    ]);
    expect(res).toEqual({
      filePath: "/tmp/fallback.pdf",
      fromCache: false,
    });
  });

  it("stops incremental LRU eviction as soon as saving succeeds", async () => {
    const unlinked: string[] = [];
    let saveAttempts = 0;
    const wxApi = {
      env: { USER_DATA_PATH: "/wx/user" },
      getFileSystemManager: () => ({
        accessSync: vi.fn((path: string) => {
          if (path.endsWith(".pdf")) throw new Error("miss");
        }),
        readdirSync: vi.fn(() => ["newer.pdf", "oldest.pdf"]),
        statSync: vi.fn((path: string) => ({
          lastModifiedTime: path.includes("oldest") ? 100 : 500,
        })),
        unlinkSync: vi.fn((path: string) => unlinked.push(path)),
        saveFileSync: vi.fn(() => {
          saveAttempts += 1;
          if (saveAttempts === 1) throw new Error("storage full");
        }),
      }),
      downloadFile: vi.fn(({ success }) => {
        success({ statusCode: 200, tempFilePath: "/tmp/e4.pdf" });
      }),
      openDocument: vi.fn(({ success }) => success()),
    };

    const res = await openPublishedBookPdf({
      projectId: "p1",
      bookId: "b1",
      editionId: "e4",
      myRole: "viewer",
      deps: {
        wxApi,
        apiBaseUrl: "https://yunpu.t-plus.com.cn",
        getToken: async () => "tok",
      },
    });

    expect(unlinked).toEqual(["/wx/user/book-pdfs/oldest.pdf"]);
    expect(res).toEqual({
      filePath: "/wx/user/book-pdfs/e4.pdf",
      fromCache: false,
    });
  });

  it("removes corrupted cached PDF and re-downloads automatically", async () => {
    const unlinked: string[] = [];
    let openCalls = 0;
    const openDocument = vi.fn(({ success, fail }) => {
      openCalls += 1;
      if (openCalls === 1) {
        fail({ errMsg: "openDocument:fail corrupted file" });
      } else {
        success();
      }
    });
    const downloadFile = vi.fn(({ success }) => {
      success({ statusCode: 200, tempFilePath: "/tmp/fresh.pdf" });
    });
    const wxApi = {
      env: { USER_DATA_PATH: "/wx/user" },
      getFileSystemManager: () => ({
        accessSync: vi.fn(),
        unlinkSync: vi.fn((path: string) => unlinked.push(path)),
        saveFileSync: vi.fn(),
      }),
      downloadFile,
      openDocument,
    };

    const res = await openPublishedBookPdf({
      projectId: "p1",
      bookId: "b1",
      editionId: "e5",
      myRole: "owner",
      deps: {
        wxApi,
        apiBaseUrl: "https://yunpu.t-plus.com.cn",
        getToken: async () => "tok",
      },
    });

    expect(unlinked).toEqual(["/wx/user/book-pdfs/e5.pdf"]);
    expect(downloadFile).toHaveBeenCalledTimes(1);
    expect(openCalls).toBe(2);
    expect(res).toEqual({
      filePath: "/wx/user/book-pdfs/e5.pdf",
      fromCache: false,
    });
  });

  it("maps HTTP 404 to PDF_NOT_READY and HTTP 401 to UNAUTHORIZED", async () => {
    const makeWx = (statusCode: number) => ({
      env: { USER_DATA_PATH: "" },
      downloadFile: vi.fn(({ success }) => success({ statusCode })),
      openDocument: vi.fn(),
    });

    await expect(
      openPublishedBookPdf({
        projectId: "p1",
        bookId: "b1",
        editionId: "e404",
        deps: {
          wxApi: makeWx(404),
          apiBaseUrl: "https://yunpu.t-plus.com.cn",
          getToken: async () => "tok",
        },
      }),
    ).rejects.toMatchObject({
      code: "PDF_NOT_READY",
      statusCode: 404,
      message: PDF_NOT_READY_MESSAGE,
    });

    await expect(
      openPublishedBookPdf({
        projectId: "p1",
        bookId: "b1",
        editionId: "e401",
        deps: {
          wxApi: makeWx(401),
          apiBaseUrl: "https://yunpu.t-plus.com.cn",
          getToken: async () => "tok",
        },
      }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      statusCode: 401,
    });
  });
});

describe("miniprogram buildBookCoverModel", () => {
  it("preserves per-book layoutConfig style and volumeNo", () => {
    const model = buildBookCoverModel(
      {
        bookName: "桐梓毛台陈氏宗谱",
        volumeNo: "第一卷",
        hallName: "聚兴堂",
        layoutConfig: {
          bindingStyle: "hardcover",
          readingDirection: "rtl",
          publishingMeta: {
            junwang: "颍川郡",
            coverSubtitle: "乙巳重修",
            pageTemplates: { cover: "cinnabar_gold" },
          },
        },
      },
      { name: "陈氏家族", surname: "陈" },
    );

    expect(model.style).toBe("cinnabar_gold");
    expect(model.isThreadBound).toBe(true);
    expect(model.isThreadBinding).toBe(false);
    expect(model.spineSide).toBe("right");
    expect(model.title).toBe("桐梓毛台陈氏宗谱");
    expect(model.subtitle).toBe("乙巳重修");
    expect(model.volumeNo).toBe("第一卷");
    expect(model.eyebrow).toBe("颍川郡 · 聚兴堂");
    expect(model.sealChars).toEqual(["聚", "兴", "堂", "印"]);
  });

  it("promotes volumeNo into subtitle when coverSubtitle is empty", () => {
    const model = buildBookCoverModel(
      {
        bookName: "清河张氏宗谱",
        volumeNo: "全卷",
        layoutConfig: { coverTemplate: "modern" },
      },
      { name: "张氏家族", hallName: "百忍堂", surname: "张" },
    );

    expect(model.style).toBe("modern");
    expect(model.isThreadBound).toBe(false);
    expect(model.subtitle).toBe("全卷");
    expect(model.volumeNo).toBe("");
    expect(model.eyebrow).toBe("百忍堂");
  });
});

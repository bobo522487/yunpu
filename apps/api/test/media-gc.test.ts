import { AppError } from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import { parseGcArgs } from "../../../scripts/gc-media";
import {
  assertValidImageMagicBytes,
  buildMediaResponseHeaders,
  detectImageExtension,
  downloadMediaWithAdapter,
  readBoundedBody,
  resolveDeclaredImageType,
  uploadMediaWithAdapter,
} from "../src/modules/media/core";
import {
  collectReferencedProjectMediaKeys,
  runMediaReconciliationGc,
  toProjectMediaObjectKey,
} from "../src/modules/project/media-gc";
import { createInMemoryObjectStorageAdapter } from "../src/storage";

describe("project media magic-byte & header guards", () => {
  test("detectImageExtension identifies PNG, JPEG, WEBP, GIF87a, GIF89a", () => {
    expect(
      detectImageExtension(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      ),
    ).toBe("png");
    expect(detectImageExtension(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(
      "jpg",
    );
    expect(
      detectImageExtension(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42,
          0x50,
        ]),
      ),
    ).toBe("webp");
    expect(
      detectImageExtension(new TextEncoder().encode("GIF87a\x01\x00")),
    ).toBe("gif");
    expect(
      detectImageExtension(new TextEncoder().encode("GIF89a\x01\x00")),
    ).toBe("gif");
  });

  test("detectImageExtension rejects non-images and truncated headers", () => {
    expect(
      detectImageExtension(new TextEncoder().encode("<svg onload=alert(1)>")),
    ).toBeNull();
    expect(
      detectImageExtension(new TextEncoder().encode("<html>hi</html>")),
    ).toBeNull();
    expect(
      detectImageExtension(new Uint8Array([0x89, 0x50, 0x4e, 0x47])),
    ).toBeNull();
    expect(
      detectImageExtension(
        new Uint8Array([
          0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x41, 0x56, 0x49,
          0x20,
        ]),
      ),
    ).toBeNull();
  });

  test("assertValidImageMagicBytes rejects spoofed payloads and mismatched signatures with 400 VALIDATION", () => {
    const { ext } = resolveDeclaredImageType("image/png; charset=utf-8");
    expect(ext).toBe("png");

    try {
      assertValidImageMagicBytes(
        new TextEncoder().encode("<script>alert(1)</script>"),
        "png",
      );
      expect.unreachable("should throw AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("VALIDATION");
      expect((error as AppError).status).toBe(400);
    }

    try {
      assertValidImageMagicBytes(
        new Uint8Array([0xff, 0xd8, 0xff, 0xe0]),
        "png",
      );
      expect.unreachable("should throw AppError");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("VALIDATION");
      expect((error as AppError).status).toBe(400);
    }
  });

  test("buildMediaResponseHeaders sets X-Content-Type-Options: nosniff and anti-sniffing CSP", () => {
    const headers = buildMediaResponseHeaders(
      "01900000-0000-7000-8000-000000000001.webp",
    );
    expect(headers["content-type"]).toBe("image/webp");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["content-security-policy"]).toBe(
      "default-src 'none'; sandbox",
    );
    expect(headers["content-disposition"]).toBe(
      'inline; filename="01900000-0000-7000-8000-000000000001.webp"',
    );
  });

  test("readBoundedBody returns missing_body, exceeded, or exact bytes", async () => {
    const empty = await readBoundedBody(
      new Request("http://localhost/upload", { method: "POST" }),
      16,
    );
    expect(empty).toEqual({ ok: false, reason: "missing_body" });

    const ok = await readBoundedBody(
      new Request("http://localhost/upload", {
        method: "POST",
        body: new Uint8Array([10, 20, 30]),
      }),
      16,
    );
    expect(ok).toEqual({ ok: true, body: new Uint8Array([10, 20, 30]) });

    const exceeded = await readBoundedBody(
      new Request("http://localhost/upload", {
        method: "POST",
        body: new Uint8Array(20),
      }),
      16,
    );
    expect(exceeded).toEqual({ ok: false, reason: "exceeded" });
  });
});

describe("media reconciliation GC", () => {
  test("toProjectMediaObjectKey normalizes bare keys and URL paths", () => {
    expect(toProjectMediaObjectKey("proj-1", "abc.png")).toBe(
      "projects/proj-1/abc.png",
    );
    expect(toProjectMediaObjectKey("proj-1", "projects/proj-1/abc.png")).toBe(
      "projects/proj-1/abc.png",
    );
    expect(
      toProjectMediaObjectKey(
        "proj-1",
        "/api/v1/projects/proj-1/media/abc.png",
      ),
    ).toBe("projects/proj-1/abc.png");
    expect(toProjectMediaObjectKey("proj-1", "   ")).toBeNull();
  });

  test("runMediaReconciliationGc respects grace period, active references, and dry-run", async () => {
    const now = new Date("2026-11-27T12:00:00.000Z");
    const storage = createInMemoryObjectStorageAdapter([
      {
        key: "projects/p1/active-old.png",
        lastModified: new Date("2026-11-20T00:00:00.000Z"),
      },
      {
        key: "projects/p1/orphan-within-grace.png",
        lastModified: new Date("2026-11-27T11:30:00.000Z"),
      },
      {
        key: "projects/p1/orphan-no-mtime.png",
      },
      {
        key: "projects/p1/orphan-expired.jpg",
        lastModified: new Date("2026-11-25T00:00:00.000Z"),
      },
    ]);
    const referenced = new Set(["projects/p1/active-old.png"]);

    const dryReport = await runMediaReconciliationGc({
      prefix: "projects/",
      gracePeriodMs: 2 * 3_600_000,
      now,
      dryRun: true,
      storage,
      listReferencedKeys: async () => referenced,
    });

    expect(dryReport).toEqual({
      prefix: "projects/",
      dryRun: true,
      gracePeriodMs: 2 * 3_600_000,
      scannedCount: 4,
      referencedCount: 1,
      activeCount: 1,
      withinGraceCount: 2,
      orphanCandidateKeys: ["projects/p1/orphan-expired.jpg"],
      deletedKeys: [],
    });
    expect(storage.objects.has("projects/p1/orphan-expired.jpg")).toBe(true);

    const liveReport = await runMediaReconciliationGc({
      prefix: "projects/",
      gracePeriodMs: 2 * 3_600_000,
      now,
      dryRun: false,
      storage,
      listReferencedKeys: async () => referenced,
    });

    expect(liveReport.deletedKeys).toEqual(["projects/p1/orphan-expired.jpg"]);
    expect(storage.objects.has("projects/p1/orphan-expired.jpg")).toBe(false);
    expect(storage.objects.has("projects/p1/active-old.png")).toBe(true);
  });

  test("runMediaReconciliationGc rejects unsafe prefix or negative gracePeriodMs", async () => {
    const storage = createInMemoryObjectStorageAdapter();

    await expect(
      runMediaReconciliationGc({
        prefix: "media/",
        gracePeriodMs: 0,
        dryRun: true,
        storage,
        listReferencedKeys: async () => new Set(),
      }),
    ).rejects.toThrow(/projects\//);

    await expect(
      runMediaReconciliationGc({
        prefix: "projects/",
        gracePeriodMs: -1,
        dryRun: true,
        storage,
        listReferencedKeys: async () => new Set(),
      }),
    ).rejects.toThrow(/non-negative/);
  });

  test("parseGcArgs parses --dry-run, --grace-hours, --grace-ms, and validates inputs", () => {
    const parsed = parseGcArgs([
      "--dry-run",
      "--grace-hours",
      "48",
      "--prefix",
      "projects/abc/",
      "--env",
      "test",
    ]);
    expect(parsed).toEqual({
      dryRun: true,
      gracePeriodMs: 48 * 3_600_000,
      prefix: "projects/abc/",
      env: "test",
      now: undefined,
      help: false,
    });

    expect(() => parseGcArgs(["--prefix", "other/"])).toThrow(/projects\//);
    expect(() => parseGcArgs(["--grace-hours", "-5"])).toThrow(
      /invalid grace hours/,
    );
  });
});

describe("media storage adapter seam (ADR-0019 prefix isolation & truncation)", () => {
  const validPng = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
  ]);

  test("isolates projects/ and article-assets/ namespaces via in-memory adapter", async () => {
    const storage = createInMemoryObjectStorageAdapter();

    const projRes = await uploadMediaWithAdapter({
      namespace: "projects",
      projectId: "proj-1",
      request: new Request("http://localhost/media", {
        method: "POST",
        headers: { "content-type": "image/png" },
        body: validPng,
      }),
      storage,
      generateId: () => "id-1",
    });
    expect(projRes).toMatchObject({
      ok: true,
      key: "id-1.png",
      url: "/api/v1/projects/proj-1/media/id-1.png",
      objectKey: "projects/proj-1/id-1.png",
      mimeType: "image/png",
      sizeBytes: validPng.byteLength,
    });
    expect(storage.objects.has("projects/proj-1/id-1.png")).toBe(true);

    const artRes = await uploadMediaWithAdapter({
      namespace: "article-assets",
      projectId: "proj-1",
      request: new Request("http://localhost/article-assets", {
        method: "POST",
        headers: { "content-type": "image/png" },
        body: validPng,
      }),
      storage,
      generateId: () => "id-2",
    });
    expect(artRes).toMatchObject({
      ok: true,
      key: "id-2.png",
      url: "/api/v1/projects/proj-1/article-assets/id-2.png",
      objectKey: "article-assets/proj-1/id-2.png",
      mimeType: "image/png",
      sizeBytes: validPng.byteLength,
    });
    expect(storage.objects.has("article-assets/proj-1/id-2.png")).toBe(true);

    const listedProjects = await storage.listObjects("projects/");
    expect(listedProjects.map((o) => o.key)).toEqual([
      "projects/proj-1/id-1.png",
    ]);

    const downloaded = await downloadMediaWithAdapter({
      namespace: "article-assets",
      projectId: "proj-1",
      fileName: "id-2.png",
      storage,
    });
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers.get("x-content-type-options")).toBe("nosniff");
  });

  test("returns exceeded when payload exceeds maxBytes without touching storage", async () => {
    const storage = createInMemoryObjectStorageAdapter();
    const res = await uploadMediaWithAdapter({
      namespace: "projects",
      projectId: "proj-1",
      request: new Request("http://localhost/media", {
        method: "POST",
        headers: { "content-type": "image/png" },
        body: validPng,
      }),
      storage,
      maxBytes: 4,
    });
    expect(res).toEqual({ ok: false, exceeded: true });
    expect(storage.objects.size).toBe(0);
  });
});

describe("media_asset GC reference collection", () => {
  test("collectReferencedProjectMediaKeys merges avatar_asset_id, icon_key, and media_asset object_key", () => {
    const keys = collectReferencedProjectMediaKeys([
      { projectId: "proj-1", mediaKey: "avatar.png" },
      { projectId: "proj-1", mediaKey: "projects/proj-1/asset-1.webp" },
      {
        projectId: "proj-2",
        mediaKey: "/api/v1/projects/proj-2/media/icon.jpg",
      },
      { projectId: "proj-1", mediaKey: "   " },
    ]);
    expect(keys).toEqual(
      new Set([
        "projects/proj-1/avatar.png",
        "projects/proj-1/asset-1.webp",
        "projects/proj-2/icon.jpg",
      ]),
    );
  });
});

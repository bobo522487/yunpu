import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AppError } from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import { stageCensusAvatarObject } from "../src/modules/census/mp-service";
import { createInMemoryObjectStorageAdapter } from "../src/storage";

const samplePng = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01,
]);

describe("census avatar staging rollback via ObjectStorageAdapter", () => {
  test("keeps uploaded object when DB persistence succeeds without deduplication", async () => {
    const storage = createInMemoryObjectStorageAdapter();
    const objectKey = "projects/p1/census-new.png";

    const record = await stageCensusAvatarObject({
      objectKey,
      bytes: samplePng,
      mimeType: "image/png",
      storage,
      persistRecord: async () => ({
        id: "asset-1",
        object_key: objectKey,
        mime_type: "image/png",
        size_bytes: samplePng.byteLength,
        deduplicated: false,
      }),
    });

    expect(record.id).toBe("asset-1");
    expect(storage.objects.has(objectKey)).toBe(true);
    expect(await storage.getObject(objectKey)).toEqual(samplePng);
  });

  test("rolls back uploaded object when DB persistence throws", async () => {
    const storage = createInMemoryObjectStorageAdapter();
    const objectKey = "projects/p1/census-db-fail.png";

    await expect(
      stageCensusAvatarObject({
        objectKey,
        bytes: samplePng,
        mimeType: "image/png",
        storage,
        persistRecord: async () => {
          expect(storage.objects.has(objectKey)).toBe(true);
          throw new Error("DB_WRITE_FAILED");
        },
      }),
    ).rejects.toThrow("DB_WRITE_FAILED");

    expect(storage.objects.has(objectKey)).toBe(false);
  });

  test("rolls back uploaded object and throws 404 NOT_FOUND when project is missing", async () => {
    const storage = createInMemoryObjectStorageAdapter();
    const objectKey = "projects/p1/census-missing-project.png";

    await expect(
      stageCensusAvatarObject({
        objectKey,
        bytes: samplePng,
        mimeType: "image/png",
        storage,
        persistRecord: async () => undefined,
      }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
      status: 404,
    });
    expect(storage.objects.has(objectKey)).toBe(false);
  });

  test("deletes newly uploaded duplicate object when DB deduplicates to an existing key", async () => {
    const existingKey = "projects/p1/census-existing.png";
    const newKey = "projects/p1/census-duplicate.png";
    const storage = createInMemoryObjectStorageAdapter([
      { key: existingKey, body: samplePng, contentType: "image/png" },
    ]);

    const record = await stageCensusAvatarObject({
      objectKey: newKey,
      bytes: samplePng,
      mimeType: "image/png",
      storage,
      persistRecord: async () => ({
        id: "asset-existing",
        object_key: existingKey,
        mime_type: "image/png",
        size_bytes: samplePng.byteLength,
        deduplicated: true,
      }),
    });

    expect(record.deduplicated).toBe(true);
    expect(record.object_key).toBe(existingKey);
    expect(storage.objects.has(existingKey)).toBe(true);
    expect(storage.objects.has(newKey)).toBe(false);
  });
});

describe("ObjectStorageAdapter seam boundary guard", () => {
  test("legacy MediaStorageAdapter bridge is removed and media-boundary.test.ts has zero storage spies", () => {
    const legacyBridge = resolve(
      process.cwd(),
      "apps/api/src/modules/media/storage-adapter.ts",
    );
    expect(existsSync(legacyBridge)).toBe(false);

    const mediaBoundarySrc = readFileSync(
      resolve(process.cwd(), "apps/api/test/media-boundary.test.ts"),
      "utf8",
    );
    expect(mediaBoundarySrc).not.toMatch(/vi\.spyOn\(\s*storage/);
    expect(new AppError("NOT_FOUND", "ok", 404).status).toBe(404);
  });
});

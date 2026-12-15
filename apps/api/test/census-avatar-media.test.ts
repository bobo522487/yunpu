import { AppError } from "@yunpu/shared";
import { describe, expect, test } from "vitest";
import {
  buildCensusStagingObjectKey,
  collectActiveCensusStagingMediaKeys,
  DEFAULT_CENSUS_STAGING_RETENTION_MS,
  decodeAndValidateCensusAvatar,
  extractHouseholdAvatarMediaIds,
  extractMediaFileNameFromObjectKey,
  isCensusSubmissionRetainingStagingMedia,
  MAX_CENSUS_AVATAR_BYTES,
} from "../src/modules/census/avatar-media";
import {
  signMpCensusToken,
  verifyMpCensusToken,
} from "../src/modules/census/submission-codec";
import { runMediaReconciliationGc } from "../src/modules/project/media-gc";
import { createInMemoryObjectStorageAdapter } from "../src/storage";

const VALID_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);
const VALID_JPEG_BYTES = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
]);

describe("census avatar upload auth, format & size validation (Issue #207)", () => {
  test("mpToken session signing and verification guards avatar upload/preview auth", () => {
    const signed = signMpCensusToken("openid-avatar-user-1", {
      secret: "test-census-secret-32bytes-minimum!!",
      nowMs: 1_700_000_000_000,
    });
    expect(
      verifyMpCensusToken(signed.mpToken, {
        secret: "test-census-secret-32bytes-minimum!!",
        nowMs: 1_700_000_010_000,
      }),
    ).toMatchObject({ openid: "openid-avatar-user-1" });

    // Tampered token rejected
    expect(
      verifyMpCensusToken(`${signed.mpToken}tampered`, {
        secret: "test-census-secret-32bytes-minimum!!",
        nowMs: 1_700_000_010_000,
      }),
    ).toBeNull();

    // Expired token rejected
    expect(
      verifyMpCensusToken(signed.mpToken, {
        secret: "test-census-secret-32bytes-minimum!!",
        nowMs: 1_700_000_000_000 + 25 * 3_600_000,
      }),
    ).toBeNull();
  });

  test("decodeAndValidateCensusAvatar accepts valid PNG/JPEG (raw base64 & data URL) and computes sha256", () => {
    const pngBase64 = Buffer.from(VALID_PNG_BYTES).toString("base64");
    const pngRes = decodeAndValidateCensusAvatar({
      contentType: "image/png",
      dataBase64: pngBase64,
    });
    expect(pngRes.ext).toBe("png");
    expect(pngRes.mimeType).toBe("image/png");
    expect(pngRes.sizeBytes).toBe(VALID_PNG_BYTES.byteLength);
    expect(pngRes.sha256).toMatch(/^[a-f0-9]{64}$/);

    const jpegDataUrl = `data:image/jpeg;base64,${Buffer.from(VALID_JPEG_BYTES).toString("base64")}`;
    const jpgRes = decodeAndValidateCensusAvatar({
      contentType: "image/jpeg",
      dataBase64: jpegDataUrl,
    });
    expect(jpgRes.ext).toBe("jpg");
    expect(jpgRes.mimeType).toBe("image/jpeg");
    expect(jpgRes.sizeBytes).toBe(VALID_JPEG_BYTES.byteLength);
  });

  test("decodeAndValidateCensusAvatar rejects unsupported MIME, spoofed magic bytes, and invalid base64", () => {
    const pngBase64 = Buffer.from(VALID_PNG_BYTES).toString("base64");

    // Unsupported MIME (SVG)
    expect(() =>
      decodeAndValidateCensusAvatar({
        contentType: "image/svg+xml",
        dataBase64: Buffer.from("<svg></svg>").toString("base64"),
      }),
    ).toThrow(AppError);

    // Declared PNG but JPEG bytes (spoofed)
    try {
      decodeAndValidateCensusAvatar({
        contentType: "image/png",
        dataBase64: Buffer.from(VALID_JPEG_BYTES).toString("base64"),
      });
      expect.unreachable("should reject mismatched magic bytes");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("VALIDATION");
      expect((error as AppError).status).toBe(400);
    }

    // Corrupted base64 string
    try {
      decodeAndValidateCensusAvatar({
        contentType: "image/png",
        dataBase64: "%%%not-valid-base64%%%",
      });
      expect.unreachable("should reject invalid base64");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("VALIDATION");
      expect((error as AppError).status).toBe(400);
    }

    // Oversize payload returns 413 PAYLOAD_TOO_LARGE
    expect(MAX_CENSUS_AVATAR_BYTES).toBe(2 * 1024 * 1024);
    try {
      decodeAndValidateCensusAvatar({
        contentType: "image/png",
        dataBase64: pngBase64,
        maxBytes: 4,
      });
      expect.unreachable("should reject oversize payload");
    } catch (error) {
      expect(error).toBeInstanceOf(AppError);
      expect((error as AppError).code).toBe("VALIDATION");
      expect((error as AppError).status).toBe(413);
    }
  });

  test("staging object key builder and preview filename extractor isolate project paths", () => {
    const built = buildCensusStagingObjectKey("proj-1", "uuid-123", "jpg");
    expect(built).toEqual({
      fileName: "census-uuid-123.jpg",
      objectKey: "projects/proj-1/census-uuid-123.jpg",
    });
    expect(
      extractMediaFileNameFromObjectKey("proj-1", built.objectKey),
    ).toBe("census-uuid-123.jpg");
    expect(
      extractMediaFileNameFromObjectKey("proj-2", built.objectKey),
    ).toBeNull();
    expect(
      extractMediaFileNameFromObjectKey("proj-1", "projects/proj-1/sub/a.jpg"),
    ).toBeNull();
  });
});

describe("census staging avatar lifecycle & media GC reconciliation (Issue #207)", () => {
  const now = new Date("2026-12-11T12:00:00.000Z");
  const nowMs = now.getTime();
  const fiveDaysAgo = new Date(nowMs - 5 * 24 * 3_600_000);
  const fortyDaysAgo = new Date(nowMs - 40 * 24 * 3_600_000);

  test("extractHouseholdAvatarMediaIds collects mainPerson, spouse, and children avatar IDs", () => {
    const ids = extractHouseholdAvatarMediaIds({
      mainPerson: { displayName: "张三", avatarMediaId: "a-main" },
      spouse: { displayName: "李四", avatarMediaId: "a-spouse" },
      children: [
        { displayName: "张小一", avatarMediaId: "a-child-1" },
        { displayName: "张小二", avatarMediaId: null },
      ],
    });
    expect(ids).toEqual(["a-main", "a-spouse", "a-child-1"]);
  });

  test("isCensusSubmissionRetainingStagingMedia keeps only non-expired pending submissions", () => {
    expect(
      isCensusSubmissionRetainingStagingMedia(
        { status: "pending", updatedAt: fiveDaysAgo },
        { nowMs, retentionMs: DEFAULT_CENSUS_STAGING_RETENTION_MS },
      ),
    ).toBe(true);

    // Expired pending (> 30 days)
    expect(
      isCensusSubmissionRetainingStagingMedia(
        { status: "pending", updatedAt: fortyDaysAgo },
        { nowMs, retentionMs: DEFAULT_CENSUS_STAGING_RETENTION_MS },
      ),
    ).toBe(false);

    // Rejected, withdrawn, approved are not retained as staging
    expect(
      isCensusSubmissionRetainingStagingMedia(
        { status: "rejected", updatedAt: fiveDaysAgo },
        { nowMs },
      ),
    ).toBe(false);
    expect(
      isCensusSubmissionRetainingStagingMedia(
        { status: "withdrawn", updatedAt: fiveDaysAgo },
        { nowMs },
      ),
    ).toBe(false);
    expect(
      isCensusSubmissionRetainingStagingMedia(
        { status: "approved", updatedAt: fiveDaysAgo },
        { nowMs },
      ),
    ).toBe(false);
  });

  test("runMediaReconciliationGc protects active pending staging avatars and reclaims rejected, withdrawn, and expired ones", async () => {
    const submissions = [
      {
        projectId: "p1",
        status: "pending" as const,
        updatedAt: fiveDaysAgo,
        householdPayload: {
          mainPerson: { avatarMediaId: "asset-pending-active" },
        },
      },
      {
        projectId: "p1",
        status: "rejected" as const,
        updatedAt: fiveDaysAgo,
        householdPayload: {
          mainPerson: { avatarMediaId: "asset-rejected" },
        },
      },
      {
        projectId: "p1",
        status: "withdrawn" as const,
        updatedAt: fiveDaysAgo,
        householdPayload: {
          mainPerson: { avatarMediaId: "asset-withdrawn" },
        },
      },
      {
        projectId: "p1",
        status: "pending" as const,
        updatedAt: fortyDaysAgo,
        householdPayload: {
          mainPerson: { avatarMediaId: "asset-pending-expired" },
        },
      },
      {
        projectId: "p1",
        status: "approved" as const,
        updatedAt: fiveDaysAgo,
        householdPayload: {
          mainPerson: { avatarMediaId: "asset-approved-linked" },
        },
      },
    ];

    const assets = [
      {
        id: "asset-pending-active",
        projectId: "p1",
        objectKey: "projects/p1/census-pending-active.jpg",
      },
      {
        id: "asset-rejected",
        projectId: "p1",
        objectKey: "projects/p1/census-rejected.jpg",
      },
      {
        id: "asset-withdrawn",
        projectId: "p1",
        objectKey: "projects/p1/census-withdrawn.jpg",
      },
      {
        id: "asset-pending-expired",
        projectId: "p1",
        objectKey: "projects/p1/census-pending-expired.jpg",
      },
      {
        id: "asset-approved-linked",
        projectId: "p1",
        objectKey: "projects/p1/census-approved-linked.jpg",
      },
    ];

    const activeStagingKeys = collectActiveCensusStagingMediaKeys(
      submissions,
      assets,
      { nowMs },
    );
    expect(activeStagingKeys).toEqual(
      new Set(["projects/p1/census-pending-active.jpg"]),
    );

    // Approved avatar is permanently referenced via media_link in DB
    const allReferencedKeys = new Set<string>([
      ...activeStagingKeys,
      "projects/p1/census-approved-linked.jpg",
    ]);

    const storage = createInMemoryObjectStorageAdapter([
      {
        key: "projects/p1/census-pending-active.jpg",
        lastModified: fiveDaysAgo,
      },
      {
        key: "projects/p1/census-approved-linked.jpg",
        lastModified: fiveDaysAgo,
      },
      {
        key: "projects/p1/census-rejected.jpg",
        lastModified: fiveDaysAgo,
      },
      {
        key: "projects/p1/census-withdrawn.jpg",
        lastModified: fiveDaysAgo,
      },
      {
        key: "projects/p1/census-pending-expired.jpg",
        lastModified: fortyDaysAgo,
      },
      {
        key: "projects/p1/census-unsubmitted-orphan.jpg",
        lastModified: fiveDaysAgo,
      },
    ]);
    const report = await runMediaReconciliationGc({
      prefix: "projects/",
      gracePeriodMs: 24 * 3_600_000,
      now,
      dryRun: false,
      storage,
      listReferencedKeys: async () => allReferencedKeys,
    });

    expect(report.activeCount).toBe(2);
    expect(report.deletedKeys).toEqual([
      "projects/p1/census-rejected.jpg",
      "projects/p1/census-withdrawn.jpg",
      "projects/p1/census-pending-expired.jpg",
      "projects/p1/census-unsubmitted-orphan.jpg",
    ]);
    expect([...storage.objects.keys()].sort()).toEqual([
      "projects/p1/census-approved-linked.jpg",
      "projects/p1/census-pending-active.jpg",
    ]);
  });
});

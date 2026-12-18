import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { config } from "../../apps/api/src/config";
import { runMediaReconciliationGc } from "../../apps/api/src/modules/project/media-gc";
import {
  defaultObjectStorage,
  deleteObjects,
  getObject,
  initStorage,
  listObjects,
  putObject,
} from "../../apps/api/src/storage";
import { queryAllReferencedMediaKeys } from "../../scripts/gc-media";
import {
  createProject,
  createTenantCleanupTracker,
  request,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "../auth/fixtures";
import { call, createPerson, seedOwnerProject } from "./fixtures/helpers";

const VALID_IMAGE_SAMPLES = [
  {
    label: "PNG",
    contentType: "image/png",
    ext: "png",
    bytes: new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]),
  },
  {
    label: "JPEG",
    contentType: "image/jpeg",
    ext: "jpg",
    bytes: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]),
  },
  {
    label: "WEBP",
    contentType: "image/webp",
    ext: "webp",
    bytes: new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x18, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
      0x56, 0x50, 0x38, 0x20,
    ]),
  },
  {
    label: "GIF",
    contentType: "image/gif",
    ext: "gif",
    bytes: new TextEncoder().encode("GIF89a\x01\x00\x01\x00\x00\x00\x00;"),
  },
] as const;

describe("project media magic-byte guard, nosniff headers & reconciliation GC", () => {
  const uploadedKeysToCleanup: string[] = [];
  const cleanupTracker = createTenantCleanupTracker();

  beforeAll(async () => {
    const env = config();
    await initStorage({
      endpoint: env.S3_ENDPOINT,
      bucket: env.S3_BUCKET,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
      region: env.S3_REGION,
    });
  });

  afterAll(async () => {
    if (uploadedKeysToCleanup.length > 0) {
      await deleteObjects(uploadedKeysToCleanup).catch(() => {});
    }
    await cleanupTracker.cleanup();
  });

  test("rejects spoofed Content-Type payloads and signature mismatches with 400 VALIDATION without storing to S3", async () => {
    const email = cleanupTracker.trackEmail(uniqueEmail("media-spoof"));
    const owner = await signUp(email);
    expect(owner.response.status).toBe(201);

    const projectRes = await createProject(owner.cookie, "media-spoof-proj");
    const projectId = cleanupTracker.trackProject(
      (projectRes.data?.project as { id: string }).id,
    );

    // 1. Spoofed Content-Type: image/png with HTML/SVG body
    for (const payload of [
      "<html><script>alert(1)</script></html>",
      "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>",
      "plain-text-not-an-image",
    ]) {
      const res = await request(`/api/v1/projects/${projectId}/media`, {
        method: "POST",
        headers: {
          cookie: owner.cookie,
          "content-type": "image/png",
        },
        body: payload,
      });
      expect(res.status).toBe(400);
      const json = (await res.json()) as { ok: boolean; code: string };
      expect(json.ok).toBe(false);
      expect(json.code).toBe("VALIDATION");
    }

    // 2. Signature mismatch: JPEG bytes declared as image/png
    const jpegAsPng = await request(`/api/v1/projects/${projectId}/media`, {
      method: "POST",
      headers: {
        cookie: owner.cookie,
        "content-type": "image/png",
      },
      body: VALID_IMAGE_SAMPLES[1].bytes,
    });
    expect(jpegAsPng.status).toBe(400);
    const mismatchJson = (await jpegAsPng.json()) as {
      ok: boolean;
      code: string;
    };
    expect(mismatchJson.ok).toBe(false);
    expect(mismatchJson.code).toBe("VALIDATION");

    // 3. Ensure no object was written to S3 for any rejected upload
    const stored = await listObjects(`projects/${projectId}/`);
    expect(stored).toEqual([]);
  });

  test("accepts valid PNG/JPEG/WEBP/GIF uploads and serves downloads with nosniff and sandbox headers", async () => {
    const { cookie, projectId } = await seedOwnerProject("media-valid");
    cleanupTracker.trackProject(projectId);

    for (const sample of VALID_IMAGE_SAMPLES) {
      const upload = await request(`/api/v1/projects/${projectId}/media`, {
        method: "POST",
        headers: {
          cookie,
          "content-type": sample.contentType,
        },
        body: sample.bytes,
      });
      expect(upload.status, sample.label).toBe(201);
      const uploadJson = (await upload.json()) as {
        ok: boolean;
        data: { key: string; url: string };
      };
      expect(uploadJson.ok).toBe(true);
      expect(uploadJson.data.key.endsWith(`.${sample.ext}`)).toBe(true);
      uploadedKeysToCleanup.push(
        `projects/${projectId}/${uploadJson.data.key}`,
      );

      const download = await request(uploadJson.data.url, {
        headers: { cookie },
      });
      expect(download.status, sample.label).toBe(200);
      expect(download.headers.get("content-type")).toBe(sample.contentType);
      expect(download.headers.get("x-content-type-options")).toBe("nosniff");
      expect(download.headers.get("content-security-policy")).toBe(
        "default-src 'none'; sandbox",
      );
      expect(download.headers.get("content-disposition")).toBe(
        `inline; filename="${uploadJson.data.key}"`,
      );
      const downloadedBytes = new Uint8Array(await download.arrayBuffer());
      expect(Array.from(downloadedBytes)).toEqual(Array.from(sample.bytes));
    }
  });

  test("reconciliation GC only deletes unreferenced S3 objects past grace period against real PostgreSQL and S3", async () => {
    const { cookie, projectId } = await seedOwnerProject("media-gc");
    cleanupTracker.trackProject(projectId);

    const uploadImage = async (
      sample: (typeof VALID_IMAGE_SAMPLES)[number],
    ): Promise<{ key: string; assetId: string }> => {
      const res = await request(`/api/v1/projects/${projectId}/media`, {
        method: "POST",
        headers: {
          cookie,
          "content-type": sample.contentType,
        },
        body: sample.bytes,
      });
      expect(res.status).toBe(201);
      const json = (await res.json()) as {
        data: { key: string; asset: { id: string } };
      };
      uploadedKeysToCleanup.push(`projects/${projectId}/${json.data.key}`);
      return { key: json.data.key, assetId: json.data.asset.id };
    };

    // Upload referenced portrait and project icon through the API; write the
    // unreferenced orphan objects straight to storage so no media_asset row
    // protects them (an API upload is always recorded in media_asset).
    const { key: referencedKey, assetId: referencedAssetId } =
      await uploadImage(VALID_IMAGE_SAMPLES[0]);
    const { key: projectIconKey } = await uploadImage(VALID_IMAGE_SAMPLES[3]);
    const prefix = `projects/${projectId}/`;
    const orphanOldKey = `orphan-old-${Date.now()}.png`;
    await putObject(
      `${prefix}${orphanOldKey}`,
      VALID_IMAGE_SAMPLES[1].bytes,
      VALID_IMAGE_SAMPLES[1].contentType,
    );
    uploadedKeysToCleanup.push(`${prefix}${orphanOldKey}`);

    // Attach referencedKey to a person in PostgreSQL via /media-links (ADR-0041 §4; no person.version increment)
    const personRes = await createPerson(cookie, projectId, {
      displayName: "有像先祖",
    });
    expect(personRes.status).toBe(201);
    const personId = (personRes.data?.person as { id: string }).id;
    const linkRes = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: referencedAssetId,
          targetType: "person",
          targetId: personId,
          role: "avatar",
        }),
      },
    );
    expect(linkRes.status).toBe(201);
    expect(linkRes.data?.avatar).toEqual({
      avatarKey: referencedKey,
      avatarAssetId: referencedAssetId,
    });
    const personAfterLink = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect((personAfterLink.data?.person as { version: number }).version).toBe(
      1,
    );

    // Attach projectIconKey to project in PostgreSQL
    const projectGetRes = await call(`/api/v1/projects/${projectId}`, cookie);
    expect(projectGetRes.status).toBe(200);
    const currentProject = projectGetRes.data?.project as {
      version: number;
    };
    const patchProjectRes = await call(
      `/api/v1/projects/${projectId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          iconKey: projectIconKey,
          version: currentProject.version,
        }),
      },
    );
    expect(patchProjectRes.status).toBe(200);
    const patchedProject = patchProjectRes.data?.project as {
      iconKey: string | null;
    };
    expect(patchedProject.iconKey).toBe(projectIconKey);

    // Wait > 1.2s so S3 LastModified (1s granularity) separates old vs fresh uploads
    await new Promise((resolve) => setTimeout(resolve, 1200));
    const orphanFreshKey = `orphan-fresh-${Date.now()}.png`;
    await putObject(
      `${prefix}${orphanFreshKey}`,
      VALID_IMAGE_SAMPLES[2].bytes,
      VALID_IMAGE_SAMPLES[2].contentType,
    );
    uploadedKeysToCleanup.push(`${prefix}${orphanFreshKey}`);

    const listed = await listObjects(prefix);
    const byKey = new Map(listed.map((item) => [item.key, item]));
    const oldMtime = byKey.get(`${prefix}${orphanOldKey}`)?.lastModified;
    const freshMtime = byKey.get(`${prefix}${orphanFreshKey}`)?.lastModified;
    expect(oldMtime).toBeInstanceOf(Date);
    expect(freshMtime).toBeInstanceOf(Date);
    if (!oldMtime || !freshMtime) {
      throw new Error("expected LastModified on S3 objects");
    }

    const adminDbUrl = process.env.MIGRATE_DATABASE_URL ?? "";
    expect(adminDbUrl).toBeTruthy();

    // Non-BYPASSRLS role must be rejected to prevent silent empty-set deletion
    const appDbUrl = process.env.DATABASE_URL ?? "";
    await expect(queryAllReferencedMediaKeys(appDbUrl)).rejects.toThrow(
      /BYPASSRLS/i,
    );

    const gracePeriodMs = 60_000;
    const oldMs = oldMtime.getTime();
    const freshMs = freshMtime.getTime();

    if (freshMs > oldMs) {
      const effectiveNow = new Date(oldMs + gracePeriodMs);
      // 1. Dry-run reports candidate without deleting
      const dryRunReport = await runMediaReconciliationGc({
        prefix,
        gracePeriodMs,
        now: effectiveNow,
        dryRun: true,
        storage: defaultObjectStorage,
        listReferencedKeys: () => queryAllReferencedMediaKeys(adminDbUrl),
      });
      expect(dryRunReport.deletedKeys).toEqual([]);
      expect(dryRunReport.orphanCandidateKeys).toEqual([
        `${prefix}${orphanOldKey}`,
      ]);
      expect(dryRunReport.activeCount).toBe(2);
      expect(dryRunReport.withinGraceCount).toBe(1);
      expect(await getObject(`${prefix}${orphanOldKey}`)).toBeDefined();

      // 2. Real GC deletes only orphanOld, preserving referencedKey, projectIconKey, and orphanFresh
      const liveReport = await runMediaReconciliationGc({
        prefix,
        gracePeriodMs,
        now: effectiveNow,
        dryRun: false,
        storage: defaultObjectStorage,
        listReferencedKeys: () => queryAllReferencedMediaKeys(adminDbUrl),
      });
      expect(liveReport.deletedKeys).toEqual([`${prefix}${orphanOldKey}`]);
      expect(await getObject(`${prefix}${orphanOldKey}`)).toBeUndefined();
      expect(await getObject(`${prefix}${referencedKey}`)).toBeDefined();
      expect(await getObject(`${prefix}${projectIconKey}`)).toBeDefined();
      expect(await getObject(`${prefix}${orphanFreshKey}`)).toBeDefined();
    } else {
      // Fallback if S3 clock rounded both to the exact same second: still verify
      // grace-period exclusion vs expired deletion against real DB + S3.
      const withinGrace = await runMediaReconciliationGc({
        prefix,
        gracePeriodMs,
        now: new Date(oldMs + 1000),
        dryRun: false,
        storage: defaultObjectStorage,
        listReferencedKeys: () => queryAllReferencedMediaKeys(adminDbUrl),
      });
      expect(withinGrace.deletedKeys).toEqual([]);
      expect(withinGrace.withinGraceCount).toBe(2);

      const expired = await runMediaReconciliationGc({
        prefix,
        gracePeriodMs,
        now: new Date(freshMs + gracePeriodMs),
        dryRun: false,
        storage: defaultObjectStorage,
        listReferencedKeys: () => queryAllReferencedMediaKeys(adminDbUrl),
      });
      expect(expired.deletedKeys.sort()).toEqual(
        [`${prefix}${orphanFreshKey}`, `${prefix}${orphanOldKey}`].sort(),
      );
      expect(await getObject(`${prefix}${referencedKey}`)).toBeDefined();
      expect(await getObject(`${prefix}${projectIconKey}`)).toBeDefined();
    }
  });

  test("POST and DELETE /media-links syncs person avatar without incrementing person.version (ADR-0041 §4)", async () => {
    const { cookie, projectId } = await seedOwnerProject("media-avatar-sync");

    const sample = VALID_IMAGE_SAMPLES[0];
    const upload = await request(`/api/v1/projects/${projectId}/media`, {
      method: "POST",
      headers: {
        cookie,
        "content-type": sample.contentType,
      },
      body: sample.bytes,
    });
    expect(upload.status).toBe(201);
    const uploadJson = (await upload.json()) as {
      data: { key: string; asset: { id: string } };
    };
    uploadedKeysToCleanup.push(`projects/${projectId}/${uploadJson.data.key}`);

    const created = await createPerson(cookie, projectId, {
      displayName: "肖像解耦先祖",
    });
    expect(created.status).toBe(201);
    const personId = (created.data?.person as { id: string }).id;

    const linked = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: uploadJson.data.asset.id,
          targetType: "person",
          targetId: personId,
          role: "avatar",
        }),
      },
    );
    expect(linked.status).toBe(201);
    expect(linked.data?.avatar).toEqual({
      avatarKey: uploadJson.data.key,
      avatarAssetId: uploadJson.data.asset.id,
    });
    const linkId = (linked.data?.link as { id: string }).id;

    const afterLink = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect((afterLink.data?.person as { version: number }).version).toBe(1);
    expect(
      (afterLink.data?.person as { avatarKey: string | null }).avatarKey,
    ).toBe(uploadJson.data.key);
    expect(
      (afterLink.data?.person as { avatarAssetId: string | null })
        .avatarAssetId,
    ).toBe(uploadJson.data.asset.id);

    const unlinked = await call(
      `/api/v1/projects/${projectId}/media-links/${linkId}`,
      cookie,
      { method: "DELETE" },
    );
    expect(unlinked.status).toBe(200);
    expect(unlinked.data?.avatar).toEqual({
      avatarKey: null,
      avatarAssetId: null,
    });

    const afterUnlink = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect((afterUnlink.data?.person as { version: number }).version).toBe(1);
    expect(
      (afterUnlink.data?.person as { avatarKey: string | null }).avatarKey,
    ).toBeNull();
    expect(
      (afterUnlink.data?.person as { avatarAssetId: string | null })
        .avatarAssetId,
    ).toBeNull();

    // Negative checks: unknown extra fields fail validation (400) and non-existent targetId returns 404
    const extraField = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: uploadJson.data.asset.id,
          targetType: "person",
          targetId: personId,
          role: "avatar",
          avatarKey: "forbidden-extra.png",
        }),
      },
    );
    expect(extraField.status).toBe(400);

    const missingTarget = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: uploadJson.data.asset.id,
          targetType: "person",
          targetId: "01950000-0000-7000-8000-000000000999",
          role: "avatar",
        }),
      },
    );
    expect(missingTarget.status).toBe(404);

    // Article asset cannot be linked as person avatar (400 VALIDATION)
    const articleUpload = await request(
      `/api/v1/projects/${projectId}/article-assets`,
      {
        method: "POST",
        headers: {
          cookie,
          "content-type": VALID_IMAGE_SAMPLES[1].contentType,
        },
        body: VALID_IMAGE_SAMPLES[1].bytes,
      },
    );
    expect(articleUpload.status).toBe(201);
    const articleAsset = (
      (await articleUpload.json()) as {
        data: { key: string; asset: { id: string; objectKey: string } };
      }
    ).data.asset;
    uploadedKeysToCleanup.push(articleAsset.objectKey);

    const crossNamespaceRes = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: articleAsset.id,
          targetType: "person",
          targetId: personId,
          role: "avatar",
        }),
      },
    );
    expect(crossNamespaceRes.status).toBe(400);

    // Deleting media_asset clears avatar_asset_id via FK ON DELETE SET NULL and leaves zero dangling avatarKey
    const relinked = await call(
      `/api/v1/projects/${projectId}/media-links`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: uploadJson.data.asset.id,
          targetType: "person",
          targetId: personId,
          role: "avatar",
        }),
      },
    );
    expect(relinked.status).toBe(201);

    await withAdminDb(async (client) => {
      await client.query(
        `DELETE FROM public.media_asset WHERE project_id = $1::uuid AND id = $2::uuid`,
        [projectId, uploadJson.data.asset.id],
      );
    });

    const afterAssetDelete = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
    );
    expect(afterAssetDelete.status).toBe(200);
    expect(afterAssetDelete.data?.person).toMatchObject({
      avatarAssetId: null,
      avatarKey: null,
    });
  });
});

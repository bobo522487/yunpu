import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { config } from "../../apps/api/src/config";
import { downloadProjectMedia } from "../../apps/api/src/modules/media/service";
import {
  deleteObjects,
  initStorage,
  putObject,
} from "../../apps/api/src/storage";
import {
  createProject,
  createTenantCleanupTracker,
  request,
  signUp,
  uniqueEmail,
  withAdminDb,
} from "../auth/fixtures";
import { addMember } from "../fixtures/members";
import { call, createPerson } from "../genealogy/fixtures/helpers";

const VALID_PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]);

describe("ADR-0116 viewer visibility RLS & media download guard", () => {
  const cleanupTracker = createTenantCleanupTracker();
  const uploadedKeysToCleanup: string[] = [];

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

  async function seedOwnerAndViewer(prefix: string) {
    const owner = await signUp(cleanupTracker.trackEmail(uniqueEmail(prefix)));
    expect(owner.response.status).toBe(201);
    const created = await createProject(owner.cookie, `${prefix}-家族`);
    const projectId = cleanupTracker.trackProject(
      (created.data?.project as { id: string }).id,
    );
    const viewerEmail = cleanupTracker.trackEmail(
      uniqueEmail(`${prefix}-viewer`),
    );
    const viewer = await addMember(projectId, viewerEmail, "viewer");
    const editorEmail = cleanupTracker.trackEmail(
      uniqueEmail(`${prefix}-editor`),
    );
    const editor = await addMember(projectId, editorEmail, "editor");
    return {
      ownerId: (owner.json.data as { user: { id: string } }).user.id,
      ownerCookie: owner.cookie,
      editor,
      viewer,
      projectId,
    };
  }

  test("hides editors-only articles and revisions from viewer at DB RLS and HTTP layers", async () => {
    const { ownerCookie, editor, viewer, projectId } =
      await seedOwnerAndViewer("rls-article");

    const editorsArticleRes = await call(
      `/api/v1/projects/${projectId}/articles`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "编委内参谱文",
          docType: "custom",
          status: "draft",
          privacy: "editors",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "仅所有者与编辑者可见" }],
              },
            ],
          },
        }),
      },
    );
    expect(editorsArticleRes.status).toBe(201);
    const editorsArticleId = (editorsArticleRes.data?.article as { id: string })
      .id;

    const revRes = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}/revisions`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({ summary: "内参修订" }),
      },
    );
    expect(revRes.status).toBe(201);

    const clanArticleRes = await call(
      `/api/v1/projects/${projectId}/articles`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "公开宗亲谱文",
          docType: "preface",
          status: "approved",
          privacy: "clan",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "全族成员可见" }],
              },
            ],
          },
        }),
      },
    );
    expect(clanArticleRes.status).toBe(201);
    const clanArticleId = (clanArticleRes.data?.article as { id: string }).id;

    // Owner sees both articles and the editors-only revision
    const ownerList = await call(
      `/api/v1/projects/${projectId}/articles`,
      ownerCookie,
    );
    expect(ownerList.status).toBe(200);
    expect(
      (ownerList.data?.articles as { id: string }[]).map((a) => a.id),
    ).toEqual(expect.arrayContaining([editorsArticleId, clanArticleId]));

    const ownerRevs = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}/revisions`,
      ownerCookie,
    );
    expect(ownerRevs.status).toBe(200);
    expect(ownerRevs.data?.revisions).toHaveLength(1);

    // Editor also sees editors-only article and its revision
    const editorGetEditors = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}`,
      editor.cookie,
    );
    expect(editorGetEditors.status).toBe(200);
    const editorRevs = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}/revisions`,
      editor.cookie,
    );
    expect(editorRevs.status).toBe(200);
    expect(editorRevs.data?.revisions).toHaveLength(1);

    // Viewer only sees clan article; direct read and revision list of editors article return 404
    const viewerList = await call(
      `/api/v1/projects/${projectId}/articles`,
      viewer.cookie,
    );
    expect(viewerList.status).toBe(200);
    expect(
      (viewerList.data?.articles as { id: string }[]).map((a) => a.id),
    ).toEqual([clanArticleId]);

    const viewerGetEditors = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}`,
      viewer.cookie,
    );
    expect(viewerGetEditors.status).toBe(404);

    const viewerGetEditorsRevs = await call(
      `/api/v1/projects/${projectId}/articles/${editorsArticleId}/revisions`,
      viewer.cookie,
    );
    expect(viewerGetEditorsRevs.status).toBe(404);

    // Direct PostgreSQL RLS check under genealogy_app role as viewer
    const directDbCounts = await withAdminDb(async (client) => {
      await client.query("BEGIN READ ONLY; SET LOCAL ROLE genealogy_app");
      try {
        await client.query("SELECT set_config('app.user_id', $1, true)", [
          viewer.userId,
        ]);
        const articleCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM public.article WHERE id = $1::uuid`,
          [editorsArticleId],
        );
        const revCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM public.article_revision WHERE article_id = $1::uuid`,
          [editorsArticleId],
        );
        return {
          articles: Number(articleCount.rows[0]?.count ?? -1),
          revisions: Number(revCount.rows[0]?.count ?? -1),
        };
      } finally {
        await client.query("ROLLBACK");
      }
    });
    expect(directDbCounts).toEqual({ articles: 0, revisions: 0 });
  });

  test("blocks viewer single-book, editions, and qr-code reads until an edition is published", async () => {
    const { ownerCookie, editor, viewer, projectId } =
      await seedOwnerAndViewer("rls-book");

    const layout = {
      bindingStyle: "thread",
      lineageStyle: "euler",
      paperSize: "thread_185x290",
      borderStyle: "double",
      fontFamily: "song",
      density: "standard",
      fishtailStyle: "black",
      showHallName: true,
      showHeaderName: true,
      pageNumberStyle: "chinese",
    };
    const sections = {
      preface: {
        code: "preface",
        label: "卷首",
        hint: "",
        collapsed: false,
        items: [],
      },
      body: {
        code: "body",
        label: "正文",
        hint: "",
        collapsed: false,
        items: [],
      },
      lineage: {
        code: "lineage",
        label: "世系",
        hint: "",
        collapsed: false,
        items: [],
      },
      appendix: {
        code: "appendix",
        label: "卷末",
        hint: "",
        collapsed: false,
        items: [],
      },
    };

    const createBookRes = await call(
      `/api/v1/projects/${projectId}/books`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          bookName: "私密修谱草稿",
          headerName: "私密修谱草稿",
          hallName: "清河堂",
          volumeNo: "卷一",
          editor: "编委会",
          compilationDate: "2026-12-18",
          sections,
          layoutConfig: layout,
          seq: 0,
        }),
      },
    );
    expect(createBookRes.status).toBe(201);
    const bookId = (createBookRes.data?.book as { id: string }).id;

    const editionPayload = {
      pageCount: 1,
      memberCount: 1,
      wordCount: 10,
      layoutSnapshot: layout,
      pages: [
        {
          pageNo: 1,
          type: "cover",
          sectionCode: "cover",
          headerTitle: "私密修谱草稿",
          eyebrowTitle: "封面",
          hallName: "清河堂",
          title: "封面",
        },
      ],
    };

    const ed1Res = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions`,
      ownerCookie,
      { method: "POST", body: JSON.stringify(editionPayload) },
    );
    expect(ed1Res.status).toBe(201);
    const ed1Id = (ed1Res.data?.edition as { id: string }).id;

    const ed2Res = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions`,
      ownerCookie,
      { method: "POST", body: JSON.stringify(editionPayload) },
    );
    expect(ed2Res.status).toBe(201);
    const ed2Id = (ed2Res.data?.edition as { id: string }).id;

    // Before publishing: editor sees draft book, editions (list & detail), and qr-code (200);
    // viewer gets empty list and 404 on single book, editions (list & detail), and qr-code
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}`,
          editor.cookie,
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/editions`,
          editor.cookie,
        )
      ).status,
    ).toBe(200);
    const editorDetailBefore = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions/${ed1Id}`,
      editor.cookie,
    );
    expect(editorDetailBefore.status).toBe(200);
    expect(
      (editorDetailBefore.data?.edition as { pages: unknown[] }).pages,
    ).toHaveLength(1);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/qrcode`,
          editor.cookie,
        )
      ).status,
    ).toBe(200);

    const listBefore = await call(
      `/api/v1/projects/${projectId}/books`,
      viewer.cookie,
    );
    expect(listBefore.status).toBe(200);
    expect(listBefore.data?.books).toEqual([]);

    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}`,
          viewer.cookie,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/editions`,
          viewer.cookie,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/editions/${ed1Id}`,
          viewer.cookie,
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/qrcode`,
          viewer.cookie,
        )
      ).status,
    ).toBe(404);

    // Publish edition 1 only
    const publishRes = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions/${ed1Id}`,
      ownerCookie,
      { method: "PATCH", body: JSON.stringify({ publishToMobile: true }) },
    );
    expect(publishRes.status).toBe(200);

    // After publishing edition 1: viewer sees book, only published edition 1, and qr-code 200
    const getAfter = await call(
      `/api/v1/projects/${projectId}/books/${bookId}`,
      viewer.cookie,
    );
    expect(getAfter.status).toBe(200);

    const editionsAfter = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions`,
      viewer.cookie,
    );
    expect(editionsAfter.status).toBe(200);
    expect(
      (editionsAfter.data?.editions as { id: string }[]).map((e) => e.id),
    ).toEqual([ed1Id]);
    expect(
      "pages" in
        ((editionsAfter.data?.editions as Record<string, unknown>[])[0] ?? {}),
    ).toBe(false);

    const viewerPublishedDetail = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/editions/${ed1Id}`,
      viewer.cookie,
    );
    expect(viewerPublishedDetail.status).toBe(200);
    expect(
      (viewerPublishedDetail.data?.edition as { pages: unknown[] }).pages,
    ).toHaveLength(1);
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/books/${bookId}/editions/${ed2Id}`,
          viewer.cookie,
        )
      ).status,
    ).toBe(404);

    const qrAfter = await call(
      `/api/v1/projects/${projectId}/books/${bookId}/qrcode`,
      viewer.cookie,
    );
    expect(qrAfter.status).toBe(200);
  });

  test("guards editors_only media_asset/media_link and census-* staging objects from viewer downloads while keeping legacy unregistered compatibility", async () => {
    const { ownerId, ownerCookie, editor, viewer, projectId } =
      await seedOwnerAndViewer("rls-media");

    const linRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          name: "长房世系",
          surname: "张",
          seq: 0,
        }),
      },
    );
    expect(linRes.status).toBe(201);
    const lineageId = (linRes.data?.lineage as { id: string }).id;
    expect(lineageId).toBeTruthy();

    const personRes = await createPerson(ownerCookie, projectId, {
      lineageId,
      surname: "张",
      displayName: "张仲景",
      sex: "male",
      isLiving: false,
    });
    expect(personRes.status).toBe(201);
    const personId = (personRes.data?.person as { id: string }).id;

    // 1. Registered editors_only asset linked to person + registered clan asset
    const privateFile = `${randomUUID()}.png`;
    const privateKey = `projects/${projectId}/${privateFile}`;
    await putObject(privateKey, VALID_PNG, "image/png");
    uploadedKeysToCleanup.push(privateKey);

    const clanFile = `${randomUUID()}.png`;
    const clanKey = `projects/${projectId}/${clanFile}`;
    await putObject(clanKey, VALID_PNG, "image/png");
    uploadedKeysToCleanup.push(clanKey);

    const [privateAssetId, clanAssetId] = await withAdminDb(async (client) => {
      const insertAssetSql = `
        INSERT INTO public.media_asset
          (project_id, namespace, object_key, mime_type, size_bytes, sha256, title, visibility)
        VALUES
          ($1::uuid, 'projects', $2, 'image/png', $3, $4, $5, $6)
        RETURNING id
      `;
      const pRow = await client.query<{ id: string }>(insertAssetSql, [
        projectId,
        privateKey,
        VALID_PNG.byteLength,
        randomUUID().replaceAll("-", "").padEnd(64, "0"),
        "编委私密媒体",
        "editors_only",
      ]);
      const cRow = await client.query<{ id: string }>(insertAssetSql, [
        projectId,
        clanKey,
        VALID_PNG.byteLength,
        randomUUID().replaceAll("-", "").padEnd(64, "1"),
        "宗亲公开媒体",
        "clan",
      ]);
      return [pRow.rows[0].id, cRow.rows[0].id] as const;
    });

    const linkPrivate = await call(
      `/api/v1/projects/${projectId}/media-links`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: privateAssetId,
          targetType: "person",
          targetId: personId,
          role: "gallery",
          sortOrder: 0,
        }),
      },
    );
    expect(linkPrivate.status).toBe(201);

    const linkClan = await call(
      `/api/v1/projects/${projectId}/media-links`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: clanAssetId,
          targetType: "person",
          targetId: personId,
          role: "gallery",
          sortOrder: 1,
        }),
      },
    );
    expect(linkClan.status).toBe(201);

    // Viewer media link list omits editors_only asset; owner sees both
    const ownerPersonMedia = await call(
      `/api/v1/projects/${projectId}/persons/${personId}/media`,
      ownerCookie,
    );
    expect(ownerPersonMedia.status).toBe(200);
    expect(ownerPersonMedia.data?.items).toHaveLength(2);

    const viewerPersonMedia = await call(
      `/api/v1/projects/${projectId}/persons/${personId}/media`,
      viewer.cookie,
    );
    expect(viewerPersonMedia.status).toBe(200);
    expect(
      (
        viewerPersonMedia.data?.items as Array<{
          link: { assetId: string };
          asset: { id: string };
        }>
      ).map((item) => item.asset.id),
    ).toEqual([clanAssetId]);

    // editors_only asset linked as person avatar: owner/editor see avatarKey/avatarAssetId, viewer sees null on person & subgraph (ADR-0119)
    const linkAvatar = await call(
      `/api/v1/projects/${projectId}/media-links`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          assetId: privateAssetId,
          targetType: "person",
          targetId: personId,
          role: "avatar",
        }),
      },
    );
    expect(linkAvatar.status).toBe(201);

    const ownerPersonGet = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      ownerCookie,
    );
    expect(ownerPersonGet.status).toBe(200);
    expect(ownerPersonGet.data?.person).toMatchObject({
      avatarAssetId: privateAssetId,
      avatarKey: privateFile,
    });

    const editorPersonGet = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      editor.cookie,
    );
    expect(editorPersonGet.status).toBe(200);
    expect(editorPersonGet.data?.person).toMatchObject({
      avatarAssetId: privateAssetId,
      avatarKey: privateFile,
    });

    const viewerPersonGet = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      viewer.cookie,
    );
    expect(viewerPersonGet.status).toBe(200);
    expect(viewerPersonGet.data?.person).toMatchObject({
      avatarAssetId: null,
      avatarKey: null,
    });

    const viewerPersonsList = await call(
      `/api/v1/projects/${projectId}/persons?lineageId=${lineageId}`,
      viewer.cookie,
    );
    expect(viewerPersonsList.status).toBe(200);
    expect(
      (
        viewerPersonsList.data?.persons as Array<{
          id: string;
          avatarAssetId: string | null;
          avatarKey: string | null;
        }>
      ).find((p) => p.id === personId),
    ).toMatchObject({ avatarAssetId: null, avatarKey: null });

    const viewerSubgraph = await call(
      `/api/v1/projects/${projectId}/subgraph?rootPersonId=${personId}`,
      viewer.cookie,
    );
    expect(viewerSubgraph.status).toBe(200);
    expect(
      (
        viewerSubgraph.data?.persons as Array<{
          id: string;
          avatarAssetId: string | null;
          avatarKey: string | null;
        }>
      ).find((p) => p.id === personId),
    ).toMatchObject({ avatarAssetId: null, avatarKey: null });

    // Binary download: editors_only -> 404 for viewer, 200 for owner; clan -> 200 for viewer
    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${privateFile}`, {
          headers: { cookie: viewer.cookie },
        })
      ).status,
    ).toBe(404);
    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${privateFile}`, {
          headers: { cookie: ownerCookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${privateFile}`, {
          headers: { cookie: editor.cookie },
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${clanFile}`, {
          headers: { cookie: viewer.cookie },
        })
      ).status,
    ).toBe(200);

    // 2. Unregistered census-* staging object -> HTTP rejects non-UUID param (400) AND
    // downloadProjectMedia enforces fail-closed 404 for viewer while allowing owner & editor (200)
    const censusFile = `census-${randomUUID()}.png`;
    const censusKey = `projects/${projectId}/${censusFile}`;
    await putObject(censusKey, VALID_PNG, "image/png");
    uploadedKeysToCleanup.push(censusKey);

    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${censusFile}`, {
          headers: { cookie: viewer.cookie },
        })
      ).status,
    ).toBe(400);
    await expect(
      downloadProjectMedia({
        userId: viewer.userId,
        projectId,
        namespace: "projects",
        fileName: censusFile,
      }),
    ).rejects.toMatchObject({ status: 404, code: "NOT_FOUND" });
    const ownerCensusRes = await downloadProjectMedia({
      userId: ownerId,
      projectId,
      namespace: "projects",
      fileName: censusFile,
    });
    expect(ownerCensusRes.status).toBe(200);
    const editorCensusRes = await downloadProjectMedia({
      userId: editor.userId,
      projectId,
      namespace: "projects",
      fileName: censusFile,
    });
    expect(editorCensusRes.status).toBe(200);

    // 3. Unregistered non-census legacy UUID object -> backward-compatible 200 for viewer
    const legacyFile = `${randomUUID()}.png`;
    const legacyKey = `projects/${projectId}/${legacyFile}`;
    await putObject(legacyKey, VALID_PNG, "image/png");
    uploadedKeysToCleanup.push(legacyKey);

    expect(
      (
        await request(`/api/v1/projects/${projectId}/media/${legacyFile}`, {
          headers: { cookie: viewer.cookie },
        })
      ).status,
    ).toBe(200);

    // 4. article-assets namespace: editors_only -> 404 for viewer, 200 for owner & editor
    const articleAssetUpload = await request(
      `/api/v1/projects/${projectId}/article-assets`,
      {
        method: "POST",
        headers: {
          cookie: ownerCookie,
          "content-type": "image/png",
        },
        body: VALID_PNG,
      },
    );
    expect(articleAssetUpload.status).toBe(201);
    const uploadedArticleAsset = (
      (await articleAssetUpload.json()) as {
        data: { key: string; asset: { id: string; objectKey: string } };
      }
    ).data;
    uploadedKeysToCleanup.push(uploadedArticleAsset.asset.objectKey);

    await withAdminDb(async (client) => {
      await client.query(
        `UPDATE public.media_asset SET visibility = 'editors_only' WHERE project_id = $1::uuid AND id = $2::uuid`,
        [projectId, uploadedArticleAsset.asset.id],
      );
    });

    expect(
      (
        await request(
          `/api/v1/projects/${projectId}/article-assets/${uploadedArticleAsset.key}`,
          { headers: { cookie: viewer.cookie } },
        )
      ).status,
    ).toBe(404);
    expect(
      (
        await request(
          `/api/v1/projects/${projectId}/article-assets/${uploadedArticleAsset.key}`,
          { headers: { cookie: ownerCookie } },
        )
      ).status,
    ).toBe(200);
    expect(
      (
        await request(
          `/api/v1/projects/${projectId}/article-assets/${uploadedArticleAsset.key}`,
          { headers: { cookie: editor.cookie } },
        )
      ).status,
    ).toBe(200);

    // 5. Direct DB boundary checks for app.can_download_project_media (prefix, traversal, NULL, duplicate rows)
    const dupFile = `${randomUUID()}.png`;
    const dupKey = `projects/${projectId}/${dupFile}`;
    await withAdminDb(async (client) => {
      const insertNoHashSql = `
        INSERT INTO public.media_asset
          (project_id, namespace, object_key, mime_type, size_bytes, sha256, title, visibility)
        VALUES
          ($1::uuid, 'projects', $2, 'image/png', $3, NULL, $4, $5)
      `;
      // Insert clan first, then editors_only, verifying EXISTS fail-closed rather than LIMIT 1
      await client.query(insertNoHashSql, [
        projectId,
        dupKey,
        VALID_PNG.byteLength,
        "重名公开行",
        "clan",
      ]);
      await client.query(insertNoHashSql, [
        projectId,
        dupKey,
        VALID_PNG.byteLength,
        "重名私密行",
        "editors_only",
      ]);
    });

    const otherProjectId = randomUUID();
    async function evalMediaGuard(
      actorUserId: string,
      objectKey: string | null,
    ): Promise<boolean> {
      return withAdminDb(async (client) => {
        await client.query("BEGIN READ ONLY; SET LOCAL ROLE genealogy_app");
        try {
          await client.query("SELECT set_config('app.user_id', $1, true)", [
            actorUserId,
          ]);
          const res = await client.query<{ allowed: boolean }>(
            `SELECT app.can_download_project_media($1::uuid, $2::text) AS allowed`,
            [projectId, objectKey],
          );
          return res.rows[0]?.allowed === true;
        } finally {
          await client.query("ROLLBACK");
        }
      });
    }

    for (const badKey of [
      null,
      `projects/${otherProjectId}/${randomUUID()}.png`,
      `projects/${projectId}/../${otherProjectId}/x.png`,
      `projects/${projectId}\\x.png`,
      `projects/${projectId}/`,
    ]) {
      expect(await evalMediaGuard(ownerId, badKey)).toBe(false);
      expect(await evalMediaGuard(viewer.userId, badKey)).toBe(false);
    }

    expect(await evalMediaGuard(viewer.userId, dupKey)).toBe(false);
    expect(await evalMediaGuard(ownerId, dupKey)).toBe(true);
    expect(await evalMediaGuard(editor.userId, dupKey)).toBe(true);
  });
});

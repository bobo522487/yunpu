import { beforeAll, describe, expect, test } from "vitest";
import { config } from "../../apps/api/src/config";
import { initStorage } from "../../apps/api/src/storage";
import { request, signUp, uniqueEmail, withAdminDb } from "../auth/fixtures";
import { addMember } from "../fixtures/members";
import { call, seedOwnerProject } from "./fixtures/helpers";

describe("article, book, folder kind & asset cloud persistence", () => {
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

  test("folder kind isolation and deleting article folder unbinds articles", async () => {
    const { cookie, projectId } = await seedOwnerProject("art-folder");

    // Create a lineage folder and an article folder with the same name -> allowed across kinds
    const fLineage = await call(
      `/api/v1/projects/${projectId}/folders`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ name: "卷一", kind: "lineage", seq: 0 }),
      },
    );
    expect(fLineage.status).toBe(201);

    const fArticle = await call(
      `/api/v1/projects/${projectId}/folders`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ name: "卷一", kind: "article", seq: 0 }),
      },
    );
    expect(fArticle.status).toBe(201);
    const articleFolderId = (fArticle.data?.folder as { id: string }).id;

    // Duplicate within same kind -> 409 CONFLICT
    const dupArticle = await call(
      `/api/v1/projects/${projectId}/folders`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ name: "卷一", kind: "article", seq: 1 }),
      },
    );
    expect(dupArticle.status).toBe(409);
    expect(dupArticle.json.code).toBe("CONFLICT");

    // Lineage directory lists only lineage folder; article directory lists only article folder
    const linDir = await call(`/api/v1/projects/${projectId}/lineages`, cookie);
    expect(
      (linDir.data?.folders as { kind: string }[]).map((f) => f.kind),
    ).toEqual(["lineage"]);

    const artCreate = await call(
      `/api/v1/projects/${projectId}/articles`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "重修族谱序",
          folderId: articleFolderId,
          docType: "preface",
          status: "draft",
          privacy: "clan",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "慎终追远，民德归厚。" }],
              },
            ],
          },
          seq: 0,
        }),
      },
    );
    expect(artCreate.status).toBe(201);
    const articleId = (artCreate.data?.article as { id: string }).id;

    // Delete article folder -> unbinds folderId to null without deleting article
    const delFolder = await call(
      `/api/v1/projects/${projectId}/folders/${articleFolderId}`,
      cookie,
      { method: "DELETE" },
    );
    expect(delFolder.status).toBe(200);

    const artDir = await call(`/api/v1/projects/${projectId}/articles`, cookie);
    expect(artDir.status).toBe(200);
    expect((artDir.data?.folders as unknown[]).length).toBe(0);
    const articles = artDir.data?.articles as {
      id: string;
      folderId: string | null;
    }[];
    expect(articles.length).toBe(1);
    expect(articles[0]?.id).toBe(articleId);
    expect(articles[0]?.folderId).toBeNull();

    // 数据库级复合外键（OPT-03）：跨 kind 绑定与篡改 folder.kind 均由外键约束 23503 拒绝。
    const lineageFolderId = (fLineage.data?.folder as { id: string }).id;
    await withAdminDb(async (client) => {
      await expect(
        client.query(
          `UPDATE public.article SET folder_id = $1 WHERE project_id = $2 AND id = $3`,
          [lineageFolderId, projectId, articleId],
        ),
      ).rejects.toMatchObject({ code: "23503" });

      const linRes = await client.query<{ id: string }>(
        `SELECT id FROM public.lineage WHERE project_id = $1 LIMIT 1`,
        [projectId],
      );
      const lineageId = linRes.rows[0]?.id;
      if (lineageId) {
        await client.query(
          `UPDATE public.lineage SET folder_id = $1 WHERE project_id = $2 AND id = $3`,
          [lineageFolderId, projectId, lineageId],
        );
        await expect(
          client.query(
            `UPDATE public.folder SET kind = 'article' WHERE project_id = $1 AND id = $2`,
            [projectId, lineageFolderId],
          ),
        ).rejects.toMatchObject({ code: "23503" });
      }
    });
  });

  test("article CRUD, CAS 409 conflict, duplicate, revision creation and CAS restore", async () => {
    const { cookie, projectId } = await seedOwnerProject("art-cas");

    const created = await call(
      `/api/v1/projects/${projectId}/articles`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "家训十则",
          author: "编委会",
          docType: "rules",
          status: "draft",
          privacy: "clan",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "第一版家训" }],
              },
            ],
          },
          wordCount: 5,
        }),
      },
    );
    expect(created.status).toBe(201);
    const art1 = created.data?.article as {
      id: string;
      version: number;
      title: string;
    };
    expect(art1.version).toBe(1);

    // Record revision v1
    const rev1 = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}/revisions`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          summary: "初稿存底",
          authorName: "修谱人",
        }),
      },
    );
    expect(rev1.status).toBe(201);
    const revisionId = (rev1.data?.revision as { id: string }).id;

    // Update v1 -> v2
    const updated = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          version: 1,
          title: "家训十则（修订）",
          status: "approved",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "第二版家训" }],
              },
            ],
          },
          wordCount: 5,
        }),
      },
    );
    expect(updated.status).toBe(200);
    const art2 = updated.data?.article as { version: number; title: string };
    expect(art2.version).toBe(2);
    expect(art2.title).toBe("家训十则（修订）");

    // Stale version 1 update -> 409 VERSION_CONFLICT with latest server article
    const stale = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          version: 1,
          title: "过期覆盖",
        }),
      },
    );
    expect(stale.status).toBe(409);
    expect(stale.json.code).toBe("VERSION_CONFLICT");
    const conflictArticle = (
      stale.json.details as { article?: { version: number; title: string } }
    )?.article;
    expect(conflictArticle?.version).toBe(2);
    expect(conflictArticle?.title).toBe("家训十则（修订）");

    // Stale restore version 1 -> 409
    const staleRestore = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}/revisions/${revisionId}/restore`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ version: 1, authorName: "修谱人" }),
      },
    );
    expect(staleRestore.status).toBe(409);

    // Valid restore with version 2 -> bumps version to 3 and restores content
    const restored = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}/revisions/${revisionId}/restore`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ version: 2, authorName: "修谱人" }),
      },
    );
    expect(restored.status).toBe(200);
    const restoredArticle = restored.data?.article as {
      version: number;
      contentJson: unknown;
    };
    expect(restoredArticle.version).toBe(3);
    expect(JSON.stringify(restoredArticle.contentJson)).toContain("第一版家训");

    // Duplicate article -> creates new row at version 1
    const dup = await call(
      `/api/v1/projects/${projectId}/articles/${art1.id}/duplicate`,
      cookie,
      { method: "POST" },
    );
    expect(dup.status).toBe(201);
    const dupArt = dup.data?.article as {
      id: string;
      version: number;
      title: string;
    };
    expect(dupArt.id).not.toBe(art1.id);
    expect(dupArt.version).toBe(1);
    expect(dupArt.title).toContain("副本");

    // Delete duplicated article
    const del = await call(
      `/api/v1/projects/${projectId}/articles/${dupArt.id}`,
      cookie,
      { method: "DELETE" },
    );
    expect(del.status).toBe(200);
  });

  test("article image asset upload/read, magic bytes, and RBAC", async () => {
    const { cookie: ownerCookie, projectId } =
      await seedOwnerProject("art-asset");
    const viewer = await addMember(
      projectId,
      uniqueEmail("art-asset-viewer"),
      "viewer",
    );
    const stranger = await signUp(uniqueEmail("art-asset-stranger"));

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    ]);
    const upload = await request(
      `/api/v1/projects/${projectId}/article-assets`,
      {
        method: "POST",
        headers: {
          cookie: ownerCookie,
          "content-type": "image/png",
        },
        body: pngBytes,
      },
    );
    expect(upload.status).toBe(201);
    const uploadJson = (await upload.json()) as {
      ok: boolean;
      data: { key: string; url: string };
    };
    expect(uploadJson.ok).toBe(true);
    expect(uploadJson.data.url).toBe(
      `/api/v1/projects/${projectId}/article-assets/${uploadJson.data.key}`,
    );

    // Viewer can read with nosniff, cannot upload
    const viewerRead = await request(uploadJson.data.url, {
      headers: { cookie: viewer.cookie },
    });
    expect(viewerRead.status).toBe(200);
    expect(viewerRead.headers.get("content-type")).toBe("image/png");
    expect(viewerRead.headers.get("x-content-type-options")).toBe("nosniff");

    const viewerUpload = await request(
      `/api/v1/projects/${projectId}/article-assets`,
      {
        method: "POST",
        headers: {
          cookie: viewer.cookie,
          "content-type": "image/png",
        },
        body: pngBytes,
      },
    );
    expect(viewerUpload.status).toBe(403);

    // Non-member receives 404
    const strangerRead = await request(uploadJson.data.url, {
      headers: { cookie: stranger.cookie },
    });
    expect(strangerRead.status).toBe(404);

    // Magic bytes mismatch receives 400
    const badMagic = await request(
      `/api/v1/projects/${projectId}/article-assets`,
      {
        method: "POST",
        headers: {
          cookie: ownerCookie,
          "content-type": "image/png",
        },
        body: new Uint8Array([0x00, 0x01, 0x02, 0x03]),
      },
    );
    expect(badMagic.status).toBe(400);
  });

  test("article person & lineage refs sync from contentJson, support reverse lookup, and cascade on delete (OPT-06)", async () => {
    const { cookie, projectId } = await seedOwnerProject("art-ref-fk");

    // 创建谱系与人物
    const linRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({ name: "东房支系" }),
      },
    );
    expect(linRes.status).toBe(201);
    const lineageId = (linRes.data?.lineage as { id: string }).id;

    const personRes = await call(
      `/api/v1/projects/${projectId}/persons`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          lineageId,
          displayName: "陈伯温",
          sex: "male",
        }),
      },
    );
    expect(personRes.status).toBe(201);
    const personId = (personRes.data?.person as { id: string }).id;

    // 写入携带 personMention 节点与一个不存在的悬空 UUID 的谱文
    const fakePersonId = "00000000-0000-4000-8000-000000000001";
    const artRes = await call(
      `/api/v1/projects/${projectId}/articles`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "伯温公传",
          docType: "biography",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "personMention",
                    attrs: {
                      personId,
                      chartId: lineageId,
                      fallbackName: "陈伯温",
                    },
                  },
                  {
                    type: "personMention",
                    attrs: {
                      personId: fakePersonId,
                      fallbackName: "悬空人物",
                    },
                  },
                ],
              },
            ],
          },
        }),
      },
    );
    expect(artRes.status).toBe(201);
    const createdArt = artRes.data?.article as {
      id: string;
      linkedPersonIds: string[];
      linkedChartIds: string[];
    };
    // 仅持久化有效外键引用，悬空 UUID 被自动剔除
    expect(createdArt.linkedPersonIds).toEqual([personId]);
    expect(createdArt.linkedChartIds).toEqual([lineageId]);

    // 按 personId / lineageId 走索引反查关联谱文
    const byPerson = await call(
      `/api/v1/projects/${projectId}/articles?personId=${personId}`,
      cookie,
    );
    expect(byPerson.status).toBe(200);
    expect(
      (byPerson.data?.articles as { id: string }[]).map((a) => a.id),
    ).toEqual([createdArt.id]);

    const byLineage = await call(
      `/api/v1/projects/${projectId}/articles?lineageId=${lineageId}`,
      cookie,
    );
    expect(byLineage.status).toBe(200);
    expect(
      (byLineage.data?.articles as { id: string }[]).map((a) => a.id),
    ).toEqual([createdArt.id]);

    // 删除人物后，article_person_ref 级联清理，零悬空 UUID
    const delPerson = await call(
      `/api/v1/projects/${projectId}/persons/${personId}`,
      cookie,
      { method: "DELETE" },
    );
    expect(delPerson.status).toBe(200);

    const afterDel = await call(
      `/api/v1/projects/${projectId}/articles/${createdArt.id}`,
      cookie,
    );
    expect(afterDel.status).toBe(200);
    expect(
      (afterDel.data?.article as { linkedPersonIds: string[] }).linkedPersonIds,
    ).toEqual([]);
  });

  test("book CRUD, CAS 409, duplicate, reorder, editions cap 9 & printStatus finalize", async () => {
    const { cookie, projectId } = await seedOwnerProject("book-cloud");

    const emptySections = {
      preface: {
        code: "preface",
        label: "谱序",
        hint: "谱序、凡例、修谱缘起",
        collapsed: false,
        items: [],
      },
      body: {
        code: "body",
        label: "正文",
        hint: "源流考、家训、先贤传记",
        collapsed: false,
        items: [],
      },
      lineage: {
        code: "lineage",
        label: "世系",
        hint: "检索表、吊线图、世系表",
        collapsed: false,
        items: [],
      },
      appendix: {
        code: "appendix",
        label: "附录",
        hint: "墓志碑记、后记、杂录",
        collapsed: false,
        items: [],
      },
    };
    const defaultLayout = {
      bindingStyle: "thread",
      lineageStyle: "euler",
      paperSize: "k16_185x260",
      borderStyle: "double",
      fontFamily: "song",
      density: "standard",
      fishtailStyle: "black",
      showHallName: true,
      showHeaderName: true,
      pageNumberStyle: "chinese",
    };

    const createA = await call(`/api/v1/projects/${projectId}/books`, cookie, {
      method: "POST",
      body: JSON.stringify({
        bookName: "陈氏宗谱",
        headerName: "陈氏宗谱",
        hallName: "德星堂",
        volumeNo: "卷一",
        editor: "修谱委",
        compilationDate: "2026-11-27",
        sections: emptySections,
        layoutConfig: defaultLayout,
        seq: 0,
      }),
    });
    expect(createA.status).toBe(201);
    const bookA = createA.data?.book as { id: string; version: number };
    expect(bookA.version).toBe(1);

    // Update book -> bumps version to 2
    const patchA = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          version: 1,
          layoutConfig: { ...defaultLayout, fontFamily: "kai" },
        }),
      },
    );
    expect(patchA.status).toBe(200);
    expect((patchA.data?.book as { version: number }).version).toBe(2);

    // Stale CAS version 1 -> 409 VERSION_CONFLICT
    const staleBook = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({
          version: 1,
          bookName: "覆盖失败",
        }),
      },
    );
    expect(staleBook.status).toBe(409);
    expect(staleBook.json.code).toBe("VERSION_CONFLICT");

    // Generate 9 editions -> all kept; default unpublished (publishedAt null)
    let latestEditionId = "";
    let firstEditionId = "";
    for (let i = 1; i <= 9; i++) {
      const ed = await call(
        `/api/v1/projects/${projectId}/books/${bookA.id}/editions`,
        cookie,
        {
          method: "POST",
          body: JSON.stringify({
            pageCount: i,
            memberCount: 1,
            wordCount: 100 * i,
            layoutSnapshot: { ...defaultLayout, fontFamily: "kai" },
            pages: [
              {
                pageNo: 1,
                type: "cover",
                sectionCode: "cover",
                headerTitle: "陈氏宗谱",
                eyebrowTitle: `第${i}次成书`,
                hallName: "德星堂",
                html: `<div>第${i}次成书</div>`,
              },
            ],
          }),
        },
      );
      expect(ed.status).toBe(201);
      const createdEdition = ed.data?.edition as {
        id: string;
        bindingStyle: string;
        lineageStyle: string;
        paperSize: string;
        publishedAt: string | null;
      };
      // 由数据库 STORED 生成列从 layout_snapshot 自动派生，杜绝双写漂移（OPT-05）。
      expect(createdEdition.bindingStyle).toBe(defaultLayout.bindingStyle);
      expect(createdEdition.lineageStyle).toBe(defaultLayout.lineageStyle);
      expect(createdEdition.paperSize).toBe(defaultLayout.paperSize);
      expect(createdEdition.publishedAt).toBeNull();
      expect("pages" in createdEdition).toBe(false);
      if (i === 1) firstEditionId = createdEdition.id;
      latestEditionId = createdEdition.id;
    }

    // 10th edition is rejected explicitly (ADR-0099) and does not silently trim history.
    const overLimit = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          pageCount: 10,
          memberCount: 1,
          wordCount: 1000,
          layoutSnapshot: { ...defaultLayout, fontFamily: "kai" },
          pages: [
            {
              pageNo: 1,
              type: "cover",
              sectionCode: "cover",
              headerTitle: "陈氏宗谱",
              eyebrowTitle: "第10次成书",
              hallName: "德星堂",
              html: "<div>第10次成书</div>",
            },
          ],
        }),
      },
    );
    expect(overLimit.status).toBe(409);
    expect(overLimit.json.code).toBe("BOOK_EDITION_LIMIT_REACHED");

    const editionsList = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions`,
      cookie,
    );
    expect(editionsList.status).toBe(200);
    const editions = editionsList.data?.editions as {
      id: string;
      pageCount: number;
      printStatus: string;
      publishedAt: string | null;
      contentHash?: string | null;
    }[];
    expect(editions.length).toBe(9);
    expect(editions[0]?.id).toBe(latestEditionId);
    expect(editions.some((e) => e.id === firstEditionId)).toBe(true);
    expect(editions.every((e) => !("pages" in e))).toBe(true);
    expect(
      editions.every(
        (e) =>
          typeof e.contentHash === "string" &&
          /^[0-9a-f]{64}$/.test(e.contentHash),
      ),
    ).toBe(true);

    // Single edition detail endpoint returns full pages while list remains summary-only (ADR-0118).
    const latestDetail = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${latestEditionId}`,
      cookie,
    );
    expect(latestDetail.status).toBe(200);
    expect(
      (latestDetail.data?.edition as { pages: Array<{ eyebrowTitle: string }> })
        .pages[0]?.eyebrowTitle,
    ).toBe("第9次成书");

    // Publish one edition: publishedOnly lists only that edition; print finalize does not auto-publish.
    const published = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${latestEditionId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ publishToMobile: true }),
      },
    );
    expect(published.status).toBe(200);
    expect(
      (published.data?.edition as { publishedAt: string | null }).publishedAt,
    ).toBeTruthy();

    const publishedOnlyEditions = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions?publishedOnly=1`,
      cookie,
    );
    expect(publishedOnlyEditions.status).toBe(200);
    const publicEditions = publishedOnlyEditions.data?.editions as {
      id: string;
    }[];
    expect(publicEditions.map((e) => e.id)).toEqual([latestEditionId]);

    // Single online edition invariant: publishing another edition automatically unpublishes the previous one.
    const switchedToFirst = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${firstEditionId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ publishToMobile: true }),
      },
    );
    expect(switchedToFirst.status).toBe(200);
    const afterSwitch = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions?publishedOnly=1`,
      cookie,
    );
    expect(
      (afterSwitch.data?.editions as { id: string }[]).map((e) => e.id),
    ).toEqual([firstEditionId]);
    // Switch back to latestEditionId for subsequent assertions.
    const switchedBack = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${latestEditionId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ publishToMobile: true }),
      },
    );
    expect(switchedBack.status).toBe(200);

    // Finalize printStatus must not change publish visibility.
    const finalized = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${latestEditionId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ printStatus: "finalized" }),
      },
    );
    expect(finalized.status).toBe(200);
    expect(
      (
        finalized.data?.edition as {
          printStatus: string;
          publishedAt: string | null;
        }
      ).printStatus,
    ).toBe("finalized");
    expect(
      "pages" in (finalized.data?.edition as Record<string, unknown>),
    ).toBe(false);
    expect(
      (finalized.data?.edition as { publishedAt: string | null }).publishedAt,
    ).toBeTruthy();

    // Unpublish hides the edition from public view again.
    const unpublished = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions/${latestEditionId}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ publishToMobile: false }),
      },
    );
    expect(unpublished.status).toBe(200);
    expect(
      (unpublished.data?.edition as { publishedAt: string | null }).publishedAt,
    ).toBeNull();
    const afterUnpublish = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/editions?publishedOnly=1`,
      cookie,
    );
    expect(afterUnpublish.data?.editions).toEqual([]);

    // Duplicate book & reorder
    const dupBook = await call(
      `/api/v1/projects/${projectId}/books/${bookA.id}/duplicate`,
      cookie,
      { method: "POST" },
    );
    expect(dupBook.status).toBe(201);
    const bookB = dupBook.data?.book as { id: string };
    const bookBEditions = await call(
      `/api/v1/projects/${projectId}/books/${bookB.id}/editions`,
      cookie,
    );
    expect(bookBEditions.status).toBe(200);
    const copiedFirst = (bookBEditions.data?.editions as { id: string }[])[0];
    expect(copiedFirst).toBeDefined();
    const copiedDetail = await call(
      `/api/v1/projects/${projectId}/books/${bookB.id}/editions/${copiedFirst.id}`,
      cookie,
    );
    expect(copiedDetail.status).toBe(200);
    expect(
      (copiedDetail.data?.edition as { pages: unknown[] }).pages.length,
    ).toBe(1);

    const reordered = await call(
      `/api/v1/projects/${projectId}/books/reorder`,
      cookie,
      {
        method: "PUT",
        body: JSON.stringify({ bookIds: [bookB.id, bookA.id] }),
      },
    );
    expect(reordered.status).toBe(200);
    const reorderedIds = (reordered.data?.books as { id: string }[]).map(
      (b) => b.id,
    );
    expect(reorderedIds).toEqual([bookB.id, bookA.id]);
  });

  test("cross-family isolation, viewer RBAC, and DB-level FORCE ROW LEVEL SECURITY", async () => {
    const { cookie: ownerCookie, projectId } =
      await seedOwnerProject("rls-docs");
    const viewer = await addMember(
      projectId,
      uniqueEmail("rls-docs-viewer"),
      "viewer",
    );
    const outsider = await signUp(uniqueEmail("rls-docs-outsider"));
    const outsiderId = (outsider.json.data?.user as { id: string }).id;

    const artRes = await call(
      `/api/v1/projects/${projectId}/articles`,
      ownerCookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "受保护谱文",
          contentJson: {
            type: "doc",
            content: [
              {
                type: "paragraph",
                content: [{ type: "text", text: "私密家史" }],
              },
            ],
          },
        }),
      },
    );
    expect(artRes.status).toBe(201);
    const articleId = (artRes.data?.article as { id: string }).id;

    // Viewer can read, cannot create/update/delete
    const viewerList = await call(
      `/api/v1/projects/${projectId}/articles`,
      viewer.cookie,
    );
    expect(viewerList.status).toBe(200);

    const viewerCreate = await call(
      `/api/v1/projects/${projectId}/articles`,
      viewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "越权谱文",
          contentJson: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "x" }] },
            ],
          },
        }),
      },
    );
    expect(viewerCreate.status).toBe(403);

    const viewerCreateBook = await call(
      `/api/v1/projects/${projectId}/books`,
      viewer.cookie,
      {
        method: "POST",
        body: JSON.stringify({
          bookName: "越权谱书",
          headerName: "越权谱书",
          hallName: "",
          volumeNo: "卷一",
          editor: "",
          compilationDate: "2026-11-27",
          sections: {
            preface: {
              code: "preface",
              label: "谱序",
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
              label: "附录",
              hint: "",
              collapsed: false,
              items: [],
            },
          },
          layoutConfig: {
            bindingStyle: "thread",
            lineageStyle: "euler",
            paperSize: "k16_185x260",
            borderStyle: "double",
            fontFamily: "song",
            density: "standard",
            fishtailStyle: "black",
            showHallName: true,
            showHeaderName: true,
            pageNumberStyle: "chinese",
          },
        }),
      },
    );
    expect(viewerCreateBook.status).toBe(403);

    // Outsider receives 404
    const outsiderRead = await call(
      `/api/v1/projects/${projectId}/articles/${articleId}`,
      outsider.cookie,
    );
    expect(outsiderRead.status).toBe(404);

    // Direct PostgreSQL RLS check under genealogy_app role with outsider user_id
    const visibleToOutsider = await withAdminDb(async (client) => {
      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL ROLE genealogy_app");
        await client.query("SELECT set_config('app.user_id', $1, true)", [
          outsiderId,
        ]);
        const res = await client.query<{ n: number }>(
          "SELECT count(*)::int AS n FROM public.article WHERE id = $1",
          [articleId],
        );
        return res.rows[0].n;
      } finally {
        await client.query("ROLLBACK");
      }
    });
    expect(visibleToOutsider).toBe(0);
  });

  test("viewer and publishedOnly reads only expose published book editions (ADR-0099)", async () => {
    const { cookie: ownerCookie, projectId } =
      await seedOwnerProject("book-publication");
    const viewer = await addMember(
      projectId,
      uniqueEmail("book-publication-viewer"),
      "viewer",
    );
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
        label: "谱系",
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
          bookName: "发布测试宗谱",
          headerName: "发布测试宗谱",
          hallName: "百忍堂",
          volumeNo: "卷一",
          editor: "编委会",
          compilationDate: "2026-12-16",
          sections,
          layoutConfig: layout,
          seq: 0,
        }),
      },
    );
    expect(createBookRes.status).toBe(201);
    const book = createBookRes.data?.book as { id: string };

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
          headerTitle: "发布测试宗谱",
          eyebrowTitle: "封面",
          hallName: "百忍堂",
          title: "封面",
        },
      ],
    };

    const ed1 = await call(
      `/api/v1/projects/${projectId}/books/${book.id}/editions`,
      ownerCookie,
      { method: "POST", body: JSON.stringify(editionPayload) },
    );
    expect(ed1.status).toBe(201);
    const edition1 = ed1.data?.edition as { id: string };

    // 未发布版本：编辑者可见；查看者受 PG RLS 保护不可见未发布谱书（返回 404）；publishedOnly 返回空列表
    const ownerList = await call(
      `/api/v1/projects/${projectId}/books`,
      ownerCookie,
    );
    expect(ownerList.data?.books).toHaveLength(1);
    const viewerBooksBefore = await call(
      `/api/v1/projects/${projectId}/books`,
      viewer.cookie,
    );
    expect(viewerBooksBefore.data?.books).toEqual([]);
    const viewerEditionsBefore = await call(
      `/api/v1/projects/${projectId}/books/${book.id}/editions`,
      viewer.cookie,
    );
    expect(viewerEditionsBefore.status).toBe(404);
    const publicEditionsBefore = await call(
      `/api/v1/projects/${projectId}/books/${book.id}/editions?publishedOnly=1`,
      ownerCookie,
    );
    expect(publicEditionsBefore.data?.editions).toEqual([]);

    // 显式发布后：查看者与 publishedOnly 可见
    const publishRes = await call(
      `/api/v1/projects/${projectId}/books/${book.id}/editions/${edition1.id}`,
      ownerCookie,
      { method: "PATCH", body: JSON.stringify({ publishToMobile: true }) },
    );
    expect(publishRes.status).toBe(200);
    const viewerBooksAfter = await call(
      `/api/v1/projects/${projectId}/books`,
      viewer.cookie,
    );
    expect(
      (viewerBooksAfter.data?.books as { id: string }[]).map((b) => b.id),
    ).toEqual([book.id]);
    const viewerEditionsAfter = await call(
      `/api/v1/projects/${projectId}/books/${book.id}/editions`,
      viewer.cookie,
    );
    expect(
      (viewerEditionsAfter.data?.editions as { id: string }[]).map((e) => e.id),
    ).toEqual([edition1.id]);
  });

  test("GET /projects returns exact bookCount and latestBookCover via DISTINCT ON across multiple projects", async () => {
    const { cookie, projectId: projectA } = await seedOwnerProject("cover-a");
    const createdB = await call("/api/v1/projects", cookie, {
      method: "POST",
      body: JSON.stringify({ name: "封面测试乙族" }),
    });
    expect(createdB.status).toBe(201);
    const projectB = (createdB.data?.project as { id: string }).id;

    const bookA1Res = await call(`/api/v1/projects/${projectA}/books`, cookie, {
      method: "POST",
      body: JSON.stringify({ bookName: "甲族初谱", hallName: "敬爱堂" }),
    });
    expect(bookA1Res.status).toBe(201);
    const bookA1 = bookA1Res.data?.book as { id: string; version: number };

    const bookA2Res = await call(`/api/v1/projects/${projectA}/books`, cookie, {
      method: "POST",
      body: JSON.stringify({ bookName: "甲族二谱", hallName: "敦睦堂" }),
    });
    expect(bookA2Res.status).toBe(201);

    const bookB1Res = await call(`/api/v1/projects/${projectB}/books`, cookie, {
      method: "POST",
      body: JSON.stringify({ bookName: "乙族总谱", hallName: "清白堂" }),
    });
    expect(bookB1Res.status).toBe(201);

    // 默认最新应为 bookA2 与 bookB1
    const firstList = await call("/api/v1/projects", cookie);
    expect(firstList.status).toBe(200);
    const firstItems = firstList.data?.items as Array<{
      id: string;
      bookCount: number;
      latestBookCover: { bookName: string; hallName: string } | null;
    }>;
    const itemA1 = firstItems.find((i) => i.id === projectA);
    const itemB1 = firstItems.find((i) => i.id === projectB);
    expect(itemA1?.bookCount).toBe(2);
    expect(itemA1?.latestBookCover?.bookName).toBe("甲族二谱");
    expect(itemB1?.bookCount).toBe(1);
    expect(itemB1?.latestBookCover?.bookName).toBe("乙族总谱");

    // 更新 bookA1 后，DISTINCT ON (project_id) 应改选 updated_at 最新的 bookA1
    await new Promise((resolve) => setTimeout(resolve, 25));
    const patchedA1 = await call(
      `/api/v1/projects/${projectA}/books/${bookA1.id}`,
      cookie,
      {
        method: "PATCH",
        body: JSON.stringify({ version: bookA1.version, hallName: "崇本堂" }),
      },
    );
    expect(patchedA1.status).toBe(200);

    const secondList = await call("/api/v1/projects", cookie);
    expect(secondList.status).toBe(200);
    const secondItems = secondList.data?.items as Array<{
      id: string;
      bookCount: number;
      latestBookCover: { bookName: string; hallName: string } | null;
    }>;
    const itemA2 = secondItems.find((i) => i.id === projectA);
    expect(itemA2?.bookCount).toBe(2);
    expect(itemA2?.latestBookCover?.bookName).toBe("甲族初谱");
    expect(itemA2?.latestBookCover?.hallName).toBe("崇本堂");

    // viewer 受 public.book RLS 约束：未发布谱书不计入 bookCount，latestBookCover 回退为家族默认封面（ADR-0156）
    const viewer = await addMember(
      projectA,
      uniqueEmail("cover-viewer"),
      "viewer",
    );
    const viewerList = await call("/api/v1/projects", viewer.cookie);
    expect(viewerList.status).toBe(200);
    const viewerItems = viewerList.data?.items as Array<{
      id: string;
      bookCount: number;
      latestBookCover: { bookName: string } | null;
    }>;
    const viewerItemA = viewerItems.find((i) => i.id === projectA);
    expect(viewerItemA?.bookCount).toBe(0);
    expect(viewerItemA?.latestBookCover?.bookName).toBe("cover-a-谱");
  });

  test("deleting article, lineage, or endMember person cascades cleanup into book.sections and bumps book.version", async () => {
    const { cookie, projectId } = await seedOwnerProject("cascade-book");

    const artRes = await call(
      `/api/v1/projects/${projectId}/articles`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          title: "待删谱文",
          contentJson: {
            type: "doc",
            content: [
              { type: "paragraph", content: [{ type: "text", text: "正文" }] },
            ],
          },
        }),
      },
    );
    const artId = (artRes.data?.article as { id: string }).id;

    const linRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      cookie,
      { method: "POST", body: JSON.stringify({ name: "待删谱系" }) },
    );
    const linDelId = (linRes.data?.lineage as { id: string }).id;

    const keepLinRes = await call(
      `/api/v1/projects/${projectId}/lineages`,
      cookie,
      { method: "POST", body: JSON.stringify({ name: "保留谱系" }) },
    );
    const linKeepId = (keepLinRes.data?.lineage as { id: string }).id;

    const p1Res = await call(`/api/v1/projects/${projectId}/persons`, cookie, {
      method: "POST",
      body: JSON.stringify({
        lineageId: linKeepId,
        displayName: "林甲",
        sex: "male",
      }),
    });
    expect(p1Res.status).toBe(201);
    const p1Id = (p1Res.data?.person as { id: string }).id;

    const p2Res = await call(`/api/v1/projects/${projectId}/persons`, cookie, {
      method: "POST",
      body: JSON.stringify({
        lineageId: linKeepId,
        displayName: "林乙",
        sex: "male",
      }),
    });
    expect(p2Res.status).toBe(201);
    const p2Id = (p2Res.data?.person as { id: string }).id;

    const bookRes = await call(`/api/v1/projects/${projectId}/books`, cookie, {
      method: "POST",
      body: JSON.stringify({
        bookName: "级联测试谱",
        headerName: "级联测试谱",
        hallName: "测试堂",
        volumeNo: "卷一",
        editor: "编委会",
        compilationDate: "2026",
        sections: {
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
            items: [
              {
                id: "ch-1",
                nodeType: "chapter",
                title: "保留章",
                children: [
                  {
                    id: "n-art",
                    nodeType: "article",
                    sourceArticleId: artId,
                    sourceTitle: "待删谱文",
                    displayTitle: "待删谱文",
                  },
                ],
              },
            ],
          },
          lineage: {
            code: "lineage",
            label: "谱系",
            hint: "",
            collapsed: false,
            items: [
              {
                id: "n-lin-del",
                nodeType: "lineage",
                totalTitle: "待删支系",
                eyebrowTitle: "待删支系",
                chartId: linDelId,
                chartName: "待删谱系",
                startMemberId: p1Id,
                startMemberName: "林甲",
                descendantScope: "all",
                indexConfig: { enabled: true, inToc: true, tocTitle: "" },
                diaoxianConfig: { enabled: true, inToc: true, tocTitle: "" },
                shixiConfig: { enabled: true, inToc: true, tocTitle: "" },
              },
              {
                id: "n-lin-keep",
                nodeType: "lineage",
                totalTitle: "保留支系",
                eyebrowTitle: "保留支系",
                chartId: linKeepId,
                chartName: "保留谱系",
                startMemberId: p1Id,
                startMemberName: "林甲",
                descendantScope: "member_inclusive",
                endMemberId: p2Id,
                endMemberName: "林乙",
                indexConfig: { enabled: true, inToc: true, tocTitle: "" },
                diaoxianConfig: { enabled: true, inToc: true, tocTitle: "" },
                shixiConfig: { enabled: true, inToc: true, tocTitle: "" },
              },
            ],
          },
          appendix: {
            code: "appendix",
            label: "附录",
            hint: "",
            collapsed: false,
            items: [],
          },
        },
      }),
    });
    expect(bookRes.status).toBe(201);
    const book0 = bookRes.data?.book as { id: string; version: number };

    // Create a snapshot before deleting source entities to verify edition immutability.
    const edRes = await call(
      `/api/v1/projects/${projectId}/books/${book0.id}/editions`,
      cookie,
      {
        method: "POST",
        body: JSON.stringify({
          pageCount: 1,
          memberCount: 2,
          wordCount: 10,
          layoutSnapshot: {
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
          },
          pages: [
            {
              pageNo: 1,
              type: "article",
              sectionCode: "body",
              headerTitle: "级联测试谱",
              eyebrowTitle: "正文",
              hallName: "测试堂",
              title: "待删谱文",
            },
          ],
        }),
      },
    );
    expect(edRes.status).toBe(201);
    const editionId = (edRes.data?.edition as { id: string }).id;

    // Delete article -> removed from chapter (chapter retained) and version incremented
    expect(
      (
        await call(`/api/v1/projects/${projectId}/articles/${artId}`, cookie, {
          method: "DELETE",
        })
      ).status,
    ).toBe(200);
    // Delete lineage -> removed from lineage section and version incremented
    expect(
      (
        await call(
          `/api/v1/projects/${projectId}/lineages/${linDelId}`,
          cookie,
          { method: "DELETE" },
        )
      ).status,
    ).toBe(200);
    // Delete endMember person -> endMemberId cleared, scope reverted to 'all', version incremented
    expect(
      (
        await call(`/api/v1/projects/${projectId}/persons/${p2Id}`, cookie, {
          method: "DELETE",
        })
      ).status,
    ).toBe(200);

    const afterList = await call(`/api/v1/projects/${projectId}/books`, cookie);
    const bookAfter = (
      afterList.data?.books as Array<{
        id: string;
        version: number;
        sections: {
          body: { items: Array<{ children: unknown[] }> };
          lineage: {
            items: Array<{
              id: string;
              startMemberId: string;
              descendantScope: string;
              endMemberId?: string;
            }>;
          };
          volumes?: Array<{
            id: string;
            items: unknown[];
          }>;
        };
      }>
    ).find((b) => b.id === book0.id);
    expect(bookAfter?.version).toBe(book0.version + 3);
    expect(bookAfter?.sections.body.items).toHaveLength(1);
    expect(bookAfter?.sections.body.items[0]?.children).toHaveLength(0);
    expect(bookAfter?.sections.lineage.items).toHaveLength(1);
    expect(bookAfter?.sections.lineage.items[0]?.id).toBe("n-lin-keep");
    expect(bookAfter?.sections.lineage.items[0]?.startMemberId).toBe(p1Id);
    expect(bookAfter?.sections.lineage.items[0]?.descendantScope).toBe("all");
    expect(bookAfter?.sections.lineage.items[0]?.endMemberId).toBeUndefined();
    if (bookAfter?.sections.volumes) {
      const volLineage = bookAfter.sections.volumes.find(
        (v) => v.id === "lineage",
      );
      expect(volLineage?.items).toEqual(bookAfter.sections.lineage.items);
    }

    // Historical BookEdition snapshot remains immutable after source deletions.
    const edAfter = await call(
      `/api/v1/projects/${projectId}/books/${book0.id}/editions/${editionId}`,
      cookie,
    );
    expect(edAfter.status).toBe(200);
    expect(
      (edAfter.data?.edition as { pages: Array<{ title?: string }> }).pages[0]
        ?.title,
    ).toBe("待删谱文");
  });
});

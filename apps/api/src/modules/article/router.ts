import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  deleteArticleMediaAsset,
  downloadProjectMedia,
  listArticleMediaLibrary,
  updateArticleMediaAsset,
  uploadProjectMedia,
} from "../media/service";
import {
  createArticleForProject,
  createArticleRevisionForProject,
  deleteArticleForProject,
  duplicateArticleForProject,
  getArticleForProject,
  listArticleDirectoryForProject,
  listArticleRevisionsForProject,
  restoreArticleRevisionForProject,
  updateArticleForProject,
} from "./service";

export const articleRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  articleRouter,
  "apps/api/src/modules/article/router.ts",
);

route(
  "get",
  "/projects/:projectId/articles",
  async (c, { user, params, query }) => {
    const directory = await listArticleDirectoryForProject(
      user.id,
      params.projectId,
      query,
    );
    return c.json({ ok: true, data: directory });
  },
);

route(
  "post",
  "/projects/:projectId/articles",
  async (c, { user, params, body }) => {
    const article = await createArticleForProject(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: { article } }, 201);
  },
);

route(
  "get",
  "/projects/:projectId/articles/:articleId",
  async (c, { user, params }) => {
    const article = await getArticleForProject(
      user.id,
      params.projectId,
      params.articleId,
    );
    return c.json({ ok: true, data: { article } });
  },
);

route(
  "patch",
  "/projects/:projectId/articles/:articleId",
  async (c, { user, params, body }) => {
    const article = await updateArticleForProject(
      user.id,
      params.projectId,
      params.articleId,
      body,
    );
    return c.json({ ok: true, data: { article } });
  },
);

route(
  "post",
  "/projects/:projectId/articles/:articleId/duplicate",
  async (c, { user, params }) => {
    const article = await duplicateArticleForProject(
      user.id,
      params.projectId,
      params.articleId,
    );
    return c.json({ ok: true, data: { article } }, 201);
  },
);

route(
  "delete",
  "/projects/:projectId/articles/:articleId",
  async (c, { user, params }) => {
    await deleteArticleForProject(user.id, params.projectId, params.articleId);
    return c.json({ ok: true, data: { deleted: true } });
  },
);

route(
  "get",
  "/projects/:projectId/articles/:articleId/revisions",
  async (c, { user, params }) => {
    const revisions = await listArticleRevisionsForProject(
      user.id,
      params.projectId,
      params.articleId,
    );
    return c.json({ ok: true, data: { revisions } });
  },
);

route(
  "post",
  "/projects/:projectId/articles/:articleId/revisions",
  async (c, { user, params, body }) => {
    const revision = await createArticleRevisionForProject(
      user.id,
      params.projectId,
      params.articleId,
      body,
    );
    return c.json({ ok: true, data: { revision } }, 201);
  },
);

route(
  "post",
  "/projects/:projectId/articles/:articleId/revisions/:revisionId/restore",
  async (c, { user, params, body }) => {
    const restored = await restoreArticleRevisionForProject(
      user.id,
      params.projectId,
      params.articleId,
      params.revisionId,
      body,
    );
    return c.json({ ok: true, data: restored });
  },
);

route(
  "get",
  "/projects/:projectId/article-assets",
  async (c, { user, params }) => {
    const data = await listArticleMediaLibrary(user.id, params.projectId);
    return c.json({ ok: true, data });
  },
);

route(
  "post",
  "/projects/:projectId/article-assets",
  async (c, { user, params }) => {
    const folderIdParam = c.req.query("folderId");
    const titleParam = c.req.query("title");
    const result = await uploadProjectMedia({
      userId: user.id,
      projectId: params.projectId,
      namespace: "article-assets",
      request: c.req.raw,
      folderId: folderIdParam?.trim() ? folderIdParam.trim() : null,
      title: titleParam?.trim() ? titleParam.trim().slice(0, 120) : null,
    });
    if (!result.ok) {
      return c.json(
        { ok: false, code: "VALIDATION", message: "图片大小不能超过 5MB" },
        413,
      );
    }
    return c.json(
      {
        ok: true,
        data: { key: result.key, url: result.url, asset: result.asset },
      },
      201,
    );
  },
);

route(
  "patch",
  "/projects/:projectId/article-assets/:assetId",
  async (c, { user, params }) => {
    const body = (await c.req.json()) as {
      folderId?: string | null;
      title?: string | null;
    };
    const asset = await updateArticleMediaAsset(
      user.id,
      params.projectId,
      params.assetId,
      {
        ...(body.folderId !== undefined ? { folderId: body.folderId } : {}),
        ...(body.title !== undefined ? { title: body.title } : {}),
      },
    );
    return c.json({ ok: true, data: { asset } });
  },
);

route(
  "delete",
  "/projects/:projectId/article-assets/:assetId",
  async (c, { user, params }) => {
    const id = await deleteArticleMediaAsset(
      user.id,
      params.projectId,
      params.assetId,
    );
    return c.json({ ok: true, data: { id } });
  },
);

route(
  "get",
  "/projects/:projectId/article-assets/:fileName",
  async (_c, { user, params }) =>
    downloadProjectMedia({
      userId: user.id,
      projectId: params.projectId,
      namespace: "article-assets",
      fileName: params.fileName,
    }),
);

export default articleRouter;

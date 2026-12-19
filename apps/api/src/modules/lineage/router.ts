import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import type { ApiEnv } from "../../types";
import {
  exportLineageGedcom,
  importLineageGedcom,
  replaceLineageGedcom,
} from "../gedcom/service";
import {
  createLineageForProject,
  deleteLineageForProject,
  getLineageGraphForProject,
  listLineageDirectoryForProject,
  updateLineageForProject,
} from "./service";

export const lineageRouter = new Hono<ApiEnv>();
const route = createContractBinder(
  lineageRouter,
  "apps/api/src/modules/lineage/router.ts",
);

route("get", "/projects/:projectId/lineages", async (c, { user, params }) => {
  const directory = await listLineageDirectoryForProject(
    user.id,
    params.projectId,
  );
  return c.json({ ok: true, data: directory });
});

route(
  "post",
  "/projects/:projectId/lineages",
  async (c, { user, params, body }) => {
    const created = await createLineageForProject(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: created }, 201);
  },
);

route(
  "patch",
  "/projects/:projectId/lineages/:lineageId",
  async (c, { user, params, body }) => {
    const lineage = await updateLineageForProject(
      user.id,
      params.projectId,
      params.lineageId,
      body,
    );
    return c.json({ ok: true, data: { lineage } });
  },
);

route(
  "delete",
  "/projects/:projectId/lineages/:lineageId",
  async (c, { user, params }) => {
    await deleteLineageForProject(user.id, params.projectId, params.lineageId);
    return c.json({ ok: true, data: { deleted: true } });
  },
);

route(
  "get",
  "/projects/:projectId/lineages/:lineageId/graph",
  async (c, { user, params, query }) => {
    const graph = await getLineageGraphForProject(
      user.id,
      params.projectId,
      params.lineageId,
      { includeDetails: query.includeDetails === "true" },
    );
    return c.json({ ok: true, data: graph });
  },
);

route(
  "get",
  "/projects/:projectId/lineages/:lineageId/gedcom",
  async (_c, { user, params }) => {
    const { fileName, gedcomText } = await exportLineageGedcom(
      user.id,
      params.projectId,
      params.lineageId,
    );
    const asciiFallback = "lineage-export.ged";
    const encodedFileName = encodeURIComponent(fileName);
    return new Response(gedcomText, {
      status: 200,
      headers: {
        "content-type": "text/vnd.familysearch.gedcom; charset=utf-8",
        "content-disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedFileName}`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);

route(
  "post",
  "/projects/:projectId/lineages/import-gedcom",
  async (c, { user, params, body }) => {
    const result = await importLineageGedcom(user.id, params.projectId, body);
    return c.json({ ok: true, data: result }, 201);
  },
);

route(
  "post",
  "/projects/:projectId/lineages/:lineageId/import-gedcom",
  async (c, { user, params, body }) => {
    const result = await replaceLineageGedcom(
      user.id,
      params.projectId,
      params.lineageId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

export default lineageRouter;

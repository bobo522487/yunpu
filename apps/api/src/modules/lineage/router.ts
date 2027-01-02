import { Hono } from "hono";
import { createContractBinder } from "../../lib/contract";
import {
  AppError,
  extractDatabaseError,
  tryMapDatabaseError,
} from "../../lib/errors";
import type { ApiEnv } from "../../types";
import type { GedcomImportStageEvent } from "../gedcom/gedcomTypes";
import {
  exportLineageGedcom,
  type GedcomImportSummary,
  importLineageGedcom,
  mergeLineageGedcom,
  previewLineageGedcom,
  replaceLineageGedcom,
} from "../gedcom/service";
import {
  commitExcelLineageImport,
  downloadExcelImportTemplate,
  previewExcelLineageImport,
} from "../tabular-import/service";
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

export function formatGedcomImportSseError(err: unknown): {
  code: string;
  message: string;
} {
  if (err instanceof AppError) {
    return { code: err.code, message: err.message };
  }
  const dbErr = extractDatabaseError(err);
  if (dbErr?.code === "57014") {
    return {
      code: "UNAVAILABLE",
      message: "数据库写入超时（57014），请重试",
    };
  }
  const mapped = tryMapDatabaseError(err);
  if (mapped) {
    return { code: mapped.code, message: mapped.message };
  }
  if (dbErr?.code) {
    const detail = dbErr.message ? `：${dbErr.message.slice(0, 200)}` : "";
    return {
      code: "INTERNAL",
      message: `数据库写入失败（${dbErr.code}）${detail}`,
    };
  }
  return {
    code: "INTERNAL",
    message:
      err instanceof Error ? err.message.slice(0, 300) : "导入失败，请稍后重试",
  };
}

function createGedcomImportSseResponse(
  runner: (
    onStage: (event: GedcomImportStageEvent) => void,
  ) => Promise<GedcomImportSummary>,
): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (eventName: string, payload: unknown) => {
        controller.enqueue(
          encoder.encode(
            `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`,
          ),
        );
      };
      let lastPhase: GedcomImportStageEvent["phase"] = "parse";
      try {
        const result = await runner((stageEvent) => {
          lastPhase = stageEvent.phase;
          send("stage", stageEvent);
        });
        send("complete", { ok: true, data: result });
      } catch (err) {
        const { code, message } = formatGedcomImportSseError(err);
        send("error", {
          code,
          message,
          phase: lastPhase,
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    },
  });
}

route(
  "post",
  "/projects/:projectId/lineages/preview-gedcom",
  async (c, { user, params, body }) => {
    const result = await previewLineageGedcom(user.id, params.projectId, body);
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/lineages/import-gedcom",
  async (c, { user, params, body }) => {
    const wantsSse = (c.req.header("accept") ?? "").includes(
      "text/event-stream",
    );
    if (wantsSse) {
      return createGedcomImportSseResponse((onStage) =>
        importLineageGedcom(user.id, params.projectId, body, { onStage }),
      );
    }
    const result = await importLineageGedcom(user.id, params.projectId, body);
    return c.json({ ok: true, data: result }, 201);
  },
);

route(
  "post",
  "/projects/:projectId/lineages/:lineageId/import-gedcom",
  async (c, { user, params, body }) => {
    const wantsSse = (c.req.header("accept") ?? "").includes(
      "text/event-stream",
    );
    if (wantsSse) {
      return createGedcomImportSseResponse((onStage) =>
        replaceLineageGedcom(
          user.id,
          params.projectId,
          params.lineageId,
          body,
          { onStage },
        ),
      );
    }
    const result = await replaceLineageGedcom(
      user.id,
      params.projectId,
      params.lineageId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/lineages/:lineageId/merge-gedcom",
  async (c, { user, params, body }) => {
    const wantsSse = (c.req.header("accept") ?? "").includes(
      "text/event-stream",
    );
    if (wantsSse) {
      return createGedcomImportSseResponse((onStage) =>
        mergeLineageGedcom(user.id, params.projectId, params.lineageId, body, {
          onStage,
        }),
      );
    }
    const result = await mergeLineageGedcom(
      user.id,
      params.projectId,
      params.lineageId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "get",
  "/projects/:projectId/lineages/import-excel/template",
  async (_c, { user, params }) => {
    const { fileName, bytes } = await downloadExcelImportTemplate(
      user.id,
      params.projectId,
    );
    const asciiFallback = "yunpu-census-template.xlsx";
    const encodedFileName = encodeURIComponent(fileName);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "content-type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "content-disposition": `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encodedFileName}`,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
      },
    });
  },
);

route(
  "post",
  "/projects/:projectId/lineages/import-excel/preview",
  async (c, { user, params, body }) => {
    const result = await previewExcelLineageImport(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

route(
  "post",
  "/projects/:projectId/lineages/import-excel/commit",
  async (c, { user, params, body }) => {
    const result = await commitExcelLineageImport(
      user.id,
      params.projectId,
      body,
    );
    return c.json({ ok: true, data: result });
  },
);

export default lineageRouter;

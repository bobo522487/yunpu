import {
  CensusTaskIdParamsSchema,
  CensusTaskQrSchema,
  CensusTaskSchema,
  CreateCensusTaskSchema,
  ErrorResponseSchema,
  okDataSchema,
  ProjectIdParamsSchema,
  UpdateCensusTaskSchema,
} from "@yunpu/shared";
import { z } from "zod";
import type { OpenApiOperation } from "./types";

const census = "apps/api/src/modules/census/router.ts";

export const CENSUS_OPERATIONS = [
  {
    method: "get",
    route: "/projects/:projectId/census/tasks",
    path: "/api/v1/projects/{projectId}/census/tasks",
    source: census,
    summary: "列出家族的采丁任务",
    params: ProjectIdParamsSchema,
    successStatus: 200,
    success: okDataSchema(z.object({ tasks: z.array(CensusTaskSchema) })),
    errors: ErrorResponseSchema,
  },
  {
    method: "post",
    route: "/projects/:projectId/census/tasks",
    path: "/api/v1/projects/{projectId}/census/tasks",
    source: census,
    summary: "创建采丁任务并生成小程序码",
    params: ProjectIdParamsSchema,
    body: CreateCensusTaskSchema,
    successStatus: 201,
    success: okDataSchema(
      z.object({
        task: CensusTaskSchema,
        qr: CensusTaskQrSchema,
      }),
    ),
    errors: ErrorResponseSchema,
  },
  {
    method: "patch",
    route: "/projects/:projectId/census/tasks/:taskId",
    path: "/api/v1/projects/{projectId}/census/tasks/{taskId}",
    source: census,
    summary: "更新采丁任务状态与配置",
    params: CensusTaskIdParamsSchema,
    body: UpdateCensusTaskSchema,
    successStatus: 200,
    success: okDataSchema(z.object({ task: CensusTaskSchema })),
    errors: ErrorResponseSchema,
  },
  {
    method: "get",
    route: "/projects/:projectId/census/tasks/:taskId/qr",
    path: "/api/v1/projects/{projectId}/census/tasks/{taskId}/qr",
    source: census,
    summary: "获取采丁任务小程序码",
    params: CensusTaskIdParamsSchema,
    successStatus: 200,
    success: okDataSchema(z.object({ qr: CensusTaskQrSchema })),
    errors: ErrorResponseSchema,
  },
] as const satisfies readonly OpenApiOperation[];

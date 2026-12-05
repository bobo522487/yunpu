import type { z } from "zod";

export type OpenApiOperation = {
  method: "get" | "post" | "patch" | "put" | "delete";
  route: string;
  path: string;
  source: string;
  summary: string;
  params?: z.ZodType;
  query?: z.ZodType;
  body?: z.ZodType;
  successStatus: number;
  successContentType?: string;
  success: z.ZodType;
  errors?: z.ZodType;
};

export const appSource = "apps/api/src/app.ts";
export const auth = "apps/api/src/modules/auth/router.ts";
export const account = "apps/api/src/modules/account/router.ts";
export const project = "apps/api/src/modules/project/router.ts";
export const personBinding = "apps/api/src/modules/person-binding/router.ts";
export const folder = "apps/api/src/modules/folder/router.ts";
export const lineage = "apps/api/src/modules/lineage/router.ts";
export const person = "apps/api/src/modules/person/router.ts";
export const article = "apps/api/src/modules/article/router.ts";
export const book = "apps/api/src/modules/book/router.ts";
export const media = "apps/api/src/media.ts";

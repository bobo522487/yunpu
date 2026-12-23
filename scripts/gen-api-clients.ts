/**
 * 跨端 OpenAPI 派生客户端生成器（ADR-0120）。
 *
 * 唯一输入真相源：
 *   - `contracts/openapi.json`
 *   - `scripts/miniprogram-routes.manifest.json`
 *
 * 产物：
 *   - `apps/web/src/lib/openapi.generated.ts`（Web 强类型路径/参数/请求体/响应契约映射）
 *   - `apps/miniprogram/lib/routes.js`（小程序动作映射与 Bearer 白名单，经 OpenAPI 存在性校验）
 *   - `apps/miniprogram/lib/generated/api-client.js`（小程序具名领域操作模块，ADR-0169）
 *   - `apps/miniprogram/lib/generated/api-client.d.ts`（小程序独立无外部依赖类型声明，供 checkJs 使用）
 *
 * 用法：
 *   `pnpm clients:gen`   写入产物
 *   `pnpm clients:check` 仅校验产物是否与输入一致（CI 用，不一致退出码 1）
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as Shared from "../packages/shared/src/index.ts";

interface JsonSchema {
  $ref?: string;
  type?: string | string[];
  enum?: unknown[];
  const?: unknown;
  anyOf?: JsonSchema[];
  oneOf?: JsonSchema[];
  allOf?: JsonSchema[];
  items?: JsonSchema | JsonSchema[];
  prefixItems?: JsonSchema[];
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: boolean | JsonSchema;
  propertyNames?: JsonSchema;
}

interface OpenApiParameter {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required?: boolean;
  schema?: JsonSchema;
}

interface OpenApiOperationDoc {
  parameters?: OpenApiParameter[];
  requestBody?: {
    content?: Record<string, { schema?: JsonSchema }>;
  };
  responses?: Record<
    string,
    {
      content?: Record<string, { schema?: JsonSchema }>;
    }
  >;
}

interface OpenApiSpec {
  paths: Record<string, Record<string, OpenApiOperationDoc>>;
  components?: {
    schemas?: Record<string, JsonSchema>;
  };
}

interface ManifestRouteSpec {
  name?: string;
  method: string;
  path: string;
  auth?: "required" | "optional";
}

interface ManifestUrlBuilderSpec {
  name: string;
  method: string;
  path: string;
}

interface MiniProgramManifest {
  actions: Record<string, ManifestRouteSpec>;
  urlBuilders?: ManifestUrlBuilderSpec[];
  allowedApiRoutes: ManifestRouteSpec[];
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const OPENAPI_PATH = join(repoRoot, "contracts/openapi.json");
const MANIFEST_PATH = join(
  repoRoot,
  "scripts/miniprogram-routes.manifest.json",
);

const PRODUCTS = {
  webTypes: "apps/web/src/lib/openapi.generated.ts",
  miniRoutes: "apps/miniprogram/lib/routes.js",
  miniApiClientJs: "apps/miniprogram/lib/generated/api-client.js",
  miniApiClientDts: "apps/miniprogram/lib/generated/api-client.d.ts",
} as const;

const IDENTIFIER_RE = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/;
const UUID_PARAM_PATTERN =
  "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

function isZodSchema(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    ("_zod" in value ||
      typeof (value as { safeParse?: unknown }).safeParse === "function")
  );
}

const sharedZodNames = new Set<string>(
  Object.entries(Shared)
    .filter(([, value]) => isZodSchema(value))
    .map(([name]) => name),
);

function formatPropKey(key: string): string {
  return IDENTIFIER_RE.test(key) ? key : JSON.stringify(key);
}

function literalToTs(value: unknown): string {
  if (typeof value === "string") {
    return JSON.stringify(value);
  }
  if (
    typeof value === "number" ||
    typeof value === "boolean" ||
    value === null
  ) {
    return String(value);
  }
  return "unknown";
}

function wrapUnionBranch(typeExpr: string): string {
  return typeExpr.includes(" & ") && !typeExpr.startsWith("(")
    ? `(${typeExpr})`
    : typeExpr;
}

type SchemaMode = "input" | "output";

function renderSchema(
  schema: JsonSchema | undefined,
  mode: SchemaMode,
  depth = 0,
  standalone = false,
): string {
  if (!schema || typeof schema !== "object") {
    return "unknown";
  }

  if (typeof schema.$ref === "string") {
    const refName = schema.$ref.replace("#/components/schemas/", "");
    if (standalone) {
      return `ApiComponents[${JSON.stringify(refName)}]`;
    }
    if (mode === "output" && sharedZodNames.has(refName)) {
      return `Shared.SchemaOutput<typeof Shared.${refName}>`;
    }
    return `OpenApiComponents[${JSON.stringify(refName)}]`;
  }

  if (schema.const !== undefined) {
    return literalToTs(schema.const);
  }

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.map(literalToTs).join(" | ");
  }

  const unionBranches = schema.anyOf ?? schema.oneOf;
  if (Array.isArray(unionBranches) && unionBranches.length > 0) {
    const rendered = [
      ...new Set(
        unionBranches.map((branch) =>
          wrapUnionBranch(renderSchema(branch, mode, depth, standalone)),
        ),
      ),
    ];
    return rendered.join(" | ");
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    return schema.allOf
      .map((branch) => `(${renderSchema(branch, mode, depth, standalone)})`)
      .join(" & ");
  }

  if (Array.isArray(schema.type)) {
    return [
      ...new Set(
        schema.type.map((t) =>
          renderSchema({ ...schema, type: t }, mode, depth, standalone),
        ),
      ),
    ].join(" | ");
  }

  switch (schema.type) {
    case "string":
      return "string";
    case "number":
    case "integer":
      return "number";
    case "boolean":
      return "boolean";
    case "null":
      return "null";
    case "array": {
      if (Array.isArray(schema.prefixItems) && schema.prefixItems.length > 0) {
        return `[${schema.prefixItems
          .map((item) => renderSchema(item, mode, depth, standalone))
          .join(", ")}]`;
      }
      if (Array.isArray(schema.items)) {
        return `[${schema.items
          .map((item) => renderSchema(item, mode, depth, standalone))
          .join(", ")}]`;
      }
      return `Array<${renderSchema(schema.items, mode, depth, standalone)}>`;
    }
    case "object": {
      return renderObjectSchema(schema, mode, depth, standalone);
    }
    default: {
      if (schema.properties || schema.additionalProperties !== undefined) {
        return renderObjectSchema(schema, mode, depth, standalone);
      }
      return "unknown";
    }
  }
}

function renderObjectSchema(
  schema: JsonSchema,
  mode: SchemaMode,
  depth: number,
  standalone = false,
): string {
  const properties = schema.properties ?? {};
  const entries = Object.entries(properties);
  const required = new Set(schema.required ?? []);

  let base = "";
  if (entries.length > 0) {
    const pad = " ".repeat((depth + 1) * 2);
    const closePad = " ".repeat(depth * 2);
    const lines = entries.map(([key, propSchema]) => {
      const opt = required.has(key) ? "" : "?";
      const propType = renderSchema(propSchema, mode, depth + 1, standalone);
      return `${pad}${formatPropKey(key)}${opt}: ${propType};`;
    });
    base = `{\n${lines.join("\n")}\n${closePad}}`;
  }

  const keyType = schema.propertyNames
    ? renderSchema(schema.propertyNames, mode, depth, standalone)
    : "string";
  const effectiveKeyType =
    keyType === "unknown" || keyType.length === 0 ? "string" : keyType;

  let indexType = "";
  if (schema.additionalProperties === true) {
    indexType = `Record<${effectiveKeyType}, unknown>`;
  } else if (
    schema.additionalProperties &&
    typeof schema.additionalProperties === "object"
  ) {
    const valueType = renderSchema(
      schema.additionalProperties,
      mode,
      depth,
      standalone,
    );
    indexType = `Record<${effectiveKeyType}, ${valueType}>`;
  }

  if (base && indexType) {
    return `${base} & ${indexType}`;
  }
  if (base) {
    return base;
  }
  if (indexType) {
    return indexType;
  }
  return schema.additionalProperties === false
    ? "Record<string, never>"
    : "Record<string, unknown>";
}

function renderParametersObject(
  params: OpenApiParameter[],
  depth: number,
  standalone = false,
): string {
  if (params.length === 0) {
    return "undefined";
  }
  const pad = " ".repeat((depth + 1) * 2);
  const closePad = " ".repeat(depth * 2);
  const lines = params.map((param) => {
    const opt = param.in === "path" || param.required === true ? "" : "?";
    const typeExpr = renderSchema(param.schema, "input", depth + 1, standalone);
    return `${pad}${formatPropKey(param.name)}${opt}: ${typeExpr};`;
  });
  return `{\n${lines.join("\n")}\n${closePad}}`;
}

function isJsonOperation(op: OpenApiOperationDoc): boolean {
  const responses = op.responses ?? {};
  const successCode = Object.keys(responses)
    .filter((code) => code.startsWith("2"))
    .sort()[0];
  if (!successCode) {
    return false;
  }
  return Boolean(responses[successCode]?.content?.["application/json"]?.schema);
}

function renderResponseType(
  op: OpenApiOperationDoc,
  standalone = false,
): string {
  const responses = op.responses ?? {};
  const successCode = Object.keys(responses)
    .filter((code) => code.startsWith("2"))
    .sort()[0];
  if (!successCode) {
    return "void";
  }

  const content = responses[successCode]?.content ?? {};
  const jsonEntry = content["application/json"]?.schema;
  if (!jsonEntry) {
    return "never";
  }
  if (jsonEntry.$ref === "#/components/schemas/okOnlySchema") {
    return "void";
  }
  if (jsonEntry.properties?.data) {
    return renderSchema(jsonEntry.properties.data, "output", 3, standalone);
  }
  return renderSchema(jsonEntry, "output", 3, standalone);
}

function renderWebOpenApiTypes(spec: OpenApiSpec): string {
  const components = spec.components?.schemas ?? {};
  const componentLines = Object.entries(components).map(([name, schema]) => {
    const typeExpr = renderSchema(schema, "input", 1);
    return `  ${formatPropKey(name)}: ${typeExpr};`;
  });

  const pathBlocks = Object.entries(spec.paths).flatMap(([pathTemplate, ops]) => {
    const jsonOps = Object.entries(ops).filter(([, op]) => isJsonOperation(op));
    if (jsonOps.length === 0) {
      return [];
    }

    const methodBlocks = jsonOps.map(([method, op]) => {
      const upperMethod = method.toUpperCase();
      const allParams = op.parameters ?? [];
      const pathParams = allParams.filter((p) => p.in === "path");
      const queryParams = allParams.filter((p) => p.in === "query");
      const bodySchema =
        op.requestBody?.content?.["application/json"]?.schema;

      const paramsExpr = renderParametersObject(pathParams, 3);
      const queryExpr = renderParametersObject(queryParams, 3);
      const bodyExpr = bodySchema
        ? renderSchema(bodySchema, "input", 3)
        : "undefined";
      const responseExpr = renderResponseType(op);

      return [
        `    ${upperMethod}: {`,
        `      params: ${paramsExpr};`,
        `      query: ${queryExpr};`,
        `      body: ${bodyExpr};`,
        `      response: ${responseExpr};`,
        "    };",
      ].join("\n");
    });

    return [
      [
        `  ${JSON.stringify(pathTemplate)}: {`,
        ...methodBlocks,
        "  };",
      ].join("\n"),
    ];
  });

  const header = [
    "/**",
    " * 由 `contracts/openapi.json` 自动生成的 Web OpenAPI 类型映射（ADR-0120）。",
    " * 禁止手工编辑；修改服务端契约后请运行 `pnpm contract:export && pnpm clients:gen`。",
    " * CI 使用 `pnpm clients:check` 校验零漂移。",
    " */",
    "",
    "import type * as Shared from '@yunpu/shared';",
    "",
  ].join("\n");

  const body = [
    "export interface OpenApiComponents {",
    ...componentLines,
    "}",
    "",
    "export interface OpenApiOperations {",
    ...pathBlocks,
    "}",
    "",
    "export type OpenApiPath = keyof OpenApiOperations;",
    "",
    "export type OpenApiMethodForPath<P extends OpenApiPath> =",
    "  keyof OpenApiOperations[P] & string;",
    "",
  ].join("\n");

  return header + body;
}

function assertManifestAgainstOpenApi(
  manifest: MiniProgramManifest,
  spec: OpenApiSpec,
): void {
  const missing: string[] = [];
  const invalid: string[] = [];
  const seenNames = new Set<string>();
  const seenUrlNames = new Set<string>();

  for (const [actionName, route] of Object.entries(manifest.actions)) {
    const ops = spec.paths[route.path];
    const methodKey = route.method.toLowerCase();
    if (!ops || !ops[methodKey]) {
      missing.push(`actions.${actionName}: ${route.method} ${route.path}`);
    }
  }

  for (const builder of manifest.urlBuilders ?? []) {
    if (!IDENTIFIER_RE.test(builder.name)) {
      invalid.push(`urlBuilders invalid name: ${builder.name}`);
    } else if (seenUrlNames.has(builder.name)) {
      invalid.push(`urlBuilders duplicate name: ${builder.name}`);
    } else {
      seenUrlNames.add(builder.name);
    }
    const ops = spec.paths[builder.path];
    const methodKey = builder.method.toLowerCase();
    if (!ops || !ops[methodKey]) {
      missing.push(
        `urlBuilders.${builder.name}: ${builder.method} ${builder.path}`,
      );
    }
  }

  for (const route of manifest.allowedApiRoutes) {
    const ops = spec.paths[route.path];
    const methodKey = route.method.toLowerCase();
    if (!ops || !ops[methodKey]) {
      missing.push(`allowedApiRoutes: ${route.method} ${route.path}`);
    }
    if (!route.name || !IDENTIFIER_RE.test(route.name)) {
      invalid.push(
        `allowedApiRoutes invalid or missing name for ${route.method} ${route.path}: ${String(route.name)}`,
      );
    } else if (seenNames.has(route.name)) {
      invalid.push(`allowedApiRoutes duplicate name: ${route.name}`);
    } else {
      seenNames.add(route.name);
    }
    if (
      route.auth !== undefined &&
      route.auth !== "required" &&
      route.auth !== "optional"
    ) {
      invalid.push(
        `allowedApiRoutes invalid auth for ${route.name}: ${String(route.auth)}`,
      );
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `小程序路由清单包含未在 contracts/openapi.json 声明的接口：\n  - ${missing.join("\n  - ")}`,
    );
  }
  if (invalid.length > 0) {
    throw new Error(
      `小程序路由清单校验失败：\n  - ${invalid.join("\n  - ")}`,
    );
  }
}

function collectReferencedComponentNames(
  schema: JsonSchema | undefined,
  components: Record<string, JsonSchema>,
  acc: Set<string>,
): void {
  if (!schema || typeof schema !== "object") return;
  if (typeof schema.$ref === "string") {
    const refName = schema.$ref.replace("#/components/schemas/", "");
    if (!acc.has(refName)) {
      acc.add(refName);
      collectReferencedComponentNames(components[refName], components, acc);
    }
  }
  for (const branch of schema.anyOf ?? []) {
    collectReferencedComponentNames(branch, components, acc);
  }
  for (const branch of schema.oneOf ?? []) {
    collectReferencedComponentNames(branch, components, acc);
  }
  for (const branch of schema.allOf ?? []) {
    collectReferencedComponentNames(branch, components, acc);
  }
  if (Array.isArray(schema.items)) {
    for (const item of schema.items) {
      collectReferencedComponentNames(item, components, acc);
    }
  } else {
    collectReferencedComponentNames(schema.items, components, acc);
  }
  for (const item of schema.prefixItems ?? []) {
    collectReferencedComponentNames(item, components, acc);
  }
  for (const prop of Object.values(schema.properties ?? {})) {
    collectReferencedComponentNames(prop, components, acc);
  }
  if (
    schema.additionalProperties &&
    typeof schema.additionalProperties === "object"
  ) {
    collectReferencedComponentNames(
      schema.additionalProperties,
      components,
      acc,
    );
  }
}

function extractPathParamNames(template: string): string[] {
  const names: string[] = [];
  const re = /\{([a-zA-Z0-9_]+)\}/g;
  let match = re.exec(template);
  while (match !== null) {
    names.push(match[1]);
    match = re.exec(template);
  }
  return names;
}

function renderMiniProgramApiClientJs(
  manifest: MiniProgramManifest,
  spec: OpenApiSpec,
): string {
  const jsonOps = manifest.allowedApiRoutes.filter((route) => {
    const op = spec.paths[route.path]?.[route.method.toLowerCase()];
    return Boolean(op && isJsonOperation(op));
  });

  const urlLines = (manifest.urlBuilders ?? []).map((builder) => {
    const paramNames = extractPathParamNames(builder.path);
    const sig =
      paramNames.length > 0 ? "(apiBaseUrl, params)" : "(apiBaseUrl)";
    const pathExpr =
      paramNames.length > 0
        ? `buildPath(${JSON.stringify(builder.path)}, params)`
        : JSON.stringify(builder.path);
    return [
      `  ${builder.name}: function ${builder.name}${sig} {`,
      '    const base = String(apiBaseUrl || "").replace(/\\/+$/, "");',
      `    return base + ${pathExpr};`,
      "  },",
    ].join("\n");
  });

  const opLines: string[] = [];
  const isFreshLines: string[] = [];

  for (const route of jsonOps) {
    const name = route.name as string;
    const upperMethod = route.method.toUpperCase();
    const op = spec.paths[route.path][route.method.toLowerCase()];
    const allParams = op.parameters ?? [];
    const hasPath = allParams.some((p) => p.in === "path");
    const hasQuery = allParams.some((p) => p.in === "query");
    const hasBody = Boolean(
      op.requestBody?.content?.["application/json"]?.schema,
    );
    const templateLit = JSON.stringify(route.path);
    const pathExpr = hasPath ? `buildPath(${templateLit}, params)` : templateLit;

    if (upperMethod === "GET") {
      const fnName = route.auth === "optional" ? "optionalGet" : "get";
      if (hasPath && hasQuery) {
        opLines.push(
          `    ${name}: function ${name}(params, query, opts) {\n      return transport.${fnName}(${pathExpr}, cleanQuery(query), opts);\n    },`,
        );
        isFreshLines.push(
          `    ${name}: function ${name}(params, query) {\n      return typeof transport.isFresh === "function" ? transport.isFresh(${pathExpr}, cleanQuery(query)) : false;\n    },`,
        );
      } else if (hasPath) {
        opLines.push(
          `    ${name}: function ${name}(params, opts) {\n      return transport.${fnName}(${pathExpr}, undefined, opts);\n    },`,
        );
        isFreshLines.push(
          `    ${name}: function ${name}(params) {\n      return typeof transport.isFresh === "function" ? transport.isFresh(${pathExpr}) : false;\n    },`,
        );
      } else if (hasQuery) {
        opLines.push(
          `    ${name}: function ${name}(query, opts) {\n      return transport.${fnName}(${pathExpr}, cleanQuery(query), opts);\n    },`,
        );
        isFreshLines.push(
          `    ${name}: function ${name}(query) {\n      return typeof transport.isFresh === "function" ? transport.isFresh(${pathExpr}, cleanQuery(query)) : false;\n    },`,
        );
      } else {
        opLines.push(
          `    ${name}: function ${name}(opts) {\n      return transport.${fnName}(${pathExpr}, undefined, opts);\n    },`,
        );
        isFreshLines.push(
          `    ${name}: function ${name}() {\n      return typeof transport.isFresh === "function" ? transport.isFresh(${pathExpr}) : false;\n    },`,
        );
      }
    } else {
      const methodLit = JSON.stringify(upperMethod);
      if (hasPath && hasBody) {
        opLines.push(
          `    ${name}: function ${name}(params, body) {\n      return transport.mutate(${methodLit}, ${pathExpr}, body);\n    },`,
        );
      } else if (hasPath) {
        opLines.push(
          `    ${name}: function ${name}(params) {\n      return transport.mutate(${methodLit}, ${pathExpr});\n    },`,
        );
      } else if (hasBody) {
        opLines.push(
          `    ${name}: function ${name}(body) {\n      return transport.mutate(${methodLit}, ${pathExpr}, body);\n    },`,
        );
      } else {
        opLines.push(
          `    ${name}: function ${name}() {\n      return transport.mutate(${methodLit}, ${pathExpr});\n    },`,
        );
      }
    }
  }

  return [
    "/**",
    " * 云谱小程序契约派生具名操作模块（ADR-0120 / ADR-0169）。",
    " * 由 `scripts/miniprogram-routes.manifest.json` + `contracts/openapi.json` 自动生成，禁止手改。",
    " * 更新请运行 `pnpm clients:gen`；CI 与单测用 `pnpm clients:check` 校验零漂移。",
    " */",
    "",
    "function buildPath(template, params) {",
    "  return template.replace(/\\{([a-zA-Z0-9_]+)\\}/g, function (_, key) {",
    "    const value = params && params[key];",
    '    if (value === undefined || value === null || value === "") {',
    '      throw new Error("缺少路径参数：" + key + "（" + template + "）");',
    "    }",
    "    return encodeURIComponent(String(value));",
    "  });",
    "}",
    "",
    "function cleanQuery(query) {",
    '  if (!query || typeof query !== "object") return undefined;',
    "  const out = {};",
    "  let hasAny = false;",
    "  const keys = Object.keys(query);",
    "  for (let i = 0; i < keys.length; i += 1) {",
    "    const key = keys[i];",
    "    const value = query[key];",
    '    if (value !== undefined && value !== null && value !== "") {',
    "      out[key] = value;",
    "      hasAny = true;",
    "    }",
    "  }",
    "  return hasAny ? out : undefined;",
    "}",
    "",
    "const urls = Object.freeze({",
    ...urlLines,
    "});",
    "",
    "function createMiniProgramApi(transport) {",
    "  const isFresh = {",
    ...isFreshLines,
    "  };",
    "",
    "  return {",
    ...opLines,
    "    isFresh: isFresh,",
    "    urls: urls,",
    "  };",
    "}",
    "",
    "module.exports = {",
    "  buildPath,",
    "  cleanQuery,",
    "  urls,",
    "  createMiniProgramApi,",
    "};",
    "",
  ].join("\n");
}

function renderMiniProgramApiClientDts(
  manifest: MiniProgramManifest,
  spec: OpenApiSpec,
): string {
  const allComponents = spec.components?.schemas ?? {};
  const jsonOps = manifest.allowedApiRoutes.filter((route) => {
    const op = spec.paths[route.path]?.[route.method.toLowerCase()];
    return Boolean(op && isJsonOperation(op));
  });

  const usedComponents = new Set<string>();
  for (const route of jsonOps) {
    const op = spec.paths[route.path][route.method.toLowerCase()];
    for (const p of op.parameters ?? []) {
      collectReferencedComponentNames(p.schema, allComponents, usedComponents);
    }
    const bodySchema = op.requestBody?.content?.["application/json"]?.schema;
    collectReferencedComponentNames(bodySchema, allComponents, usedComponents);
    const responses = op.responses ?? {};
    const successCode = Object.keys(responses)
      .filter((code) => code.startsWith("2"))
      .sort()[0];
    const respSchema = successCode
      ? responses[successCode]?.content?.["application/json"]?.schema
      : undefined;
    collectReferencedComponentNames(respSchema, allComponents, usedComponents);
  }

  const componentLines = [...usedComponents]
    .sort()
    .filter((name) => Boolean(allComponents[name]))
    .map((name) => {
      const typeExpr = renderSchema(allComponents[name], "input", 1, true);
      return `  ${formatPropKey(name)}: ${typeExpr};`;
    });

  const urlTypeLines = (manifest.urlBuilders ?? []).map((builder) => {
    const paramNames = extractPathParamNames(builder.path);
    const paramsType =
      paramNames.length > 0
        ? `{ ${paramNames.map((p) => `${formatPropKey(p)}: string`).join("; ")} }`
        : "";
    return paramNames.length > 0
      ? `  ${builder.name}: (apiBaseUrl: string, params: ${paramsType}) => string;`
      : `  ${builder.name}: (apiBaseUrl: string) => string;`;
  });

  const opTypeLines: string[] = [];
  const isFreshTypeLines: string[] = [];

  for (const route of jsonOps) {
    const name = route.name as string;
    const upperMethod = route.method.toUpperCase();
    const op = spec.paths[route.path][route.method.toLowerCase()];
    const allParams = op.parameters ?? [];
    const pathParams = allParams.filter((p) => p.in === "path");
    const queryParams = allParams.filter((p) => p.in === "query");
    const bodySchema = op.requestBody?.content?.["application/json"]?.schema;

    const paramsType = renderParametersObject(pathParams, 1, true);
    const queryType = renderParametersObject(queryParams, 1, true);
    const hasRequiredQuery = queryParams.some((p) => p.required === true);
    const queryOpt = hasRequiredQuery ? "" : "?";
    const bodyType = bodySchema
      ? renderSchema(bodySchema, "input", 1, true)
      : "undefined";
    const responseType = renderResponseType(op, true);
    const optsType =
      route.auth === "optional" ? "MiniProgramOptionalGetOptions" : "MiniProgramGetOptions";

    if (upperMethod === "GET") {
      if (pathParams.length > 0 && queryParams.length > 0) {
        opTypeLines.push(
          `  ${name}(params: ${paramsType}, query${queryOpt}: ${queryType}, opts?: ${optsType}): Promise<${responseType}>;`,
        );
        isFreshTypeLines.push(
          `  ${name}(params: ${paramsType}, query${queryOpt}: ${queryType}): boolean;`,
        );
      } else if (pathParams.length > 0) {
        opTypeLines.push(
          `  ${name}(params: ${paramsType}, opts?: ${optsType}): Promise<${responseType}>;`,
        );
        isFreshTypeLines.push(
          `  ${name}(params: ${paramsType}): boolean;`,
        );
      } else if (queryParams.length > 0) {
        opTypeLines.push(
          `  ${name}(query${queryOpt}: ${queryType}, opts?: ${optsType}): Promise<${responseType}>;`,
        );
        isFreshTypeLines.push(
          `  ${name}(query${queryOpt}: ${queryType}): boolean;`,
        );
      } else {
        opTypeLines.push(
          `  ${name}(opts?: ${optsType}): Promise<${responseType}>;`,
        );
        isFreshTypeLines.push(`  ${name}(): boolean;`);
      }
    } else {
      if (pathParams.length > 0 && bodySchema) {
        opTypeLines.push(
          `  ${name}(params: ${paramsType}, body: ${bodyType}): Promise<${responseType}>;`,
        );
      } else if (pathParams.length > 0) {
        opTypeLines.push(
          `  ${name}(params: ${paramsType}): Promise<${responseType}>;`,
        );
      } else if (bodySchema) {
        opTypeLines.push(
          `  ${name}(body: ${bodyType}): Promise<${responseType}>;`,
        );
      } else {
        opTypeLines.push(`  ${name}(): Promise<${responseType}>;`);
      }
    }
  }

  return [
    "/**",
    " * 云谱小程序契约派生具名操作模块类型声明（ADR-0120 / ADR-0169）。",
    " * 独立自包含、零外部依赖，由 `pnpm clients:gen` 生成，禁止手改。",
    " */",
    "",
    "export interface MiniProgramGetOptions {",
    "  fresh?: boolean;",
    "}",
    "",
    "export interface MiniProgramOptionalGetOptions extends MiniProgramGetOptions {",
    "  token?: string;",
    "}",
    "",
    "export interface MiniProgramApiTransport {",
    "  get(path: string, query?: Record<string, unknown>, opts?: MiniProgramGetOptions): Promise<any>;",
    "  optionalGet(path: string, query?: Record<string, unknown>, opts?: MiniProgramOptionalGetOptions): Promise<any>;",
    "  mutate(method: string, path: string, body?: unknown): Promise<any>;",
    "  isFresh?(path: string, query?: Record<string, unknown>): boolean;",
    "}",
    "",
    "export interface ApiComponents {",
    ...componentLines,
    "}",
    "",
    "export interface MiniProgramApiUrls {",
    ...urlTypeLines,
    "}",
    "",
    "export interface MiniProgramApiIsFresh {",
    ...isFreshTypeLines,
    "}",
    "",
    "export interface MiniProgramApi {",
    ...opTypeLines,
    "  isFresh: MiniProgramApiIsFresh;",
    "  urls: Readonly<MiniProgramApiUrls>;",
    "}",
    "",
    "export declare const urls: Readonly<MiniProgramApiUrls>;",
    "export declare function buildPath(template: string, params?: Record<string, unknown>): string;",
    "export declare function cleanQuery(query?: Record<string, unknown>): Record<string, unknown> | undefined;",
    "export declare function createMiniProgramApi(transport: MiniProgramApiTransport): MiniProgramApi;",
    "",
  ].join("\n");
}

function renderMiniProgramRoutes(manifest: MiniProgramManifest): string {
  const actionLines = Object.entries(manifest.actions).map(
    ([name, spec]) => `  ${formatPropKey(name)}: ${JSON.stringify(spec.path)},`,
  );

  const routeLines = manifest.allowedApiRoutes.map((spec) => {
    const methodJson = JSON.stringify(spec.method.toUpperCase());
    const templateJson = JSON.stringify(spec.path);
    const oneLine = `  Object.freeze({ method: ${methodJson}, template: ${templateJson} }),`;
    if (oneLine.length <= 80) {
      return oneLine;
    }
    const templateLine = `    template: ${templateJson},`;
    return [
      "  Object.freeze({",
      `    method: ${methodJson},`,
      ...(templateLine.length <= 80
        ? [templateLine]
        : ["    template:", `      ${templateJson},`]),
      "  }),",
    ].join("\n");
  });

  return [
    "/**",
    " * 云谱小程序动作与后端接口路径的单一真相源（ADR-0082 / ADR-0096 / ADR-0097 / ADR-0120）。",
    " * 由 `scripts/miniprogram-routes.manifest.json` + `contracts/openapi.json` 自动生成，禁止手改。",
    " * 更新请运行 `pnpm clients:gen`；CI 与单测用 `pnpm clients:check` 校验零漂移。",
    " */",
    "const ACTION_ROUTE_MAP = Object.freeze({",
    ...actionLines,
    "});",
    "",
    "const UUID_PARAM_PATTERN =",
    `  ${JSON.stringify(UUID_PARAM_PATTERN)};`,
    "",
    "/**",
    " * 小程序 Bearer 鉴权业务接口白名单声明（OpenAPI 模板格式）：",
    " * 仅放行只读阅览、本人绑定/短信核验、权限化人物创建/资料编辑与会话退出，",
    " * 严禁删除族人或修改/导出谱书。",
    " */",
    "const ALLOWED_API_ROUTE_SPECS = Object.freeze([",
    ...routeLines,
    "]);",
    "",
    "function compileTemplateToRegex(template) {",
    '  const escaped = template.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");',
    "  const pattern = escaped.replace(/\\\\\\{[a-zA-Z0-9_]+\\\\\\}/g, UUID_PARAM_PATTERN);",
    "  return new RegExp(`^${pattern}$`);",
    "}",
    "",
    "const COMPILED_ALLOWED_ROUTES = ALLOWED_API_ROUTE_SPECS.reduce((acc, spec) => {",
    "  if (!acc[spec.method]) {",
    "    acc[spec.method] = [];",
    "  }",
    "  acc[spec.method].push(compileTemplateToRegex(spec.template));",
    "  return acc;",
    "}, Object.create(null));",
    "",
    "/**",
    " * 小程序 Bearer 鉴权业务接口白名单校验。",
    " * 拦截路径穿越、查询串/片段注入与未声明接口。",
    " */",
    "function isAllowedMiniProgramApiPath(method, path) {",
    '  const upper = String(method || "GET").toUpperCase();',
    '  const rawPath = String(path || "");',
    '  if (!rawPath.startsWith("/api/v1/")) return false;',
    "  if (",
    '    rawPath.includes("..") ||',
    '    rawPath.includes("?") ||',
    '    rawPath.includes("#")',
    "  ) {",
    "    return false;",
    "  }",
    "",
    "  const matchers = COMPILED_ALLOWED_ROUTES[upper];",
    "  if (!matchers || matchers.length === 0) return false;",
    "  return matchers.some((regex) => regex.test(rawPath));",
    "}",
    "",
    "module.exports = {",
    "  ACTION_ROUTE_MAP,",
    "  ALLOWED_API_ROUTE_SPECS,",
    "  isAllowedMiniProgramApiPath,",
    "};",
    "",
  ].join("\n");
}

function main(): void {
  const checkOnly = process.argv.includes("--check");
  const spec = JSON.parse(readFileSync(OPENAPI_PATH, "utf8")) as OpenApiSpec;
  const manifest = JSON.parse(
    readFileSync(MANIFEST_PATH, "utf8"),
  ) as MiniProgramManifest;

  assertManifestAgainstOpenApi(manifest, spec);

  const products: Record<string, string> = {
    [PRODUCTS.webTypes]: renderWebOpenApiTypes(spec),
    [PRODUCTS.miniRoutes]: renderMiniProgramRoutes(manifest),
    [PRODUCTS.miniApiClientJs]: renderMiniProgramApiClientJs(manifest, spec),
    [PRODUCTS.miniApiClientDts]: renderMiniProgramApiClientDts(manifest, spec),
  };

  const stale: string[] = [];
  for (const [relativePath, content] of Object.entries(products)) {
    const absolutePath = join(repoRoot, relativePath);
    if (checkOnly) {
      let current = "";
      try {
        current = readFileSync(absolutePath, "utf8");
      } catch {
        current = "";
      }
      if (current !== content) {
        stale.push(relativePath);
      }
      continue;
    }
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
    console.log(`已生成 ${relativePath}`);
  }

  if (checkOnly && stale.length > 0) {
    console.error("以下客户端产物与 contracts/openapi.json 不一致：");
    for (const relativePath of stale) {
      console.error(`  - ${relativePath}`);
    }
    console.error("请运行 pnpm clients:gen 重新生成并提交。");
    process.exit(1);
  }
  if (checkOnly) {
    console.log("OpenAPI 派生客户端产物与契约一致。");
  }
}

main();

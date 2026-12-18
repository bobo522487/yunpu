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
  method: string;
  path: string;
}

interface MiniProgramManifest {
  actions: Record<string, ManifestRouteSpec>;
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
): string {
  if (!schema || typeof schema !== "object") {
    return "unknown";
  }

  if (typeof schema.$ref === "string") {
    const refName = schema.$ref.replace("#/components/schemas/", "");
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
          wrapUnionBranch(renderSchema(branch, mode, depth)),
        ),
      ),
    ];
    return rendered.join(" | ");
  }

  if (Array.isArray(schema.allOf) && schema.allOf.length > 0) {
    return schema.allOf
      .map((branch) => `(${renderSchema(branch, mode, depth)})`)
      .join(" & ");
  }

  if (Array.isArray(schema.type)) {
    return [
      ...new Set(
        schema.type.map((t) => renderSchema({ ...schema, type: t }, mode, depth)),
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
          .map((item) => renderSchema(item, mode, depth))
          .join(", ")}]`;
      }
      if (Array.isArray(schema.items)) {
        return `[${schema.items
          .map((item) => renderSchema(item, mode, depth))
          .join(", ")}]`;
      }
      return `Array<${renderSchema(schema.items, mode, depth)}>`;
    }
    case "object": {
      return renderObjectSchema(schema, mode, depth);
    }
    default: {
      if (schema.properties || schema.additionalProperties !== undefined) {
        return renderObjectSchema(schema, mode, depth);
      }
      return "unknown";
    }
  }
}

function renderObjectSchema(
  schema: JsonSchema,
  mode: SchemaMode,
  depth: number,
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
      const propType = renderSchema(propSchema, mode, depth + 1);
      return `${pad}${formatPropKey(key)}${opt}: ${propType};`;
    });
    base = `{\n${lines.join("\n")}\n${closePad}}`;
  }

  const keyType = schema.propertyNames
    ? renderSchema(schema.propertyNames, mode, depth)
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
    const valueType = renderSchema(schema.additionalProperties, mode, depth);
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
): string {
  if (params.length === 0) {
    return "undefined";
  }
  const pad = " ".repeat((depth + 1) * 2);
  const closePad = " ".repeat(depth * 2);
  const lines = params.map((param) => {
    const opt = param.in === "path" || param.required === true ? "" : "?";
    const typeExpr = renderSchema(param.schema, "input", depth + 1);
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

function renderResponseType(op: OpenApiOperationDoc): string {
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
    return renderSchema(jsonEntry.properties.data, "output", 3);
  }
  return renderSchema(jsonEntry, "output", 3);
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

  for (const [actionName, route] of Object.entries(manifest.actions)) {
    const ops = spec.paths[route.path];
    const methodKey = route.method.toLowerCase();
    if (!ops || !ops[methodKey]) {
      missing.push(`actions.${actionName}: ${route.method} ${route.path}`);
    }
  }

  for (const route of manifest.allowedApiRoutes) {
    const ops = spec.paths[route.path];
    const methodKey = route.method.toLowerCase();
    if (!ops || !ops[methodKey]) {
      missing.push(`allowedApiRoutes: ${route.method} ${route.path}`);
    }
  }

  if (missing.length > 0) {
    throw new Error(
      `小程序路由清单包含未在 contracts/openapi.json 声明的接口：\n  - ${missing.join("\n  - ")}`,
    );
  }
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

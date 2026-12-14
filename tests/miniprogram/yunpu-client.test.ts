import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { ACTION_ROUTE_MAP, isAllowedMiniProgramApiPath } =
  require("../../apps/miniprogram/lib/routes.js") as {
    ACTION_ROUTE_MAP: Record<string, string>;
    isAllowedMiniProgramApiPath: (method: string, path: string) => boolean;
  };
const { createYunpuClient, parseScanResult } =
  require("../../apps/miniprogram/lib/yunpu-client.js") as {
    createYunpuClient: (deps?: Record<string, unknown>) => {
      callAction: (
        action: string,
        body?: Record<string, unknown>,
      ) => Promise<{ statusCode: number; data: unknown }>;
      apiRequest: (opts: {
        method?: string;
        path: string;
        query?: Record<string, unknown>;
        body?: Record<string, unknown>;
        token?: string;
      }) => Promise<{ statusCode: number; data: unknown }>;
    };
    parseScanResult: (scanRes?: { path?: string; result?: string }) => {
      type: string;
      url: string;
      ticket?: string;
    };
  };

describe("miniprogram route manifest parity", () => {
  it("matches cloudfunctions/yunpu-auth-relay/index.js ACTION_ROUTE_MAP exactly", () => {
    const relayPath = resolve(
      __dirname,
      "../../apps/miniprogram/cloudfunctions/yunpu-auth-relay/index.js",
    );
    const source = readFileSync(relayPath, "utf8");
    const match =
      /const ACTION_ROUTE_MAP = Object\.freeze\((\{[\s\S]*?\})\);/.exec(source);
    expect(match).not.toBeNull();
    const relayMap = Function(
      `"use strict"; return (${match?.[1]});`,
    )() as Record<string, string>;
    expect(ACTION_ROUTE_MAP).toEqual(relayMap);
    expect(Object.keys(ACTION_ROUTE_MAP).sort()).toEqual([
      "confirm",
      "mpLogin",
      "mpSession",
      "scan",
      "smsSend",
    ]);
  });

  it("matches cloudfunctions/yunpu-auth-relay/index.js isAllowedApiPath parity across allow/deny matrix", () => {
    const relayPath = resolve(
      __dirname,
      "../../apps/miniprogram/cloudfunctions/yunpu-auth-relay/index.js",
    );
    const source = readFileSync(relayPath, "utf8");
    const start = source.indexOf("function isAllowedApiPath(");
    const end = source.indexOf("\nfunction buildQueryString(");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    const relayAllow = Function(
      `"use strict"; ${source.slice(start, end)}; return isAllowedApiPath;`,
    )() as (method: string, path: string) => boolean;

    const pid = "11111111-2222-3333-4444-555555555555";
    const bid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const cases: Array<[string, string, boolean]> = [
      ["GET", "/api/v1/projects", true],
      ["GET", `/api/v1/projects/${pid}/subgraph`, true],
      ["GET", `/api/v1/projects/${pid}/books/${bid}/editions`, true],
      ["PUT", `/api/v1/projects/${pid}/person-binding`, true],
      ["DELETE", `/api/v1/projects/${pid}/person-binding`, true],
      ["POST", `/api/v1/projects/${pid}/person-binding/sms/send`, true],
      ["POST", `/api/v1/projects/${pid}/person-binding/sms/verify`, true],
      ["POST", "/api/v1/auth/sign-out", true],
      ["GET", `/api/v1/projects/${pid}/subgraph?rootPersonId=1`, false],
      ["GET", `/api/v1/projects/${pid}/subgraph#frag`, false],
      ["GET", `/api/v1/projects/${pid}/../admin`, false],
      ["POST", `/api/v1/projects/${pid}/persons`, true],
      ["POST", `/api/v1/projects/${pid}/relatives`, true],
      ["PUT", `/api/v1/projects/${pid}/persons/${bid}/aggregate`, true],
      ["DELETE", `/api/v1/projects/${pid}/persons/${bid}`, false],
      ["POST", `/api/v1/projects/${pid}/books/${bid}/export`, false],
    ];
    for (const [method, path, expected] of cases) {
      expect(isAllowedMiniProgramApiPath(method, path)).toBe(expected);
      expect(relayAllow(method, path)).toBe(expected);
    }
  });
});

describe("isAllowedMiniProgramApiPath", () => {
  const pid = "11111111-2222-3333-4444-555555555555";
  const lid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";

  it("allows read-only lineage/book/person queries, self person-binding, and sign-out", () => {
    expect(isAllowedMiniProgramApiPath("GET", "/api/v1/projects")).toBe(true);
    expect(
      isAllowedMiniProgramApiPath("GET", `/api/v1/projects/${pid}/lineages`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath("GET", `/api/v1/projects/${pid}/subgraph`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "GET",
        `/api/v1/projects/${pid}/books/${lid}/editions`,
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "PUT",
        `/api/v1/projects/${pid}/person-binding`,
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "DELETE",
        `/api/v1/projects/${pid}/person-binding`,
      ),
    ).toBe(true);
    expect(isAllowedMiniProgramApiPath("POST", "/api/v1/auth/sign-out")).toBe(
      true,
    );
  });

  it("allows permission-gated person create/aggregate edit while blocking person delete, book mutations, exports, and path traversal", () => {
    expect(
      isAllowedMiniProgramApiPath("POST", `/api/v1/projects/${pid}/persons`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath("POST", `/api/v1/projects/${pid}/relatives`),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "PUT",
        `/api/v1/projects/${pid}/persons/${lid}/aggregate`,
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "DELETE",
        `/api/v1/projects/${pid}/persons/${lid}`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "PATCH",
        `/api/v1/projects/${pid}/persons/${lid}`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "DELETE",
        `/api/v1/projects/${pid}/books/${lid}`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "POST",
        `/api/v1/projects/${pid}/books/${lid}/export`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "GET",
        `/api/v1/projects/${pid}/../admin/users`,
      ),
    ).toBe(false);
  });
});

describe("createYunpuClient", () => {
  it("routes via wx.request when USE_CLOUD_RELAY is false and rejects unknown actions", async () => {
    const request = vi.fn(({ success }) => {
      success({
        statusCode: 200,
        data: { ok: true, data: { status: "scanned" } },
      });
    });
    const client = createYunpuClient({
      config: {
        USE_CLOUD_RELAY: false,
        API_BASE_URL: "https://yunpu-api.t-plus.com.cn/",
        CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
      },
      wxApi: { request },
    });

    const res = await client.callAction("scan", { ticket: "t_1" });
    expect(res.statusCode).toBe(200);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://yunpu-api.t-plus.com.cn/api/v1/auth/wechat/miniprogram/scan",
        method: "POST",
        data: { ticket: "t_1" },
      }),
    );

    await expect(client.callAction("not.a.route", {})).rejects.toThrow(
      "unknown_action:not.a.route",
    );
  });

  it("routes via wx.cloud.callFunction when USE_CLOUD_RELAY is true", async () => {
    const callFunction = vi.fn(({ success }) => {
      success({ result: { statusCode: 200, data: { ok: true } } });
    });
    const client = createYunpuClient({
      config: {
        USE_CLOUD_RELAY: true,
        API_BASE_URL: "https://yunpu-api.t-plus.com.cn",
        CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
      },
      wxApi: { cloud: { callFunction }, request: vi.fn() },
    });

    const res = await client.callAction("confirm", {
      ticket: "t_1",
      jsCode: "c_1",
    });
    expect(res.statusCode).toBe(200);
    expect(callFunction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "yunpu-auth-relay",
        data: { action: "confirm", body: { ticket: "t_1", jsCode: "c_1" } },
      }),
    );
  });

  it("sends Bearer Authorization header in direct apiRequest and enforces allowlist", async () => {
    const request = vi.fn(({ success }) => {
      success({
        statusCode: 200,
        data: { ok: true, data: { items: [] } },
      });
    });
    const client = createYunpuClient({
      config: {
        USE_CLOUD_RELAY: false,
        API_BASE_URL: "https://yunpu-api.t-plus.com.cn",
        CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
      },
      wxApi: { request },
    });

    await client.apiRequest({
      method: "GET",
      path: "/api/v1/projects/11111111-2222-3333-4444-555555555555/subgraph",
      query: { rootPersonId: "abc", upDepth: 3 },
      token: "signed.tok",
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://yunpu-api.t-plus.com.cn/api/v1/projects/11111111-2222-3333-4444-555555555555/subgraph?rootPersonId=abc&upDepth=3",
        method: "GET",
        header: expect.objectContaining({
          Authorization: "Bearer signed.tok",
        }),
      }),
    );

    await expect(
      client.apiRequest({
        method: "DELETE",
        path: "/api/v1/projects/11111111-2222-3333-4444-555555555555/persons/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        token: "signed.tok",
      }),
    ).rejects.toThrow("disallowed_api_path");
  });

  it("forwards mode='api' through cloud relay when USE_CLOUD_RELAY is true", async () => {
    const callFunction = vi.fn(({ success }) => {
      success({ result: { statusCode: 200, data: { ok: true, data: {} } } });
    });
    const client = createYunpuClient({
      config: {
        USE_CLOUD_RELAY: true,
        API_BASE_URL: "https://yunpu-api.t-plus.com.cn",
        CLOUD_FUNCTION_NAME: "yunpu-auth-relay",
      },
      wxApi: { cloud: { callFunction }, request: vi.fn() },
    });

    await client.apiRequest({
      method: "GET",
      path: "/api/v1/projects",
      token: "signed.tok",
    });
    expect(callFunction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "yunpu-auth-relay",
        data: expect.objectContaining({
          mode: "api",
          method: "GET",
          path: "/api/v1/projects",
          token: "signed.tok",
        }),
      }),
    );
  });
});

describe("parseScanResult", () => {
  it("parses wxCode path, fallback login URL, 6-digit shortCode, 24-hex ticket, and unknown strings", () => {
    expect(
      parseScanResult({ path: "pages/auth/confirm?scene=abc123" }),
    ).toEqual({
      type: "path",
      url: "/pages/auth/confirm?scene=abc123",
    });

    expect(
      parseScanResult({
        result:
          "https://yunpu.t-plus.com.cn/login?wx_ticket=0123456789abcdef01234567",
      }),
    ).toEqual({
      type: "auth",
      ticket: "0123456789abcdef01234567",
      url: "/pages/auth/confirm?ticket=0123456789abcdef01234567",
    });

    expect(parseScanResult({ result: "482916" })).toEqual({
      type: "auth",
      ticket: "482916",
      url: "/pages/auth/confirm?shortCode=482916",
    });

    expect(
      parseScanResult({ result: "https://example.com/unrelated" }),
    ).toEqual({
      type: "unknown",
      url: "",
    });
  });
});

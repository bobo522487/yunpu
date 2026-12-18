import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const {
  ACTION_ROUTE_MAP,
  ALLOWED_API_ROUTE_SPECS,
  isAllowedMiniProgramApiPath,
} = require("../../apps/miniprogram/lib/routes.js") as {
  ACTION_ROUTE_MAP: Record<string, string>;
  ALLOWED_API_ROUTE_SPECS: ReadonlyArray<{ method: string; template: string }>;
  isAllowedMiniProgramApiPath: (method: string, path: string) => boolean;
};
const { REQUEST_TIMEOUT_MS, createYunpuClient, parseScanResult } =
  require("../../apps/miniprogram/lib/yunpu-client.js") as {
    REQUEST_TIMEOUT_MS: number;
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

describe("miniprogram route manifest", () => {
  it("exposes only the public action whitelist", () => {
    expect(ACTION_ROUTE_MAP).toEqual({
      scan: "/api/v1/auth/wechat/miniprogram/scan",
      confirm: "/api/v1/auth/wechat/miniprogram/confirm",
      mpSession: "/api/v1/auth/wechat/miniprogram/session",
      mpLogin: "/api/v1/auth/wechat/miniprogram/login",
      smsSend: "/api/v1/auth/sms/send",
    });
  });

  it("allows only whitelisted methods/paths and rejects traversal, query strings and fragments", () => {
    const pid = "11111111-2222-3333-4444-555555555555";
    const bid = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
    const cases: Array<[string, string, boolean]> = [
      ["GET", "/api/v1/projects", true],
      ["GET", `/api/v1/projects/${pid}/subgraph`, true],
      ["GET", `/api/v1/projects/${pid}/books/${bid}/editions`, true],
      ["GET", `/api/v1/projects/${pid}/books/${bid}/editions/${bid}`, true],
      ["GET", `/api/v1/projects/${pid}/person-binding`, true],
      ["PUT", `/api/v1/projects/${pid}/person-binding`, false],
      ["DELETE", `/api/v1/projects/${pid}/person-binding`, false],
      ["POST", `/api/v1/projects/${pid}/person-binding/sms/send`, false],
      ["POST", `/api/v1/projects/${pid}/person-binding/sms/verify`, false],
      ["GET", "/api/v1/invites/preview", true],
      ["POST", "/api/v1/invites/submit-profile", true],
      ["POST", "/api/v1/invites/self-verify/sms/send", true],
      ["POST", "/api/v1/invites/self-verify/sms/verify", true],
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
        "GET",
        `/api/v1/projects/${pid}/person-binding`,
      ),
    ).toBe(true);
    expect(
      isAllowedMiniProgramApiPath(
        "PUT",
        `/api/v1/projects/${pid}/person-binding`,
      ),
    ).toBe(false);
    expect(
      isAllowedMiniProgramApiPath(
        "DELETE",
        `/api/v1/projects/${pid}/person-binding`,
      ),
    ).toBe(false);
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
  it("routes via wx.request and rejects unknown actions", async () => {
    const request = vi.fn(({ success }) => {
      success({
        statusCode: 200,
        data: { ok: true, data: { status: "scanned" } },
      });
    });
    const client = createYunpuClient({
      config: {
        API_BASE_URL: "https://yunpu.t-plus.com.cn/",
      },
      wxApi: { request },
    });

    const res = await client.callAction("scan", { ticket: "t_1" });
    expect(res.statusCode).toBe(200);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://yunpu.t-plus.com.cn/api/v1/auth/wechat/miniprogram/scan",
        method: "POST",
        data: { ticket: "t_1" },
        timeout: REQUEST_TIMEOUT_MS,
      }),
    );

    await expect(client.callAction("not.a.route", {})).rejects.toThrow(
      "unknown_action:not.a.route",
    );
  });

  it("never uses wx.cloud.callFunction even when the runtime exposes it", async () => {
    const request = vi.fn(({ success }) => {
      success({ statusCode: 200, data: { ok: true, data: {} } });
    });
    const callFunction = vi.fn();
    const client = createYunpuClient({
      config: {
        API_BASE_URL: "https://yunpu.t-plus.com.cn",
      },
      wxApi: { request, cloud: { callFunction } },
    });

    await client.callAction("scan", { ticket: "t_1" });
    await client.apiRequest({ method: "GET", path: "/api/v1/projects" });

    expect(callFunction).not.toHaveBeenCalled();
    expect(request).toHaveBeenCalledTimes(2);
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
        API_BASE_URL: "https://yunpu.t-plus.com.cn",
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
        url: "https://yunpu.t-plus.com.cn/api/v1/projects/11111111-2222-3333-4444-555555555555/subgraph?rootPersonId=abc&upDepth=3",
        method: "GET",
        timeout: REQUEST_TIMEOUT_MS,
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

  it("rejects non-HTTPS baseUrl and incomplete wx runtime early", async () => {
    const request = vi.fn();
    const badUrlClient = createYunpuClient({
      config: { API_BASE_URL: "http://127.0.0.1:3001" },
      wxApi: { request },
    });
    await expect(badUrlClient.callAction("scan", {})).rejects.toThrow(
      "invalid_api_base_url",
    );
    await expect(
      badUrlClient.apiRequest({ method: "GET", path: "/api/v1/projects" }),
    ).rejects.toThrow("invalid_api_base_url");
    expect(request).not.toHaveBeenCalled();

    const badWxClient = createYunpuClient({
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
      wxApi: {},
    });
    await expect(badWxClient.callAction("scan", {})).rejects.toThrow(
      "wx_runtime_unavailable",
    );
    await expect(
      badWxClient.apiRequest({ method: "GET", path: "/api/v1/projects" }),
    ).rejects.toThrow("wx_runtime_unavailable");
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

describe("ADR-0095 miniprogram config envVersion routing", () => {
  const mpConfig = require("../../apps/miniprogram/config.js") as {
    API_BASE_URLS: { prod: string; dev: string };
    resolveRuntimeConfig: (
      wxApi?: unknown,
      overrides?: { envOverride?: string; baseUrlOverride?: string },
    ) => { env: string; envVersion: string; apiBaseUrl: string };
  };

  it("defaults to direct HTTPS mode and routes all envVersions to prod", () => {
    expect(mpConfig.API_BASE_URLS).toEqual({
      prod: "https://yunpu.t-plus.com.cn",
      dev: "https://yunpu-dev.t-plus.com.cn",
    });

    const mkWx = (envVersion: string) => ({
      getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
    });

    expect(mpConfig.resolveRuntimeConfig(mkWx("release"))).toEqual({
      env: "prod",
      envVersion: "release",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
    expect(mpConfig.resolveRuntimeConfig(mkWx("trial"))).toEqual({
      env: "prod",
      envVersion: "trial",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
    expect(mpConfig.resolveRuntimeConfig(mkWx("develop"))).toEqual({
      env: "prod",
      envVersion: "develop",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
    // Fallback when runtime info is missing or throws
    expect(mpConfig.resolveRuntimeConfig(null)).toEqual({
      env: "prod",
      envVersion: "unknown",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
    expect(
      mpConfig.resolveRuntimeConfig({
        getAccountInfoSync: () => {
          throw new Error("unavailable");
        },
      }),
    ).toEqual({
      env: "prod",
      envVersion: "unknown",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
  });

  it("honors explicit envOverride and baseUrlOverride for local device debugging", () => {
    const mkWx = (envVersion: string) => ({
      getAccountInfoSync: () => ({ miniProgram: { envVersion } }),
    });
    expect(
      mpConfig.resolveRuntimeConfig(mkWx("develop"), { envOverride: "prod" }),
    ).toEqual({
      env: "prod",
      envVersion: "develop",
      apiBaseUrl: "https://yunpu.t-plus.com.cn",
    });
    expect(
      mpConfig.resolveRuntimeConfig(mkWx("release"), {
        baseUrlOverride: "https://custom.t-plus.com.cn/",
      }),
    ).toEqual({
      env: "prod",
      envVersion: "release",
      apiBaseUrl: "https://custom.t-plus.com.cn",
    });
  });

  it("dynamically routes createYunpuClient requests by wx envVersion", async () => {
    const request = vi.fn(({ success }) => {
      success({ statusCode: 200, data: { ok: true, data: {} } });
    });
    const devClient = createYunpuClient({
      config: mpConfig,
      wxApi: {
        getAccountInfoSync: () => ({ miniProgram: { envVersion: "develop" } }),
        request,
      },
    });
    await devClient.apiRequest({ method: "GET", path: "/api/v1/projects" });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: "https://yunpu.t-plus.com.cn/api/v1/projects",
      }),
    );
  });
});

describe("ADR-0096 cloud relay retirement", () => {
  it("removes yunpu-auth-relay, cloud init and relay configuration", () => {
    const root = resolve(__dirname, "../../apps/miniprogram");
    expect(existsSync(resolve(root, "cloudfunctions"))).toBe(false);

    const config = require("../../apps/miniprogram/config.js") as Record<
      string,
      unknown
    >;
    expect(config).not.toHaveProperty("USE_CLOUD_RELAY");
    expect(config).not.toHaveProperty("CLOUD_ENV_ID");
    expect(config).not.toHaveProperty("CLOUD_FUNCTION_NAME");

    const appSource = readFileSync(resolve(root, "app.js"), "utf8");
    expect(appSource).not.toMatch(/wx\.cloud/);
    const confirmSource = readFileSync(
      resolve(root, "pages/auth/confirm.js"),
      "utf8",
    );
    expect(confirmSource).not.toMatch(/USE_CLOUD_RELAY|yunpu-auth-relay/);

    const projectConfig = JSON.parse(
      readFileSync(resolve(root, "project.config.json"), "utf8"),
    ) as Record<string, unknown>;
    expect(projectConfig).not.toHaveProperty("cloudfunctionRoot");
  });
});

describe("Candidate 04 contract-driven route whitelist & X-Request-Id", () => {
  it("matches every ACTION_ROUTE_MAP and ALLOWED_API_ROUTE_SPECS entry against contracts/openapi.json", () => {
    const openapiPath = resolve(__dirname, "../../contracts/openapi.json");
    const openapi = JSON.parse(readFileSync(openapiPath, "utf8")) as {
      paths: Record<string, Record<string, unknown>>;
    };

    for (const [action, routePath] of Object.entries(ACTION_ROUTE_MAP)) {
      const ops = openapi.paths[routePath];
      expect(
        ops && Object.hasOwn(ops, "post"),
        `ACTION_ROUTE_MAP.${action} (${routePath}) must exist as POST in contracts/openapi.json`,
      ).toBe(true);
    }

    for (const spec of ALLOWED_API_ROUTE_SPECS) {
      const ops = openapi.paths[spec.template];
      const lowerMethod = spec.method.toLowerCase();
      expect(
        ops && Object.hasOwn(ops, lowerMethod),
        `ALLOWED_API_ROUTE_SPECS ${spec.method} ${spec.template} must exist in contracts/openapi.json`,
      ).toBe(true);
    }
  });

  it("propagates X-Request-Id header and returns response requestId or structured network error", async () => {
    const request = vi.fn(({ header, success }) => {
      expect(header["X-Request-Id"]).toBe("mp-req-fixed-1");
      success({
        statusCode: 200,
        header: { "x-request-id": "srv-req-99" },
        data: { ok: true, data: { items: [] } },
      });
    });

    const client = createYunpuClient({
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
      wxApi: { request },
      generateRequestId: () => "mp-req-fixed-1",
    });

    const res = (await client.apiRequest({
      method: "GET",
      path: "/api/v1/projects",
      token: "tok-1",
    })) as { statusCode: number; data: unknown; requestId?: string };
    expect(res.requestId).toBe("srv-req-99");

    const timeoutClient = createYunpuClient({
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
      wxApi: {
        request: ({ fail }: { fail: (e: unknown) => void }) =>
          fail({ errMsg: "request:fail timeout" }),
      },
      generateRequestId: () => "mp-req-timeout-2",
    });

    await expect(
      timeoutClient.apiRequest({ method: "GET", path: "/api/v1/projects" }),
    ).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "TIMEOUT",
      statusCode: 0,
      requestId: "mp-req-timeout-2",
    });
  });
});

import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { ACTION_ROUTE_MAP } =
  require("../../apps/miniprogram/lib/routes.js") as {
    ACTION_ROUTE_MAP: Record<string, string>;
  };
const { createYunpuClient, parseCensusLaunchOptions, parseScanResult } =
  require("../../apps/miniprogram/lib/yunpu-client.js") as {
    createYunpuClient: (deps?: Record<string, unknown>) => {
      callAction: (
        action: string,
        body?: Record<string, unknown>,
      ) => Promise<{ statusCode: number; data: unknown }>;
      ensureMpSession: (forceRefresh?: boolean) => Promise<string>;
      callCensusAuthed: (
        action: string,
        body?: Record<string, unknown>,
      ) => Promise<{ statusCode: number; data: unknown }>;
      clearSession: () => void;
    };
    parseCensusLaunchOptions: (options?: Record<string, string>) => {
      code: string;
      editSubmissionId: string;
    };
    parseScanResult: (scanRes?: { path?: string; result?: string }) => {
      type: string;
      url: string;
      ticket?: string;
      code?: string;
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
  });
});

describe("parseCensusLaunchOptions", () => {
  it("parses scene, code, encoded options.q URLs, malformed q, and editId", () => {
    expect(parseCensusLaunchOptions({ scene: "c_abc123" })).toEqual({
      code: "c_abc123",
      editSubmissionId: "",
    });

    expect(
      parseCensusLaunchOptions({
        code: "c_xyz",
        editId: "sub_001",
      }),
    ).toEqual({
      code: "c_xyz",
      editSubmissionId: "sub_001",
    });

    const encodedUrl = encodeURIComponent(
      "https://yunpu.t-plus.com.cn/census/mp?code=c_from_q&foo=1",
    );
    expect(parseCensusLaunchOptions({ q: encodedUrl })).toEqual({
      code: "c_from_q",
      editSubmissionId: "",
    });

    const encodedSceneUrl = encodeURIComponent(
      "https://yunpu.t-plus.com.cn/census/mp?scene=c_scene_q",
    );
    expect(parseCensusLaunchOptions({ q: encodedSceneUrl })).toEqual({
      code: "c_scene_q",
      editSubmissionId: "",
    });

    expect(parseCensusLaunchOptions({ q: "%E0%A4%A" })).toEqual({
      code: "",
      editSubmissionId: "",
    });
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

    const res = await client.callAction("census.inspect", { code: "c_1" });
    expect(res.statusCode).toBe(200);
    expect(callFunction).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "yunpu-auth-relay",
        data: { action: "census.inspect", body: { code: "c_1" } },
      }),
    );
  });

  it("caches mpToken across calls, deduplicates concurrent login, and retries once on 401", async () => {
    let loginCount = 0;
    const login = vi.fn(({ success }) => {
      loginCount += 1;
      success({ code: `js_code_${loginCount}` });
    });

    let listAttempts = 0;
    const request = vi.fn(({ url, data, success }) => {
      if (url.endsWith("/api/v1/census/mp/session")) {
        success({
          statusCode: 200,
          data: { ok: true, data: { mpToken: `tok_${data.jsCode}` } },
        });
        return;
      }
      if (url.endsWith("/api/v1/census/mp/my-submissions")) {
        listAttempts += 1;
        if (listAttempts === 1) {
          success({ statusCode: 401, data: { ok: false, message: "expired" } });
          return;
        }
        success({
          statusCode: 200,
          data: {
            ok: true,
            data: { submissions: [], usedToken: data.mpToken },
          },
        });
      }
    });

    const client = createYunpuClient({
      config: {
        USE_CLOUD_RELAY: false,
        API_BASE_URL: "https://yunpu-api.t-plus.com.cn",
      },
      wxApi: { login, request },
    });

    // Concurrent ensureMpSession calls share one wx.login
    const [t1, t2] = await Promise.all([
      client.ensureMpSession(),
      client.ensureMpSession(),
    ]);
    expect(t1).toBe("tok_js_code_1");
    expect(t2).toBe("tok_js_code_1");
    expect(login).toHaveBeenCalledTimes(1);

    // callCensusAuthed hits 401 with tok_js_code_1 -> refreshes to tok_js_code_2 -> succeeds
    const res = await client.callCensusAuthed("census.my.list", {
      code: "c_1",
    });
    expect(res.statusCode).toBe(200);
    expect(login).toHaveBeenCalledTimes(2);
    expect((res.data as { data: { usedToken: string } }).data.usedToken).toBe(
      "tok_js_code_2",
    );
  });
});

describe("parseScanResult", () => {
  it("parses wxCode path, fallback login URL, census fallback URL, 6-digit shortCode, 24-hex ticket, and unknown strings", () => {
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

    expect(
      parseScanResult({
        result: "https://yunpu.t-plus.com.cn/census/mp?code=c_abc123",
      }),
    ).toEqual({
      type: "census",
      code: "c_abc123",
      url: "/pages/census/entry?code=c_abc123",
    });

    expect(parseScanResult({ result: "482916" })).toEqual({
      type: "auth",
      ticket: "482916",
      url: "/pages/auth/confirm?ticket=482916",
    });

    expect(
      parseScanResult({ result: "https://example.com/unrelated" }),
    ).toEqual({
      type: "unknown",
      url: "",
    });
  });
});

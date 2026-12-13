import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { ACTION_ROUTE_MAP } =
  require("../../apps/miniprogram/lib/routes.js") as {
    ACTION_ROUTE_MAP: Record<string, string>;
  };
const { createYunpuClient, parseScanResult } =
  require("../../apps/miniprogram/lib/yunpu-client.js") as {
    createYunpuClient: (deps?: Record<string, unknown>) => {
      callAction: (
        action: string,
        body?: Record<string, unknown>,
      ) => Promise<{ statusCode: number; data: unknown }>;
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

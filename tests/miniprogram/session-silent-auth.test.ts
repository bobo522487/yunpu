import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const session = require("../../apps/miniprogram/lib/session.js") as {
  getStoredSession: () => {
    authenticated: boolean;
    token: string;
    user: Record<string, unknown> | null;
  };
  ensureMiniProgramSession: () => Promise<{
    authenticated: boolean;
    token: string;
    user: Record<string, unknown> | null;
    authError?: Record<string, unknown> | null;
  }>;
  loginWithPassword: (
    email: string,
    password: string,
  ) => Promise<{ token: string; expiresAt: string; user: unknown }>;
  getLastAuthDiagnostic: () => Record<string, unknown> | null;
};

type WxOptions = {
  storage?: Map<string, unknown>;
  loginCode?: string;
  loginFail?: boolean;
  onRequest?: (options: Record<string, unknown>) => void;
};

function installWx(opts: WxOptions = {}): Map<string, unknown> {
  const storage = opts.storage ?? new Map<string, unknown>();
  const wx = {
    getStorageSync: (key: string) => storage.get(key) ?? "",
    setStorageSync: (key: string, value: unknown) => {
      storage.set(key, value);
    },
    removeStorageSync: (key: string) => {
      storage.delete(key);
    },
    login: (options: {
      success?: (res: { code: string }) => void;
      fail?: (err: { errMsg: string }) => void;
    }) => {
      if (opts.loginFail) {
        options.fail?.({ errMsg: "login:fail" });
      } else {
        options.success?.({ code: opts.loginCode ?? "wx_code_1" });
      }
    },
    request: (options: Record<string, unknown>) => {
      opts.onRequest?.(options);
    },
  };
  vi.stubGlobal("wx", wx);
  return storage;
}

function respond(
  options: Record<string, unknown>,
  statusCode: number,
  data: unknown,
) {
  (options.success as (res: unknown) => void)({ statusCode, data });
}

function failRequest(options: Record<string, unknown>, errMsg: string) {
  (options.fail as (err: unknown) => void)({ errMsg });
}

describe("miniprogram session silent exchange degradation (ADR-0096 / A2)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns a structured authError and keeps diagnostics when the silent endpoint fails with 503", async () => {
    installWx({
      onRequest: (options) =>
        respond(options, 503, {
          ok: false,
          code: "UNAVAILABLE",
          message: "微信登录暂不可用，请使用短信或密码登录",
          details: { wechatReason: "unconfigured" },
        }),
    });

    const result = await session.ensureMiniProgramSession();
    expect(result.authenticated).toBe(false);
    expect(result.authError).toMatchObject({
      stage: "mp_session",
      statusCode: 503,
      code: "UNAVAILABLE",
      message: "微信登录暂不可用，请使用短信或密码登录",
    });
    expect(session.getLastAuthDiagnostic()).toMatchObject({
      stage: "mp_session",
      statusCode: 503,
      code: "UNAVAILABLE",
    });
  });

  it("records a network diagnostic when wx.request fails and still degrades to guest", async () => {
    installWx({
      onRequest: (options) => failRequest(options, "request:fail timeout"),
    });

    const result = await session.ensureMiniProgramSession();
    expect(result.authenticated).toBe(false);
    expect(result.authError).toMatchObject({
      stage: "mp_session",
      statusCode: 0,
      code: "TIMEOUT",
    });
    expect(session.getLastAuthDiagnostic()).toMatchObject({
      code: "TIMEOUT",
      message: "request:fail timeout",
    });
  });

  it("treats bound:false as an expected guest state without an error diagnostic", async () => {
    installWx({
      storage: new Map([
        ["yunpu_mp_last_auth_error_v1", '{"code":"OLD"}' as unknown],
      ]),
      onRequest: (options) =>
        respond(options, 200, {
          ok: true,
          data: { bound: false, token: null, expiresAt: null, user: null },
        }),
    });

    const result = await session.ensureMiniProgramSession();
    expect(result.authenticated).toBe(false);
    expect(result.authError).toBeNull();
    expect(session.getLastAuthDiagnostic()).toBeNull();
  });

  it("flags malformed bound payloads as UNEXPECTED_RESPONSE", async () => {
    installWx({
      onRequest: (options) =>
        respond(options, 200, {
          ok: true,
          data: { bound: true, token: "", expiresAt: "", user: null },
        }),
    });

    const result = await session.ensureMiniProgramSession();
    expect(result.authenticated).toBe(false);
    expect(result.authError).toMatchObject({
      stage: "mp_session",
      code: "UNEXPECTED_RESPONSE",
      message: "静默换态响应缺少令牌",
    });
  });

  it("records WX_LOGIN_UNAVAILABLE when wx.login yields no code", async () => {
    installWx({
      loginFail: true,
      onRequest: () => {
        throw new Error("request should not be sent without jsCode");
      },
    });

    const result = await session.ensureMiniProgramSession();
    expect(result.authenticated).toBe(false);
    expect(result.authError).toMatchObject({
      stage: "wx_login",
      code: "WX_LOGIN_UNAVAILABLE",
    });
  });

  it("keeps explicit password login usable after a silent exchange failure", async () => {
    const storage = installWx({
      onRequest: (options) => {
        const url = String(options.url ?? "");
        if (url.includes("/miniprogram/session")) {
          respond(options, 503, {
            ok: false,
            code: "UNAVAILABLE",
            message: "微信登录暂不可用",
          });
          return;
        }
        if (url.includes("/miniprogram/login")) {
          respond(options, 200, {
            ok: true,
            data: {
              token: "signed.tok",
              expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
              user: { id: "u1", name: "张三" },
              boundWechat: false,
            },
          });
          return;
        }
        failRequest(options, "unexpected url");
      },
    });

    const guest = await session.ensureMiniProgramSession();
    expect(guest.authenticated).toBe(false);

    const payload = await session.loginWithPassword(
      "member@example.com",
      "secret123",
    );
    expect(payload.token).toBe("signed.tok");
    expect(storage.get("yunpu_mp_bearer_token")).toBe("signed.tok");
    expect(session.getStoredSession().authenticated).toBe(true);
  });
});

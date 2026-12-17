import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { createMiniProgramSession } =
  require("../../apps/miniprogram/lib/session.js") as {
    createMiniProgramSession: (deps?: Record<string, unknown>) => {
      getStoredSession: () => {
        authenticated: boolean;
        token: string;
        user: Record<string, unknown> | null;
      };
      saveSession: (token: string, expiresAt: string, user: unknown) => void;
      clearSession: () => void;
      getActiveProjectId: () => string;
      setActiveProjectId: (id: string) => void;
      ensureMiniProgramSession: (opts?: { forceRefresh?: boolean }) => Promise<{
        authenticated: boolean;
        token: string;
        user: Record<string, unknown> | null;
        authError?: Record<string, unknown> | null;
      }>;
      loginWithSms: (
        phone: string,
        code: string,
      ) => Promise<{ token: string; expiresAt: string; user: unknown }>;
      loginWithPassword: (
        email: string,
        password: string,
      ) => Promise<{ token: string; expiresAt: string; user: unknown }>;
      sendLoginSmsCode: (phone: string) => Promise<unknown>;
      signOutMiniProgram: () => Promise<void>;
      authedGet: (
        path: string,
        query?: Record<string, unknown>,
      ) => Promise<unknown>;
      authedMutate: (
        method: string,
        path: string,
        body?: Record<string, unknown>,
      ) => Promise<unknown>;
      resolveActiveFamilyContext: () => Promise<{
        authenticated: boolean;
        session: {
          authenticated: boolean;
          token: string;
          user: Record<string, unknown> | null;
        };
        projects: Array<Record<string, unknown>>;
        activeProject: Record<string, unknown> | null;
        projectIndex: number;
        unauthorized?: boolean;
      }>;
    };
  };

type RequestOptions = {
  url: string;
  method: string;
  header?: Record<string, string>;
  data?: unknown;
  success?: (res: {
    statusCode: number;
    data: unknown;
    header?: Record<string, string>;
  }) => void;
  fail?: (err: { errMsg: string }) => void;
};

function createFakeRuntime(opts: {
  storage?: Map<string, unknown>;
  loginCode?: string;
  loginFail?: boolean;
  onRequest: (req: RequestOptions) => void;
}) {
  const storage = opts.storage ?? new Map<string, unknown>();
  const loginSpy = vi.fn(
    (callbacks: {
      success?: (res: { code: string }) => void;
      fail?: (err: { errMsg: string }) => void;
    }) => {
      if (opts.loginFail) {
        callbacks.fail?.({ errMsg: "login:fail" });
      } else {
        callbacks.success?.({ code: opts.loginCode ?? "wx_code_fresh" });
      }
    },
  );
  const requestSpy = vi.fn((req: RequestOptions) => {
    opts.onRequest(req);
  });

  const wxApi = {
    getStorageSync: (key: string) => storage.get(key) ?? "",
    setStorageSync: (key: string, value: unknown) => {
      storage.set(key, value);
    },
    removeStorageSync: (key: string) => {
      storage.delete(key);
    },
    login: loginSpy,
    request: requestSpy,
  };

  return { wxApi, storage, loginSpy, requestSpy };
}

describe("Candidate 04 deep miniprogram client session (zero global wx)", () => {
  const futureIso = () => new Date(Date.now() + 3_600_000).toISOString();

  it("preserves structured error code, statusCode, details, and requestId across authedGet, authedMutate, and login", async () => {
    const pid = "11111111-2222-3333-4444-555555555555";
    const { wxApi } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/invites/self-verify/sms/send")) {
          req.success?.({
            statusCode: 400,
            header: { "X-Request-Id": "srv-bind-400" },
            data: {
              ok: false,
              code: "VALIDATION",
              message: "该手机号与谱系中预留手机号不匹配",
              details: { field: "phone" },
            },
          });
          return;
        }
        if (req.url.includes("/miniprogram/login")) {
          req.success?.({
            statusCode: 403,
            header: { "x-request-id": "srv-login-403" },
            data: {
              ok: false,
              code: "ACCOUNT_LOCKED",
              message: "账号已锁定",
              details: { retryAfterSec: 120 },
            },
          });
          return;
        }
        req.success?.({
          statusCode: 404,
          header: { "x-request-id": "srv-get-404" },
          data: {
            ok: false,
            code: "NOT_FOUND",
            message: "家族不存在",
          },
        });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });
    session.saveSession("tok-valid", futureIso(), { id: "u1", name: "张三" });

    await expect(
      session.authedMutate(
        "POST",
        "/api/v1/invites/self-verify/sms/send",
        { personId: "p1" },
      ),
    ).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "VALIDATION",
      statusCode: 400,
      details: { field: "phone" },
      requestId: "srv-bind-400",
      message: "该手机号与谱系中预留手机号不匹配",
    });

    await expect(
      session.authedGet(`/api/v1/projects/${pid}`),
    ).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "NOT_FOUND",
      statusCode: 404,
      requestId: "srv-get-404",
    });

    await expect(
      session.loginWithSms("13800138000", "123456"),
    ).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "ACCOUNT_LOCKED",
      statusCode: 403,
      details: { retryAfterSec: 120 },
      requestId: "srv-login-403",
    });
  });

  it("transparently recovers from 401 via single silent exchange and deduplicates concurrent 401 refreshes", async () => {
    const pid = "11111111-2222-3333-4444-555555555555";
    let sessionExchangeCount = 0;

    const { wxApi, loginSpy } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          sessionExchangeCount += 1;
          // Simulate async microtask delay so concurrent 401s overlap
          Promise.resolve().then(() => {
            req.success?.({
              statusCode: 200,
              data: {
                ok: true,
                data: {
                  bound: true,
                  token: "tok-refreshed",
                  expiresAt: futureIso(),
                  user: { id: "u1", name: "陈明" },
                },
              },
            });
          });
          return;
        }

        const auth = req.header?.Authorization || "";
        if (auth === "Bearer tok-stale") {
          req.success?.({
            statusCode: 401,
            data: { ok: false, code: "UNAUTHORIZED", message: "token expired" },
          });
          return;
        }

        if (auth === "Bearer tok-refreshed") {
          req.success?.({
            statusCode: 200,
            data: {
              ok: true,
              data: {
                endpoint: req.url.includes("/lineages")
                  ? "lineages"
                  : "projects",
              },
            },
          });
          return;
        }

        req.fail?.({ errMsg: `unexpected auth: ${auth}` });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });
    session.saveSession("tok-stale", futureIso(), { id: "u1", name: "陈明" });

    const [res1, res2] = await Promise.all([
      session.authedGet("/api/v1/projects"),
      session.authedGet(`/api/v1/projects/${pid}/lineages`),
    ]);

    expect(res1).toEqual({ endpoint: "projects" });
    expect(res2).toEqual({ endpoint: "lineages" });
    expect(sessionExchangeCount).toBe(1);
    expect(loginSpy).toHaveBeenCalledTimes(1);
    expect(session.getStoredSession().token).toBe("tok-refreshed");
  });

  it("clears session and throws UNAUTHORIZED when 401 recovery fails or retry still returns 401", async () => {
    const { wxApi } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          req.success?.({
            statusCode: 200,
            data: {
              ok: true,
              data: { bound: false, token: null, expiresAt: null, user: null },
            },
          });
          return;
        }
        req.success?.({
          statusCode: 401,
          header: { "x-request-id": "srv-unauth-1" },
          data: { ok: false, code: "UNAUTHORIZED", message: "会话已失效" },
        });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });
    session.saveSession("tok-stale", futureIso(), { id: "u1" });

    await expect(session.authedGet("/api/v1/projects")).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "UNAUTHORIZED",
      statusCode: 401,
      requestId: "srv-unauth-1",
    });
    expect(session.getStoredSession().authenticated).toBe(false);
  });

  it("arbitrates active family context: guest, saved project match, fallback to first project, and 401 guest degradation", async () => {
    let mode: "guest" | "projects" | "unauth" = "guest";
    const { wxApi } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          req.success?.({
            statusCode: 200,
            data: {
              ok: true,
              data: { bound: false, token: null, expiresAt: null, user: null },
            },
          });
          return;
        }
        if (mode === "unauth") {
          req.success?.({
            statusCode: 401,
            data: { ok: false, code: "UNAUTHORIZED", message: "expired" },
          });
          return;
        }
        req.success?.({
          statusCode: 200,
          data: {
            ok: true,
            data: {
              items: [
                { id: "proj-1", name: "毛台陈氏", myRole: "owner" },
                { id: "proj-2", name: "桐梓支系", myRole: "viewer" },
              ],
            },
          },
        });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });

    // 1) Guest
    const guestCtx = await session.resolveActiveFamilyContext();
    expect(guestCtx.authenticated).toBe(false);
    expect(guestCtx.activeProject).toBeNull();

    // 2) Authenticated, no saved project -> falls back to index 0 and persists
    mode = "projects";
    session.saveSession("tok-ok", futureIso(), { id: "u1", name: "陈明" });
    const firstCtx = await session.resolveActiveFamilyContext();
    expect(firstCtx.authenticated).toBe(true);
    expect(firstCtx.projectIndex).toBe(0);
    expect(firstCtx.activeProject?.id).toBe("proj-1");
    expect(session.getActiveProjectId()).toBe("proj-1");

    // 3) Saved project matches index 1
    session.setActiveProjectId("proj-2");
    const secondCtx = await session.resolveActiveFamilyContext();
    expect(secondCtx.projectIndex).toBe(1);
    expect(secondCtx.activeProject?.id).toBe("proj-2");

    // 4) 401 when fetching projects degrades cleanly to guest
    mode = "unauth";
    const unauthCtx = await session.resolveActiveFamilyContext();
    expect(unauthCtx.authenticated).toBe(false);
    expect(unauthCtx.unauthorized).toBe(true);
    expect(unauthCtx.activeProject).toBeNull();
  });

  it("prevents an in-flight silent exchange from resurrecting session after signOutMiniProgram", async () => {
    let resolveExchange: (() => void) | null = null;
    const { wxApi, storage } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          resolveExchange = () => {
            req.success?.({
              statusCode: 200,
              data: {
                ok: true,
                data: {
                  bound: true,
                  token: "tok-stale-exchange",
                  expiresAt: futureIso(),
                  user: { id: "u1", name: "陈明" },
                },
              },
            });
          };
          return;
        }
        req.success?.({ statusCode: 200, data: { ok: true, data: {} } });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });

    const pending = session.ensureMiniProgramSession();
    await Promise.resolve();
    await Promise.resolve();
    await session.signOutMiniProgram();
    (resolveExchange as (() => void) | null)?.();

    const result = await pending;
    expect(result.authenticated).toBe(false);
    expect(session.getStoredSession().authenticated).toBe(false);
    expect(storage.get("yunpu_mp_signed_out")).toBe("1");
  });

  it("reuses a newly refreshed token directly when a stale concurrent 401 arrives later, and supports authedMutate 401 recovery", async () => {
    const pid = "11111111-2222-3333-4444-555555555555";
    let exchangeCount = 0;
    let releaseSlowStale401: (() => void) | null = null;

    const { wxApi } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          exchangeCount += 1;
          req.success?.({
            statusCode: 200,
            data: {
              ok: true,
              data: {
                bound: true,
                token: "tok-new",
                expiresAt: futureIso(),
                user: { id: "u1" },
              },
            },
          });
          return;
        }

        const auth = req.header?.Authorization || "";
        if (auth === "Bearer tok-old") {
          if (req.method === "PUT") {
            // Fast 401 triggers refresh immediately
            req.success?.({
              statusCode: 401,
              data: { ok: false, code: "UNAUTHORIZED", message: "expired" },
            });
            return;
          }
          // Slow 401 resolves AFTER PUT already refreshed and stored tok-new
          releaseSlowStale401 = () => {
            req.success?.({
              statusCode: 401,
              data: { ok: false, code: "UNAUTHORIZED", message: "expired" },
            });
          };
          return;
        }

        if (auth === "Bearer tok-new") {
          req.success?.({
            statusCode: 200,
            data: {
              ok: true,
              data: { okMethod: req.method },
            },
          });
          return;
        }

        req.fail?.({ errMsg: `unexpected token: ${auth}` });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });
    session.saveSession("tok-old", futureIso(), { id: "u1" });

    const slowGet = session.authedGet("/api/v1/projects");
    const fastMutate = await session.authedMutate(
      "PUT",
      `/api/v1/projects/${pid}/persons/22222222-3333-4444-5555-666666666666/aggregate`,
      { personId: "p1" },
    );
    expect(fastMutate).toEqual({ okMethod: "PUT" });
    expect(exchangeCount).toBe(1);

    // Now release the slow GET's stale 401 — it must reuse tok-new without wiping storage or re-exchanging
    (releaseSlowStale401 as (() => void) | null)?.();
    expect(await slowGet).toEqual({ okMethod: "GET" });
    expect(exchangeCount).toBe(1);
    expect(session.getStoredSession().token).toBe("tok-new");
  });

  it("surfaces TIMEOUT instead of UNAUTHORIZED when 401 silent refresh fails due to transient network error, and throws structured error in sendLoginSmsCode", async () => {
    const { wxApi } = createFakeRuntime({
      onRequest: (req) => {
        if (req.url.includes("/miniprogram/session")) {
          req.fail?.({ errMsg: "request:fail timeout" });
          return;
        }
        if (req.url.includes("/auth/sms/send")) {
          req.success?.({
            statusCode: 429,
            header: { "x-request-id": "srv-sms-429" },
            data: {
              ok: false,
              code: "RATE_LIMITED",
              message: "发送过于频繁",
            },
          });
          return;
        }
        req.success?.({
          statusCode: 401,
          data: { ok: false, code: "UNAUTHORIZED", message: "expired" },
        });
      },
    });

    const session = createMiniProgramSession({
      wxApi,
      config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    });
    session.saveSession("tok-old", futureIso(), { id: "u1" });

    await expect(session.authedGet("/api/v1/projects")).rejects.toMatchObject({
      name: "MiniProgramApiError",
      code: "TIMEOUT",
      statusCode: 0,
    });

    await expect(session.sendLoginSmsCode("13800138000")).rejects.toMatchObject(
      {
        name: "MiniProgramApiError",
        code: "RATE_LIMITED",
        statusCode: 429,
        requestId: "srv-sms-429",
      },
    );
  });
});

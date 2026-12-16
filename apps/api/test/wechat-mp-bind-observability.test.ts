import { beforeEach, expect, test, vi } from "vitest";
import { AppError } from "../src/lib/errors";

const dbState = vi.hoisted(() => ({
  results: [] as unknown[][],
  inserted: [] as unknown[],
}));

vi.mock("../src/lib/wechat-mp-gateway", () => ({
  defaultWechatMpGateway: {},
  createWechatMpGateway: vi.fn(),
  miniProgramQrErrorMessage: vi.fn(),
}));
vi.mock("../src/modules/auth/better-auth", () => ({
  authDb: {
    select: () => {
      const rows = dbState.results.shift() ?? [];
      const chain = {
        from: () => chain,
        where: () => chain,
        limit: async () => rows,
      };
      return chain;
    },
    insert: () => ({
      values: async (value: unknown) => {
        dbState.inserted.push(value);
      },
    }),
  },
  auth: {},
}));
vi.mock("../src/modules/auth/service", () => ({ signIn: vi.fn() }));
vi.mock("../src/modules/auth/session-issuer", () => ({
  issueSessionToken: vi.fn(async () => ({
    signedToken: "signed.tok",
    expiresAt: "2026-12-20T00:00:00.000Z",
    headers: new Headers(),
  })),
  issueSessionHeaders: vi.fn(async () => new Headers()),
  syntheticWechatEmail: vi.fn((id: string) => `wx_${id}@wechat.yunpu.internal`),
  toPublicEmail: vi.fn((email?: string | null) => String(email ?? "")),
}));
vi.mock("../src/modules/auth/sms-service", () => ({ signInWithSms: vi.fn() }));
vi.mock("../src/modules/auth/provisioning", () => ({
  provisionNewUser: vi.fn(),
  provisionWithInvite: vi.fn(),
  deleteAuthUser: vi.fn(),
}));

import {
  bindMiniProgramWechatAccount,
  exchangeMiniProgramSession,
} from "../src/modules/auth/wechat-mp-session";

beforeEach(() => {
  dbState.results = [];
  dbState.inserted = [];
});

function capturedLogs(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown>[] {
  const calls = spy.mock.calls as unknown[][];
  return calls.map((call) => {
    try {
      return JSON.parse(String(call[0])) as Record<string, unknown>;
    } catch {
      return {};
    }
  });
}

test("WeChat openid bind failure is logged with request, user and reason without throwing", async () => {
  const lines: string[] = [];
  const spy = vi.spyOn(console, "log").mockImplementation((line?: unknown) => {
    lines.push(String(line));
  });
  try {
    const bound = await bindMiniProgramWechatAccount(
      "11111111-2222-4333-8444-555555555555",
      "js_code_123",
      "req-bind-fail",
      {
        exchangeCode2Session: async () => {
          throw new AppError(
            "UNAUTHORIZED",
            "微信登录凭证校验失败，请重新进入小程序",
            401,
            { wechatReason: "wechat_rejected", errcode: 40029 },
          );
        },
      } as never,
    );
    expect(bound).toBe(false);

    const log = lines
      .map((line) => {
        try {
          return JSON.parse(line) as Record<string, unknown>;
        } catch {
          return {};
        }
      })
      .find((entry) => entry.event === "auth.wechat.mp_bind_failed");
    expect(log).toMatchObject({
      event: "auth.wechat.mp_bind_failed",
      request_id: "req-bind-fail",
      user_id: "11111111-2222-4333-8444-555555555555",
      result: "failed",
      error_code: "UNAUTHORIZED",
      wechat_reason: "wechat_rejected",
    });
    expect(JSON.stringify(log)).not.toContain("js_code_123");
  } finally {
    spy.mockRestore();
  }
});

test("bind succeeds and inserts the WeChat account when openid is unbound", async () => {
  dbState.results = [[]];
  const bound = await bindMiniProgramWechatAccount(
    "user-1",
    "js_code_ok",
    "req-bind-ok",
    {
      exchangeCode2Session: async () => ({ openid: "o_success" }),
    } as never,
  );
  expect(bound).toBe(true);
  expect(dbState.inserted).toHaveLength(1);
  expect(dbState.inserted[0]).toMatchObject({
    providerId: "wechat",
    accountId: "mp:o_success",
    userId: "user-1",
  });
});

test("bind conflict with another user is logged and not reported as success", async () => {
  dbState.results = [[{ userId: "other-user" }]];
  const spy = vi.spyOn(console, "log").mockImplementation(() => undefined);
  try {
    const bound = await bindMiniProgramWechatAccount(
      "user-1",
      "js_code_conflict",
      "req-bind-conflict",
      {
        exchangeCode2Session: async () => ({ openid: "o_conflict" }),
      } as never,
    );
    expect(bound).toBe(false);
    expect(dbState.inserted).toHaveLength(0);
    const log = capturedLogs(spy).find(
      (entry) => entry.event === "auth.wechat.mp_bind_failed",
    );
    expect(log).toMatchObject({
      request_id: "req-bind-conflict",
      user_id: "user-1",
      result: "failed",
      reason: "openid_bound_to_other_user",
      error_code: "CONFLICT",
    });
  } finally {
    spy.mockRestore();
  }
});

test("silent session returns bound:false for an unbound WeChat identity", async () => {
  dbState.results = [[]];
  const result = await exchangeMiniProgramSession(
    { jsCode: "wx_code_unbound" },
    { requestId: "req-unbound" },
    {
      exchangeCode2Session: async () => ({ openid: "o_unbound" }),
    } as never,
  );
  expect(result).toEqual({
    bound: false,
    token: null,
    expiresAt: null,
    user: null,
  });
});

test("silent session issues a bearer token for a bound WeChat identity", async () => {
  dbState.results = [
    [{ userId: "user-1" }],
    [
      {
        id: "user-1",
        email: "member@example.com",
        name: "张三",
        phoneNumber: "13800138000",
      },
    ],
  ];
  const result = await exchangeMiniProgramSession(
    { jsCode: "wx_code_bound" },
    { requestId: "req-bound" },
    {
      exchangeCode2Session: async () => ({ openid: "o_bound" }),
    } as never,
  );
  expect(result).toEqual({
    bound: true,
    token: "signed.tok",
    expiresAt: "2026-12-20T00:00:00.000Z",
    user: {
      id: "user-1",
      email: "member@example.com",
      name: "张三",
      phoneNumber: "13800138000",
    },
  });
});

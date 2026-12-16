import { expect, test, vi } from "vitest";
import { AppError } from "../src/lib/errors";

vi.mock("../src/lib/wechat-mp-gateway", () => ({
  defaultWechatMpGateway: {},
  createWechatMpGateway: vi.fn(),
  miniProgramQrErrorMessage: vi.fn(),
}));
vi.mock("../src/modules/auth/better-auth", () => ({
  authDb: {},
  auth: {},
}));
vi.mock("../src/modules/auth/service", () => ({ signIn: vi.fn() }));
vi.mock("../src/modules/auth/session-issuer", () => ({
  issueSessionToken: vi.fn(),
  toPublicEmail: vi.fn(),
}));
vi.mock("../src/modules/auth/sms-service", () => ({ signInWithSms: vi.fn() }));

import { bindMiniProgramWechatAccount } from "../src/modules/auth/wechat-mp-session";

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

import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

async function loadWechatService() {
  vi.stubEnv("WECHAT_PROVIDER", "miniprogram");
  vi.stubEnv("WECHAT_MP_APP_ID", "wx_test_app_id");
  vi.stubEnv("WECHAT_MP_APP_SECRET", "secret_test");
  vi.stubEnv("WECHAT_MP_ENV_VERSION", "trial");
  vi.stubEnv("WECHAT_MP_PAGE", "pages/auth/confirm");
  vi.resetModules();
  return await import("../src/modules/auth/wechat-service");
}

function stubWechatFetch(errcode: number, errmsg: string) {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({ access_token: "token_test", expires_in: 7200 }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    )
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ errcode, errmsg }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

test("85412 报出可操作的个人主体认证提示，而不是笼统的稍后重试", async () => {
  const { createWechatQrSession } = await loadWechatService();
  stubWechatFetch(85412, "personal entity not verified rid: test");
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line?: unknown) => {
    lines.push(String(line));
  });

  await expect(
    createWechatQrSession({ purpose: "login" }, "rid-85412"),
  ).rejects.toMatchObject({
    code: "INTERNAL",
    message: "微信小程序个人主体尚未完成微信认证，请在公众平台或服务商处完成认证后再试",
  });

  const entry = lines
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return {};
      }
    })
    .find((item) => item.event === "auth.wechat.mp_qr_failed");
  expect(entry).toMatchObject({
    result: "failed",
    reason: "85412:personal entity not verified rid: test",
    request_id: "rid-85412",
  });
});

test("41030 报出可操作的页面未发布提示", async () => {
  const { createWechatQrSession } = await loadWechatService();
  stubWechatFetch(41030, "invalid page");

  await expect(
    createWechatQrSession({ purpose: "login" }),
  ).rejects.toMatchObject({
    message:
      "微信小程序尚未发布目标页面，请将 WECHAT_MP_ENV_VERSION 设为 trial（体验版）或发布新版小程序后再试",
  });
});

test("未知 errcode 返回包含错误码与说明的诊断提示", async () => {
  const { createWechatQrSession } = await loadWechatService();
  stubWechatFetch(99999, "upstream busy");

  await expect(
    createWechatQrSession({ purpose: "login" }),
  ).rejects.toMatchObject({
    message: "生成微信小程序码失败（微信错误码 99999: upstream busy）",
  });
});

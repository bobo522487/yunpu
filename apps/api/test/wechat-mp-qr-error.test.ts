import { afterEach, expect, test, vi } from "vitest";
import {
  createWechatMpGateway,
  type WechatMpGatewayConfig,
} from "../src/lib/wechat-mp-gateway";
import {
  createWechatQrTicketService,
  type WechatTicketStore,
  type WechatVerificationRecord,
} from "../src/modules/auth/wechat-qr-ticket";

afterEach(() => {
  vi.restoreAllMocks();
});

function makeMpConfig(): WechatMpGatewayConfig {
  return {
    YUNPU_ENV: "test",
    BETTER_AUTH_URL: "http://127.0.0.1:3001",
    PUBLIC_WEB_URL: "https://yunpu.t-plus.com.cn",
    CORS_ORIGINS: ["https://yunpu.t-plus.com.cn"],
    WECHAT_PROVIDER: "miniprogram",
    WECHAT_APP_ID: undefined,
    WECHAT_APP_SECRET: undefined,
    WECHAT_MP_APP_ID: "wx_test_app_id",
    WECHAT_MP_APP_SECRET: "secret_test",
    WECHAT_MP_ENV_VERSION: "trial",
    WECHAT_MP_PAGE: "pages/auth/confirm",
    WECHAT_MP_QR_MODE: "wxacode",
  };
}

function makeInMemoryTicketStore(): WechatTicketStore {
  const byId = new Map<string, WechatVerificationRecord>();
  const byIdentifier = new Map<string, string>();
  return {
    async findByIdentifier(identifier) {
      const id = byIdentifier.get(identifier);
      return id ? (byId.get(id) ?? null) : null;
    },
    async insert(record) {
      byId.set(record.id, record);
      byIdentifier.set(record.identifier, record.id);
    },
    async updateValue(id, value) {
      const existing = byId.get(id);
      if (existing) byId.set(id, { ...existing, value });
    },
    async deleteById(id) {
      const existing = byId.get(id);
      if (!existing) return false;
      byId.delete(id);
      byIdentifier.delete(existing.identifier);
      return true;
    },
    async deleteByIdentifier(identifier) {
      const id = byIdentifier.get(identifier);
      if (id) byId.delete(id);
      byIdentifier.delete(identifier);
    },
  };
}

function makeQrService() {
  const mpConfig = makeMpConfig();
  return createWechatQrTicketService({
    store: makeInMemoryTicketStore(),
    getEnv: () => mpConfig as never,
  });
}

function makeErrorGateway(errcode: number, errmsg: string) {
  const fetchImpl = vi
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
  const logs: Array<Record<string, unknown>> = [];
  const gateway = createWechatMpGateway({
    getConfig: makeMpConfig,
    fetchImpl,
    logEvent: (entry) => {
      logs.push(entry as unknown as Record<string, unknown>);
    },
  });
  return { gateway, logs };
}

test("createWechatQrSession 透传 85412 个人主体认证提示并记录结构化日志", async () => {
  const { gateway, logs } = makeErrorGateway(
    85412,
    "personal entity not verified rid: test",
  );
  const service = makeQrService();

  await expect(
    service.createWechatQrSession({ purpose: "login" }, "rid-85412", gateway),
  ).rejects.toMatchObject({
    code: "INTERNAL",
    message:
      "微信小程序个人主体尚未完成微信认证，请在公众平台或服务商处完成认证后再试",
  });

  expect(
    logs.find((item) => item.event === "auth.wechat.mp_qr_failed"),
  ).toMatchObject({
    result: "failed",
    reason: "85412:personal entity not verified rid: test",
    request_id: "rid-85412",
  });
});

test("createWechatQrSession 透传 41030 页面未发布提示", async () => {
  const { gateway } = makeErrorGateway(41030, "invalid page");
  const service = makeQrService();

  await expect(
    service.createWechatQrSession({ purpose: "login" }, undefined, gateway),
  ).rejects.toMatchObject({
    message:
      "微信小程序尚未发布目标页面，请将 WECHAT_MP_ENV_VERSION 设为 trial（体验版）或发布新版小程序后再试",
  });
});

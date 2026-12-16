import { describe, expect, it, vi } from "vitest";
import { resolvePublicWebBaseUrl } from "../src/config";
import {
  createWechatMpGateway,
  miniProgramQrErrorMessage,
  type WechatMpGatewayConfig,
} from "../src/lib/wechat-mp-gateway";

function makeConfig(
  overrides: Partial<WechatMpGatewayConfig> = {},
): WechatMpGatewayConfig {
  return {
    YUNPU_ENV: "test",
    BETTER_AUTH_URL: "https://api.example.com",
    PUBLIC_WEB_URL: "https://yunpu.t-plus.com.cn",
    CORS_ORIGINS: ["https://yunpu.t-plus.com.cn"],
    WECHAT_PROVIDER: "miniprogram",
    WECHAT_APP_ID: undefined,
    WECHAT_APP_SECRET: undefined,
    WECHAT_MP_APP_ID: "wx_test_app_id",
    WECHAT_MP_APP_SECRET: "secret_test",
    WECHAT_MP_ENV_VERSION: "trial",
    WECHAT_MP_PAGE: "pages/auth/confirm",
    ...overrides,
  };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function pngResponse(bytes = Uint8Array.from([0x89, 0x50, 0x4e, 0x47])): Response {
  return new Response(bytes, {
    status: 200,
    headers: { "content-type": "image/png" },
  });
}

describe("resolvePublicWebBaseUrl", () => {
  it("prioritizes PUBLIC_WEB_URL, then CORS_ORIGINS, then BETTER_AUTH_URL", () => {
    expect(
      resolvePublicWebBaseUrl({
        PUBLIC_WEB_URL: "https://yunpu.t-plus.com.cn/",
        CORS_ORIGINS: ["http://127.0.0.1:3000"],
        BETTER_AUTH_URL: "https://api.example.com",
      }),
    ).toBe("https://yunpu.t-plus.com.cn");

    expect(
      resolvePublicWebBaseUrl({
        CORS_ORIGINS: ["https://yunpu.t-plus.com.cn/"],
        BETTER_AUTH_URL: "http://127.0.0.1:3001",
      }),
    ).toBe("https://yunpu.t-plus.com.cn");

    expect(
      resolvePublicWebBaseUrl({
        CORS_ORIGINS: [],
        BETTER_AUTH_URL: "https://api.example.com/",
      }),
    ).toBe("https://api.example.com");
  });
});

describe("WechatMpGateway", () => {
  it("caches access_token across calls and evicts cache on 40001/42001", async () => {
    const fetchImpl = vi
      .fn()
      // 1st QR: fetch token + fetch png
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "tok_1", expires_in: 7200 }),
      )
      .mockResolvedValueOnce(pngResponse())
      // 2nd QR: reuses cached token
      .mockResolvedValueOnce(pngResponse())
      // 3rd QR: WeChat rejects token with 40001 -> cache evicted
      .mockResolvedValueOnce(jsonResponse({ errcode: 40001, errmsg: "invalid credential" }))
      // 4th QR: fetches fresh token + succeeds
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "tok_2", expires_in: 7200 }),
      )
      .mockResolvedValueOnce(pngResponse());

    const logEvent = vi.fn();
    let clock = 1_700_000_000_000;
    const gw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl,
      logEvent,
      now: () => clock,
    });

    const dataUrl1 = await gw.fetchUnlimitedQr({ scene: "c_aaa" });
    expect(dataUrl1).toMatch(/^data:image\/png;base64,/);

    clock += 60_000;
    await gw.fetchUnlimitedQr({ scene: "c_bbb" });
    expect(fetchImpl).toHaveBeenCalledTimes(3);

    await expect(gw.fetchUnlimitedQr({ scene: "c_ccc" })).rejects.toMatchObject({
      code: "INTERNAL",
      message: miniProgramQrErrorMessage(40001),
    });
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "auth.wechat.mp_qr_failed",
        reason: "40001:invalid credential",
      }),
    );

    const dataUrl4 = await gw.fetchUnlimitedQr({ scene: "c_ddd" });
    expect(dataUrl4).toMatch(/^data:image\/png;base64,/);
    expect(fetchImpl).toHaveBeenCalledTimes(6);
  });

  it("maps 85412, 41030, and unknown errcodes with actionable messages", async () => {
    for (const [errcode, errmsg, expected] of [
      [
        85412,
        "personal entity not verified",
        "微信小程序个人主体尚未完成微信认证，请在公众平台或服务商处完成认证后再试",
      ],
      [
        41030,
        "invalid page",
        "微信小程序尚未发布目标页面，请将 WECHAT_MP_ENV_VERSION 设为 trial（体验版）或发布新版小程序后再试",
      ],
      [
        99999,
        "upstream busy",
        "生成微信小程序码失败（微信错误码 99999: upstream busy）",
      ],
    ] as const) {
      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          jsonResponse({ access_token: "tok", expires_in: 7200 }),
        )
        .mockResolvedValueOnce(jsonResponse({ errcode, errmsg }));
      const gw = createWechatMpGateway({
        getConfig: () => makeConfig(),
        fetchImpl,
        logEvent: vi.fn(),
      });
      await expect(
        gw.fetchUnlimitedQr({ scene: "s_1", requestId: `rid-${errcode}` }),
      ).rejects.toMatchObject({
        code: "INTERNAL",
        message: expected,
      });
    }
  });

  it("generateSceneQr returns miniprogram image on success and PUBLIC_WEB_URL + fallbackReason on failure", async () => {
    const okFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "tok", expires_in: 7200 }),
      )
      .mockResolvedValueOnce(pngResponse());
    const okGw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl: okFetch,
      logEvent: vi.fn(),
    });
    const okRes = await okGw.generateSceneQr({
      scene: "c_123",
      page: "pages/census/entry",
      fallbackPath: "/census/mp?code=c_123",
    });
    expect(okRes).toMatchObject({
      code: "c_123",
      mode: "miniprogram",
      fallbackReason: null,
    });
    expect(okRes.qrImageDataUrl).toMatch(/^data:image\/png;base64,/);

    const failFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "tok", expires_in: 7200 }),
      )
      .mockResolvedValueOnce(jsonResponse({ errcode: 41030, errmsg: "invalid page" }));
    const failGw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl: failFetch,
      logEvent: vi.fn(),
    });
    const failRes = await failGw.generateSceneQr({
      scene: "c_456",
      page: "pages/census/entry",
      fallbackPath: "/census/mp?code=c_456",
    });
    expect(failRes).toEqual({
      code: "c_456",
      qrUrl: "https://yunpu.t-plus.com.cn/census/mp?code=c_456",
      mode: "fallback",
      fallbackReason:
        "微信小程序尚未发布目标页面，请将 WECHAT_MP_ENV_VERSION 设为 trial（体验版）或发布新版小程序后再试",
    });
  });

  it("exchangeCode2Session enforces strict credentials by default and supports dev fallback only when opted in", async () => {
    const devLog = vi.fn();
    const devUnconfiguredGw = createWechatMpGateway({
      getConfig: () =>
        makeConfig({
          YUNPU_ENV: "development",
          WECHAT_PROVIDER: "dev",
          WECHAT_MP_APP_ID: undefined,
          WECHAT_MP_APP_SECRET: undefined,
        }),
      fetchImpl: vi.fn(),
      logEvent: devLog,
    });

    // Strict by default (auth login/bind): structured unavailability, not a bare 500
    await expect(
      devUnconfiguredGw.exchangeCode2Session("code_abc", {
        requestId: "rid-unconfigured",
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      status: 503,
      message: "微信登录暂不可用，请使用短信或密码登录",
      details: { wechatReason: "unconfigured" },
    });
    expect(devLog).toHaveBeenCalledWith({
      event: "auth.wechat.mp_code2session_failed",
      request_id: "rid-unconfigured",
      result: "failed",
      reason: "unconfigured",
    });

    // Opt-in dev fallback (census dev/test)
    await expect(
      devUnconfiguredGw.exchangeCode2Session("code_abc!", {
        allowDevFallback: true,
      }),
    ).resolves.toEqual({ openid: "dev_mp_code_abc" });

    // Production never allows dev fallback even if opted in
    const prodUnconfiguredGw = createWechatMpGateway({
      getConfig: () =>
        makeConfig({
          YUNPU_ENV: "production" as unknown as WechatMpGatewayConfig["YUNPU_ENV"],
          WECHAT_PROVIDER: "dev",
          WECHAT_MP_APP_ID: undefined,
          WECHAT_MP_APP_SECRET: undefined,
        }),
      fetchImpl: vi.fn(),
      logEvent: vi.fn(),
    });
    await expect(
      prodUnconfiguredGw.exchangeCode2Session("code_abc", {
        allowDevFallback: true,
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      details: { wechatReason: "unconfigured" },
    });

    // Live exchange success & failure
    const liveFetch = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ openid: "o_123", unionid: "u_456" }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ errcode: 40029, errmsg: "invalid code" }),
      );
    const liveLog = vi.fn();
    const liveGw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl: liveFetch,
      logEvent: liveLog,
    });
    await expect(liveGw.exchangeCode2Session("valid_code")).resolves.toEqual({
      openid: "o_123",
      unionid: "u_456",
    });
    await expect(
      liveGw.exchangeCode2Session("bad_code", {
        requestId: "rid-bad",
        logEventName: "census.mp.code2session_failed",
        unauthorizedMessage: "微信登录凭证校验失败，请重新进入小程序",
      }),
    ).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      message: "微信登录凭证校验失败，请重新进入小程序",
      details: { wechatReason: "wechat_rejected", errcode: 40029 },
    });
    expect(liveLog).toHaveBeenCalledWith({
      event: "census.mp.code2session_failed",
      request_id: "rid-bad",
      result: "failed",
      reason: "40029",
    });
  });

  it("classifies code2session timeouts and network failures as structured unavailability", async () => {
    const timeoutLog = vi.fn();
    const timeoutGw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl: vi
        .fn()
        .mockRejectedValue(
          new DOMException("The operation was aborted due to timeout", "TimeoutError"),
        ),
      logEvent: timeoutLog,
    });
    await expect(
      timeoutGw.exchangeCode2Session("code_timeout", {
        requestId: "rid-timeout",
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      status: 503,
      details: { wechatReason: "timeout" },
    });
    expect(timeoutLog).toHaveBeenCalledWith({
      event: "auth.wechat.mp_code2session_failed",
      request_id: "rid-timeout",
      result: "failed",
      reason: "timeout",
    });

    const networkLog = vi.fn();
    const networkGw = createWechatMpGateway({
      getConfig: () => makeConfig(),
      fetchImpl: vi.fn().mockRejectedValue(new Error("ECONNRESET")),
      logEvent: networkLog,
    });
    await expect(
      networkGw.exchangeCode2Session("code_network", {
        requestId: "rid-network",
      }),
    ).rejects.toMatchObject({
      code: "UNAVAILABLE",
      status: 503,
      details: { wechatReason: "network_error" },
    });
    expect(networkLog).toHaveBeenCalledWith({
      event: "auth.wechat.mp_code2session_failed",
      request_id: "rid-network",
      result: "failed",
      reason: "network_error",
    });
  });

  it("generateLoginQr auto-falls back on 85412/41030 with 10-min circuit breaker and recovers after TTL", async () => {
    let clock = 1_700_000_000_000;
    const fetchImpl = vi
      .fn()
      // 1st call: token + 85412
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "tok_1", expires_in: 7200 }),
      )
      .mockResolvedValueOnce(
        jsonResponse({ errcode: 85412, errmsg: "personal entity not verified" }),
      )
      // After 10 min TTL: reuses cached token + succeeds with PNG
      .mockResolvedValueOnce(pngResponse());

    const logEvent = vi.fn();
    const gw = createWechatMpGateway({
      getConfig: () => makeConfig({ WECHAT_MP_QR_MODE: "auto" }),
      fetchImpl,
      logEvent,
      now: () => clock,
    });

    const first = await gw.generateLoginQr({ ticket: "abc12345", requestId: "rid-1" });
    expect(first).toMatchObject({
      qrUrl: "https://yunpu.t-plus.com.cn/login?wx_ticket=abc12345",
      qrFallback: true,
    });
    expect(first.qrImageDataUrl).toBeUndefined();
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ event: "auth.wechat.mp_qr_fallback", reason: "85412" }),
    );

    // Within 10 minutes: zero upstream HTTP calls
    clock += 5 * 60 * 1000;
    const cached = await gw.generateLoginQr({ ticket: "def67890" });
    expect(cached).toMatchObject({
      qrUrl: "https://yunpu.t-plus.com.cn/login?wx_ticket=def67890",
      qrFallback: true,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);

    // After 10 minutes: retries WeChat and recovers sun code
    clock += 6 * 60 * 1000;
    const recovered = await gw.generateLoginQr({ ticket: "ghi11111" });
    expect(recovered.qrFallback).toBe(false);
    expect(recovered.qrImageDataUrl).toMatch(/^data:image\/png;base64,/);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it("generateLoginQr honors WECHAT_MP_QR_MODE=fallback (0 HTTP) and wxacode (throws on 85412), and auto still throws on 40001", async () => {
    const zeroFetch = vi.fn();
    const fallbackGw = createWechatMpGateway({
      getConfig: () => makeConfig({ WECHAT_MP_QR_MODE: "fallback" }),
      fetchImpl: zeroFetch,
      logEvent: vi.fn(),
    });
    const res = await fallbackGw.generateLoginQr({ ticket: "t_free" });
    expect(res).toMatchObject({
      qrUrl: "https://yunpu.t-plus.com.cn/login?wx_ticket=t_free",
      qrFallback: true,
    });
    expect(zeroFetch).not.toHaveBeenCalled();

    const strictFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok", expires_in: 7200 }))
      .mockResolvedValueOnce(jsonResponse({ errcode: 85412, errmsg: "personal entity not verified" }));
    const strictGw = createWechatMpGateway({
      getConfig: () => makeConfig({ WECHAT_MP_QR_MODE: "wxacode" }),
      fetchImpl: strictFetch,
      logEvent: vi.fn(),
    });
    await expect(strictGw.generateLoginQr({ ticket: "t_strict" })).rejects.toMatchObject({
      code: "INTERNAL",
      message: miniProgramQrErrorMessage(85412),
    });

    const badCredFetch = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: "tok", expires_in: 7200 }))
      .mockResolvedValueOnce(jsonResponse({ errcode: 40001, errmsg: "invalid credential" }));
    const autoGw = createWechatMpGateway({
      getConfig: () => makeConfig({ WECHAT_MP_QR_MODE: "auto" }),
      fetchImpl: badCredFetch,
      logEvent: vi.fn(),
    });
    await expect(autoGw.generateLoginQr({ ticket: "t_bad" })).rejects.toMatchObject({
      code: "INTERNAL",
      message: miniProgramQrErrorMessage(40001),
    });
  });
});

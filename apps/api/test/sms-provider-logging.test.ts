import { afterEach, expect, test, vi } from "vitest";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

async function loadAliyunProvider() {
  vi.stubEnv("SMS_PROVIDER", "aliyun");
  vi.stubEnv("SMS_ALIYUN_ACCESS_KEY_ID", "LTAI_test");
  vi.stubEnv("SMS_ALIYUN_ACCESS_KEY_SECRET", "secret_test");
  vi.stubEnv("SMS_ALIYUN_SIGN_NAME", "test-sign");
  vi.stubEnv("SMS_ALIYUN_TEMPLATE_CODE", "SMS_000001");
  vi.resetModules();
  const { getSmsProvider } = await import("../src/modules/auth/sms-provider");
  const provider = getSmsProvider();
  expect(provider.name).toBe("aliyun");
  return provider;
}

test("阿里云下发失败时把平台 Code/Message/RequestId 写入结构化日志", async () => {
  const provider = await loadAliyunProvider();
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        Code: "biz.FREQUENCY",
        Message: "check frequency failed",
        RequestId: "req-alibaba-1",
        Success: false,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);

  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line?: unknown) => {
    lines.push(String(line));
  });

  await expect(
    provider.send({
      phone: "13800138000",
      code: "271594",
      purpose: "login",
      expiresInSeconds: 300,
      requestId: "rid-local-1",
    }),
  ).rejects.toMatchObject({
    message: "短信发送失败，请稍后重试或改用其他登录方式",
  });

  const entry = lines
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return {};
      }
    })
    .find((item) => item.event === "auth.sms.provider_failed");
  expect(entry).toBeDefined();
  expect(entry).toMatchObject({
    event: "auth.sms.provider_failed",
    result: "failed",
    reason: "aliyun:biz.FREQUENCY",
    provider_code: "biz.FREQUENCY",
    provider_message: "check frequency failed",
    provider_request_id: "req-alibaba-1",
    http_status: 200,
    request_id: "rid-local-1",
  });
});

test("平台响应被脱敏，且用户可见错误不泄漏内部 Code/Message", async () => {
  const provider = await loadAliyunProvider();
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(
      JSON.stringify({
        Code: "InvalidAccessKeyId",
        Message: "access secret=supersecret invalid",
        Success: false,
      }),
      { status: 403, headers: { "content-type": "application/json" } },
    ),
  );
  vi.stubGlobal("fetch", fetchMock);

  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line?: unknown) => {
    lines.push(String(line));
  });

  let thrown: unknown;
  try {
    await provider.send({
      phone: "13800138000",
      code: "271594",
      purpose: "login",
      expiresInSeconds: 300,
    });
  } catch (error) {
    thrown = error;
  }

  const entry = lines
    .map((line) => {
      try {
        return JSON.parse(line);
      } catch {
        return {};
      }
    })
    .find((item) => item.event === "auth.sms.provider_failed");
  expect(entry).toMatchObject({
    provider_code: "InvalidAccessKeyId",
    http_status: 403,
  });
  expect(JSON.stringify(entry)).not.toContain("supersecret");
  expect(JSON.stringify(thrown)).not.toContain("InvalidAccessKeyId");
});

test("成功响应不写 provider_failed 日志", async () => {
  const provider = await loadAliyunProvider();
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ Code: "OK", Success: true }), {
      status: 200,
      headers: { "content-type": "application/json" },
    }),
  );
  vi.stubGlobal("fetch", fetchMock);

  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line?: unknown) => {
    lines.push(String(line));
  });

  await expect(
    provider.send({
      phone: "13800138000",
      code: "271594",
      purpose: "login",
      expiresInSeconds: 300,
    }),
  ).resolves.toEqual({});

  expect(
    lines.some((line) => line.includes('"event":"auth.sms.provider_failed"')),
  ).toBe(false);
});

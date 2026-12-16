import { describe, expect, test } from "vitest";
import { validateEnv } from "../src/env";

function makeProdEnv(
  overrides: Record<string, string | undefined> = {},
): Record<string, string | undefined> {
  return {
    YUNPU_ENV: "production",
    TRUST_PROXY: "true",
    DATABASE_URL: "postgres://genealogy_app:secret@postgres:5432/yunpu_prod",
    AUTH_DATABASE_URL: "postgres://auth_runtime:secret@postgres:5432/yunpu_prod",
    DATABASE_POOL_MAX: "6",
    AUTH_DATABASE_POOL_MAX: "4",
    BETTER_AUTH_SECRET: "production-secret-at-least-32-characters-long",
    BETTER_AUTH_URL: "https://yunpu.example.com",
    PUBLIC_WEB_URL: "https://yunpu.example.com",
    PORT: "3001",
    S3_ENDPOINT: "https://oss-cn-hangzhou-internal.aliyuncs.com",
    S3_REGION: "oss-cn-hangzhou",
    S3_BUCKET: "yunpu-prod-media",
    S3_ACCESS_KEY_ID: "ram-access-key",
    S3_SECRET_ACCESS_KEY: "ram-secret-key",
    S3_FORCE_PATH_STYLE: "false",
    YUNPU_CAPABILITY_TOKEN: "prod-capability-token",
    SMS_PROVIDER: "aliyun",
    SMS_ALIYUN_ACCESS_KEY_ID: "sms-key",
    SMS_ALIYUN_ACCESS_KEY_SECRET: "sms-secret",
    SMS_ALIYUN_SIGN_NAME: "云谱",
    SMS_ALIYUN_TEMPLATE_CODE: "SMS_123456",
    WECHAT_PROVIDER: "miniprogram",
    WECHAT_MP_APP_ID: "wx1234567890",
    WECHAT_MP_APP_SECRET: "wx-secret",
    ...overrides,
  };
}

describe("validateEnv production rules (ADR-0090)", () => {
  test("accepts valid production configuration with yunpu_prod, OSS virtual-hosted style, and pool limits", () => {
    const result = validateEnv(makeProdEnv());
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.data.YUNPU_ENV).toBe("production");
      expect(result.data.S3_FORCE_PATH_STYLE).toBe("false");
      expect(result.data.DATABASE_POOL_MAX).toBe(6);
      expect(result.data.AUTH_DATABASE_POOL_MAX).toBe(4);
    }
  });

  test("rejects mismatched database names between production and development", () => {
    const prodWithDevDb = validateEnv(
      makeProdEnv({
        DATABASE_URL: "postgres://genealogy_app:secret@postgres:5432/yunpu_dev",
      }),
    );
    expect(prodWithDevDb).toEqual({ ok: false, fields: ["DATABASE_URL"] });

    const devWithProdDb = validateEnv(
      makeProdEnv({
        YUNPU_ENV: "development",
        DATABASE_URL:
          "postgres://genealogy_app:secret@127.0.0.1:5432/yunpu_prod",
        AUTH_DATABASE_URL:
          "postgres://auth_runtime:secret@127.0.0.1:5432/yunpu_prod",
      }),
    );
    expect(devWithProdDb).toEqual({
      ok: false,
      fields: ["DATABASE_URL", "AUTH_DATABASE_URL"],
    });
  });

  test("enforces HTTPS URLs, TRUST_PROXY=true, and non-dev SMS/WeChat providers in production", () => {
    const result = validateEnv(
      makeProdEnv({
        TRUST_PROXY: "false",
        BETTER_AUTH_URL: "http://yunpu.example.com",
        PUBLIC_WEB_URL: "http://yunpu.example.com",
        SMS_PROVIDER: "console",
        WECHAT_PROVIDER: "dev",
      }),
    );
    expect(result).toEqual({
      ok: false,
      fields: [
        "TRUST_PROXY",
        "BETTER_AUTH_URL",
        "PUBLIC_WEB_URL",
        "SMS_PROVIDER",
        "WECHAT_PROVIDER",
      ],
    });
  });

  test("requires explicit WECHAT_PROVIDER in production to prevent implicit dev fallback", () => {
    expect(validateEnv(makeProdEnv({ WECHAT_PROVIDER: undefined }))).toEqual({
      ok: false,
      fields: ["WECHAT_PROVIDER"],
    });
    expect(validateEnv(makeProdEnv({ WECHAT_PROVIDER: "" }))).toEqual({
      ok: false,
      fields: ["WECHAT_PROVIDER"],
    });
  });

  test("rejects production miniprogram provider when AppID or AppSecret is missing", () => {
    expect(
      validateEnv(makeProdEnv({ WECHAT_MP_APP_SECRET: undefined })),
    ).toEqual({
      ok: false,
      fields: ["WECHAT_MP_APP_SECRET"],
    });
    expect(
      validateEnv(
        makeProdEnv({
          WECHAT_MP_APP_ID: undefined,
          WECHAT_MP_APP_SECRET: undefined,
        }),
      ),
    ).toEqual({
      ok: false,
      fields: ["WECHAT_MP_APP_ID", "WECHAT_MP_APP_SECRET"],
    });
  });

  test("requires WECHAT_APP credentials when production uses open_platform provider", () => {
    expect(
      validateEnv(
        makeProdEnv({
          WECHAT_PROVIDER: "open_platform",
          WECHAT_MP_APP_ID: undefined,
          WECHAT_MP_APP_SECRET: undefined,
          WECHAT_APP_ID: "wx-open-app",
          WECHAT_APP_SECRET: undefined,
        }),
      ),
    ).toEqual({ ok: false, fields: ["WECHAT_APP_SECRET"] });

    const valid = validateEnv(
      makeProdEnv({
        WECHAT_PROVIDER: "open_platform",
        WECHAT_MP_APP_ID: undefined,
        WECHAT_MP_APP_SECRET: undefined,
        WECHAT_APP_ID: "wx-open-app",
        WECHAT_APP_SECRET: "open-secret",
      }),
    );
    expect(valid.ok).toBe(true);
  });
});

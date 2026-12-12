import { describe, expect, it } from "vitest";
import {
  generateCensusTaskCode,
  hashCensusPasscode,
  isCensusTaskAcceptingSubmissions,
  normalizeCensusFieldConfig,
  resolvePublicWebBaseUrl,
  verifyCensusPasscode,
} from "../src/modules/census/task-policy";

describe("census task-policy 纯领域规则", () => {
  it("generateCensusTaskCode 生成满足微信 scene <= 32 限制的唯一短码", () => {
    const a = generateCensusTaskCode();
    const b = generateCensusTaskCode();
    expect(a).toMatch(/^c_[0-9a-f]{16}$/);
    expect(a.length).toBeLessThanOrEqual(32);
    expect(a).not.toBe(b);
  });

  it("hashCensusPasscode 与 verifyCensusPasscode 正确校验口令且抵御空格/错码", () => {
    const hash = hashCensusPasscode(" 8866 ");
    expect(hash).toBeTruthy();
    expect(hash).not.toContain("8866");
    expect(verifyCensusPasscode("8866", hash)).toBe(true);
    expect(verifyCensusPasscode(" 8866 ", hash)).toBe(true);
    expect(verifyCensusPasscode("8867", hash)).toBe(false);
    expect(verifyCensusPasscode("", hash)).toBe(false);
  });

  it("normalizeCensusFieldConfig 默认关闭身份证号采集", () => {
    expect(normalizeCensusFieldConfig(undefined)).toEqual({
      collectIdCard: false,
    });
    expect(normalizeCensusFieldConfig({})).toEqual({
      collectIdCard: false,
    });
    expect(normalizeCensusFieldConfig({ collectIdCard: true })).toEqual({
      collectIdCard: true,
    });
  });

  it("isCensusTaskAcceptingSubmissions 严格校验状态与截止时间", () => {
    const now = Date.parse("2026-12-11T12:00:00Z");
    expect(
      isCensusTaskAcceptingSubmissions(
        { status: "active", expiresAt: null },
        now,
      ),
    ).toBe(true);
    expect(
      isCensusTaskAcceptingSubmissions(
        { status: "active", expiresAt: "2026-12-12T00:00:00Z" },
        now,
      ),
    ).toBe(true);
    expect(
      isCensusTaskAcceptingSubmissions(
        { status: "active", expiresAt: "2026-12-11T11:59:59Z" },
        now,
      ),
    ).toBe(false);
    expect(
      isCensusTaskAcceptingSubmissions(
        { status: "paused", expiresAt: null },
        now,
      ),
    ).toBe(false);
    expect(
      isCensusTaskAcceptingSubmissions(
        { status: "closed", expiresAt: null },
        now,
      ),
    ).toBe(false);
  });

  it("resolvePublicWebBaseUrl prioritizes PUBLIC_WEB_URL, then CORS_ORIGINS, then BETTER_AUTH_URL", () => {
    expect(
      resolvePublicWebBaseUrl({
        PUBLIC_WEB_URL: "https://yunpu.t-plus.com.cn/",
        CORS_ORIGINS: ["http://127.0.0.1:3000"],
        BETTER_AUTH_URL: "https://yunpu-api.t-plus.com.cn",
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
        BETTER_AUTH_URL: "https://yunpu-api.t-plus.com.cn/",
      }),
    ).toBe("https://yunpu-api.t-plus.com.cn");
  });
});

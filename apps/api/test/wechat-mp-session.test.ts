import {
  WechatMpLoginInputSchema,
  WechatMpLoginResultSchema,
  WechatMpSessionInputSchema,
  WechatMpSessionResultSchema,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";
import {
  buildMiniProgramAccountCandidates,
  extractSignedTokenFromHeaders,
  toCanonicalMiniProgramAccountId,
} from "../src/modules/auth/wechat-mp-identity";

describe("WeChat Mini Program session & login contracts (ADR-0082)", () => {
  it("validates silent session exchange input and bound/unbound responses", () => {
    expect(WechatMpSessionInputSchema.parse({ jsCode: "wx_code_123" })).toEqual(
      { jsCode: "wx_code_123" },
    );
    expect(() => WechatMpSessionInputSchema.parse({ jsCode: "" })).toThrow();

    expect(
      WechatMpSessionResultSchema.parse({
        bound: false,
        token: null,
        expiresAt: null,
        user: null,
      }),
    ).toEqual({
      bound: false,
      token: null,
      expiresAt: null,
      user: null,
    });

    expect(
      WechatMpSessionResultSchema.parse({
        bound: true,
        token: "tok.sig",
        expiresAt: "2026-12-20T00:00:00.000Z",
        user: {
          id: "11111111-2222-4333-8444-555555555555",
          email: "member@example.com",
          name: "张三丰",
          phoneNumber: "13800138000",
        },
      }).bound,
    ).toBe(true);
  });

  it("validates SMS and password Mini Program login inputs and results", () => {
    const smsInput = WechatMpLoginInputSchema.parse({
      mode: "sms",
      phone: "13800138000",
      code: "123456",
      jsCode: "wx_code_456",
    });
    expect(smsInput.mode).toBe("sms");

    const pwdInput = WechatMpLoginInputSchema.parse({
      mode: "password",
      email: "member@example.com",
      password: "Password123!",
    });
    expect(pwdInput.mode).toBe("password");

    expect(() =>
      WechatMpLoginInputSchema.parse({
        mode: "sms",
        phone: "12345",
        code: "123456",
      }),
    ).toThrow();

    const result = WechatMpLoginResultSchema.parse({
      token: "tok.sig",
      expiresAt: "2026-12-20T00:00:00.000Z",
      user: {
        id: "11111111-2222-4333-8444-555555555555",
        email: "",
        name: "张翠山",
        phoneNumber: "13800138000",
      },
      boundWechat: true,
    });
    expect(result.boundWechat).toBe(true);
  });
});

describe("wechat-mp-identity helpers", () => {
  it("normalizes canonical accountId with unionid priority and mp: prefix fallback", () => {
    expect(
      toCanonicalMiniProgramAccountId({
        openid: "o_abc",
        unionid: "u_xyz",
      }),
    ).toBe("u_xyz");

    expect(
      toCanonicalMiniProgramAccountId({
        openid: "o_abc",
        unionid: null,
      }),
    ).toBe("mp:o_abc");

    expect(
      buildMiniProgramAccountCandidates({
        openid: "o_abc",
        unionid: "u_xyz",
      }),
    ).toEqual(["u_xyz", "mp:o_abc", "o_abc"]);

    expect(
      buildMiniProgramAccountCandidates({
        openid: "o_abc",
      }),
    ).toEqual(["mp:o_abc", "o_abc"]);
  });

  it("extracts signed session token from set-cookie and set-auth-token without duplicating sessions", () => {
    const cookieHeaders = new Headers();
    cookieHeaders.append(
      "set-cookie",
      "__Secure-better-auth.session_token=rawtok.sig%2B123; Max-Age=3600; Path=/; HttpOnly; Secure",
    );
    const fromCookie = extractSignedTokenFromHeaders(cookieHeaders);
    expect(fromCookie?.signedToken).toBe("rawtok.sig+123");
    expect(Date.parse(fromCookie?.expiresAt ?? "")).toBeGreaterThan(Date.now());

    const authHeaders = new Headers({
      "set-auth-token": "tok2.sig2",
    });
    expect(extractSignedTokenFromHeaders(authHeaders)?.signedToken).toBe(
      "tok2.sig2",
    );

    // Reject unsigned cookie values (no signature dot)
    const unsignedHeaders = new Headers({
      "set-cookie": "better-auth.session_token=unsigned_only; Path=/",
    });
    expect(extractSignedTokenFromHeaders(unsignedHeaders)).toBeNull();
  });
});

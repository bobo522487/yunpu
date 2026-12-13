import {
  WechatMpLoginInputSchema,
  WechatMpLoginResultSchema,
  WechatMpSessionInputSchema,
  WechatMpSessionResultSchema,
} from "@yunpu/shared";
import { describe, expect, it } from "vitest";

describe("WeChat Mini Program Bearer session contracts (ADR-0082)", () => {
  it("validates silent session exchange input and bound/unbound results", () => {
    expect(WechatMpSessionInputSchema.parse({ jsCode: "code_abc123" })).toEqual(
      { jsCode: "code_abc123" },
    );
    expect(() => WechatMpSessionInputSchema.parse({ jsCode: "   " })).toThrow();

    const unbound = WechatMpSessionResultSchema.parse({
      bound: false,
      token: null,
      expiresAt: null,
      user: null,
    });
    expect(unbound.bound).toBe(false);

    const bound = WechatMpSessionResultSchema.parse({
      bound: true,
      token: "tok123.sig456",
      expiresAt: "2026-12-20T00:00:00.000Z",
      user: {
        id: "01950000-0000-7000-8000-000000000001",
        email: "member@example.com",
        name: "张三丰",
        phoneNumber: "13800138000",
      },
    });
    expect(bound.bound).toBe(true);
    expect(bound.token).toBe("tok123.sig456");
  });

  it("validates SMS and password login inputs with optional jsCode", () => {
    const sms = WechatMpLoginInputSchema.parse({
      mode: "sms",
      phone: "13800138000",
      code: "123456",
      jsCode: "wx_code_1",
    });
    expect(sms.mode).toBe("sms");

    const pwd = WechatMpLoginInputSchema.parse({
      mode: "password",
      email: "user@example.com",
      password: "Password123!",
    });
    expect(pwd.mode).toBe("password");

    expect(() =>
      WechatMpLoginInputSchema.parse({
        mode: "sms",
        phone: "12345",
        code: "123456",
      }),
    ).toThrow();

    const result = WechatMpLoginResultSchema.parse({
      token: "tok123.sig456",
      expiresAt: "2026-12-20T00:00:00.000Z",
      user: {
        id: "01950000-0000-7000-8000-000000000001",
        email: "",
        name: "张翠山",
        phoneNumber: "13800138000",
      },
      boundWechat: true,
    });
    expect(result.boundWechat).toBe(true);
  });
});

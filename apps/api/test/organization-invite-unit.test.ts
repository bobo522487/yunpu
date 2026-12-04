import { describe, expect, test } from "vitest";
import { CreateInviteSchema } from "@yunpu/shared";
import {
  checkResendCooldown,
  maskInviteTarget,
  parseInviteTarget,
} from "../src/modules/organization/invite-helpers";

describe("CreateInviteSchema (ADR-0074 dual-track)", () => {
  test("accepts unified CN phone identifier", () => {
    const res = CreateInviteSchema.safeParse({
      identifier: "138-0013-8000",
      role: "editor",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.identifier).toBe("13800138000");
    }
  });

  test("accepts legacy email payload for backward compatibility", () => {
    const res = CreateInviteSchema.safeParse({
      email: "  ClanMember@Example.COM ",
      role: "viewer",
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.email).toBe("clanmember@example.com");
    }
  });

  test("accepts link/QR invite with maxUses, expiry, and approval toggle", () => {
    const res = CreateInviteSchema.safeParse({
      kind: "link",
      role: "viewer",
      expiresInHours: 168,
      maxUses: 50,
      requireApproval: true,
    });
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.kind).toBe("link");
      expect(res.data.maxUses).toBe(50);
      expect(res.data.requireApproval).toBe(true);
    }
  });

  test("accepts unlimited link invite (maxUses: null)", () => {
    const res = CreateInviteSchema.safeParse({
      kind: "link",
      role: "editor",
      maxUses: null,
      requireApproval: true,
    });
    expect(res.success).toBe(true);
  });

  test("rejects targeted invite without identifier, email, or phone", () => {
    const res = CreateInviteSchema.safeParse({ role: "viewer" });
    expect(res.success).toBe(false);
  });
});

describe("parseInviteTarget & maskInviteTarget", () => {
  test("distinguishes CN phone from email in unified identifier", () => {
    expect(parseInviteTarget({ identifier: "+86 139 1234 5678" })).toEqual({
      email: null,
      phone: "13912345678",
    });
    expect(parseInviteTarget({ identifier: "User@Yunpu.cn" })).toEqual({
      email: "user@yunpu.cn",
      phone: null,
    });
  });

  test("masks phone and email targets for cross-channel binding guidance", () => {
    expect(maskInviteTarget({ phone: "13800138000", email: null })).toEqual({
      expectedChannel: "phone",
      maskedTarget: "138****8000",
    });
    expect(
      maskInviteTarget({ phone: null, email: "zhangsan@example.com" }),
    ).toEqual({
      expectedChannel: "email",
      maskedTarget: "zh***n@example.com",
    });
  });
});

describe("checkResendCooldown", () => {
  test("allows resend when never sent or past 60s window", () => {
    expect(checkResendCooldown(null, 100_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
    const old = new Date(100_000 - 61_000).toISOString();
    expect(checkResendCooldown(old, 100_000)).toEqual({
      allowed: true,
      retryAfterSeconds: 0,
    });
  });

  test("blocks resend within 60s and returns remaining seconds", () => {
    const recent = new Date(100_000 - 25_000).toISOString();
    expect(checkResendCooldown(recent, 100_000)).toEqual({
      allowed: false,
      retryAfterSeconds: 35,
    });
  });
});

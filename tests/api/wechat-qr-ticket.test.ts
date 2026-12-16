import { describe, expect, it } from "vitest";
import type { WechatMpGateway } from "../../apps/api/src/lib/wechat-mp-gateway";
import {
  createWechatQrTicketService,
  type WechatTicketStore,
  type WechatVerificationRecord,
} from "../../apps/api/src/modules/auth/wechat-qr-ticket";

function createInMemoryTicketStore(): WechatTicketStore & {
  size: () => number;
} {
  const byId = new Map<string, WechatVerificationRecord>();
  const byIdentifier = new Map<string, string>();

  return {
    size: () => byId.size,
    async findByIdentifier(identifier) {
      const id = byIdentifier.get(identifier);
      return id ? (byId.get(id) ?? null) : null;
    },
    async insert(record) {
      byId.set(record.id, {
        id: record.id,
        identifier: record.identifier,
        value: record.value,
        expiresAt: record.expiresAt,
      });
      byIdentifier.set(record.identifier, record.id);
    },
    async updateValue(id, value) {
      const existing = byId.get(id);
      if (existing) {
        byId.set(id, { ...existing, value });
      }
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
      if (id) {
        byId.delete(id);
        byIdentifier.delete(identifier);
      }
    },
  };
}

function makeFakeMpGateway(overrides?: {
  qrFallback?: boolean;
  openid?: string;
  unionid?: string;
}): WechatMpGateway {
  return {
    getMode: () => "miniprogram",
    async generateLoginQr({ ticket }) {
      return {
        qrUrl: `https://example.test/mp/${ticket}`,
        qrImageDataUrl: overrides?.qrFallback
          ? undefined
          : "data:image/png;base64,abc",
        qrFallback: overrides?.qrFallback ?? false,
      };
    },
    async exchangeCode2Session() {
      return {
        openid: overrides?.openid ?? "openid_123456",
        unionid: overrides?.unionid,
      };
    },
  };
}

const fakeEnv = () =>
  ({
    YUNPU_ENV: "test",
    BETTER_AUTH_URL: "http://127.0.0.1:3001",
    WECHAT_PROVIDER: "miniprogram",
    WECHAT_MP_APP_ID: "wx_mp_test",
    WECHAT_MP_APP_SECRET: "secret_test",
  }) as ReturnType<typeof import("../../apps/api/src/config").config>;

describe("wechat-qr-ticket — QR & 6-digit short-code state machine", () => {
  it("runs full login lifecycle pending -> scanned -> confirmed -> atomic consume via shortCode", async () => {
    let clock = 1_700_000_000_000;
    const store = createInMemoryTicketStore();
    const svc = createWechatQrTicketService({
      store,
      getEnv: fakeEnv,
      now: () => clock,
      randomTicket: () => "aabbccddeeff001122334455",
      randomShortCode: () => "654321",
    });
    const gateway = makeFakeMpGateway({ qrFallback: true, openid: "o_9988" });

    const created = await svc.createWechatQrSession(
      { purpose: "login" },
      "req-1",
      gateway,
    );
    expect(created.shortCode).toBe("654321");
    expect(created.qrFallback).toBe(true);
    expect(store.size()).toBe(2); // ticket + shortCode mapping

    // pending
    const p1 = await svc.pollWechatQrStatus(created.ticket, async () => {
      throw new Error("should not login while pending");
    });
    expect(p1.status).toEqual({ status: "pending", mode: "miniprogram" });

    // scan via 6-digit shortCode
    const scanned = await svc.markMiniProgramQrScanned(
      "654321",
      "req-2",
      "ip1",
    );
    expect(scanned).toEqual({
      status: "scanned",
      purpose: "login",
      ticket: created.ticket,
    });

    // confirm via shortCode -> deletes shortCode mapping immediately
    const confirmed = await svc.confirmMiniProgramQr(
      { shortCode: "654321", jsCode: "code-1", nickname: "陈远" },
      "req-3",
      gateway,
      "ip1",
    );
    expect(confirmed).toEqual({ status: "confirmed", purpose: "login" });
    expect(store.size()).toBe(1); // shortCode removed, ticket remains until polled

    // poll atomically consumes ticket and invokes onConfirmedLogin
    const loginProfiles: unknown[] = [];
    const p2 = await svc.pollWechatQrStatus(created.ticket, async (profile) => {
      loginProfiles.push(profile);
      return {
        user: {
          id: "user-1",
          email: "",
          name: profile.nickname,
          phoneNumber: null,
        },
        headers: new Headers({ "x-test": "1" }),
      };
    });
    expect(p2.status.status).toBe("confirmed");
    expect(p2.status.auth?.user.name).toBe("陈远");
    expect(loginProfiles).toEqual([
      {
        wechatAccountId: "mp:o_9988",
        openid: "o_9988",
        unionid: null,
        nickname: "陈远",
        avatarUrl: null,
        inviteToken: undefined,
      },
    ]);
    expect(store.size()).toBe(0);

    // second poll after consume returns expired
    const p3 = await svc.pollWechatQrStatus(created.ticket, async () => {
      throw new Error("must not re-consume");
    });
    expect(p3.status.status).toBe("expired");
    clock += 1;
  });

  it("holds bind-purpose ticket on poll and atomically consumes it once in consumeConfirmedWechatTicket", async () => {
    const store = createInMemoryTicketStore();
    const svc = createWechatQrTicketService({
      store,
      getEnv: fakeEnv,
      now: () => 1_700_000_000_000,
      randomTicket: () => "bindticket00112233445566",
    });
    const gateway = makeFakeMpGateway({
      openid: "o_bind",
      unionid: "u_bind_01",
    });

    const created = await svc.createWechatQrSession(
      { purpose: "bind" },
      "req-b1",
      gateway,
    );
    await svc.confirmMiniProgramQr(
      { ticket: created.ticket, jsCode: "c-bind" },
      "req-b2",
      gateway,
    );

    // poll returns confirmed WITHOUT consuming or triggering login callback
    const polled = await svc.pollWechatQrStatus(created.ticket, async () => {
      throw new Error("bind ticket must not issue login session");
    });
    expect(polled.status).toEqual({
      status: "confirmed",
      mode: "miniprogram",
    });

    const consumed = await svc.consumeConfirmedWechatTicket(created.ticket);
    expect(consumed).toEqual({
      wechatAccountId: "u_bind_01",
      openid: "o_bind",
      unionid: "u_bind_01",
      nickname: "微信用户bind",
    });

    // second consume fails
    await expect(
      svc.consumeConfirmedWechatTicket(created.ticket),
    ).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("expires tickets after 300s TTL and enforces 10/min shortCode rate limit via shared limiter", async () => {
    let clock = 1_700_000_000_000;
    const store = createInMemoryTicketStore();
    const svc = createWechatQrTicketService({
      store,
      getEnv: fakeEnv,
      now: () => clock,
      randomTicket: () => "expiringticket0011223344",
    });
    const gateway = makeFakeMpGateway();

    const created = await svc.createWechatQrSession(
      { purpose: "login" },
      "req-e1",
      gateway,
    );

    // Advance past 5-minute TTL
    clock += 300_001;
    expect(await svc.markMiniProgramQrScanned(created.ticket)).toEqual({
      status: "expired",
    });
    const polled = await svc.pollWechatQrStatus(created.ticket, async () => {
      throw new Error("expired");
    });
    expect(polled.status.status).toBe("expired");
    expect(store.size()).toBe(0);

    // 10 failed 6-digit shortCode attempts lock the rate key for 60s
    for (let i = 0; i < 10; i += 1) {
      const res = await svc.markMiniProgramQrScanned("000000", undefined, "k1");
      expect(res.status).toBe("expired");
    }
    await expect(
      svc.markMiniProgramQrScanned("000000", undefined, "k1"),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });

    // After 60s window expires, attempts are allowed again
    clock += 60_001;
    expect(
      await svc.markMiniProgramQrScanned("000000", undefined, "k1"),
    ).toEqual({ status: "expired" });
  });
});

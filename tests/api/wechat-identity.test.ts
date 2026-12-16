import { describe, expect, it, vi } from "vitest";
import {
  buildWechatAccountCandidates,
  createWechatIdentityService,
  type WechatIdentityStore,
  type WechatIdentityUserRow,
} from "../../apps/api/src/modules/auth/wechat-identity";

function createInMemoryIdentityStore(initial?: {
  users?: WechatIdentityUserRow[];
  accounts?: Array<{ accountId: string; userId: string }>;
}) {
  const users = new Map<string, WechatIdentityUserRow>(
    (initial?.users ?? []).map((u) => [u.id, u]),
  );
  const accounts = [...(initial?.accounts ?? [])];

  const store: WechatIdentityStore = {
    async findLinkedUserId(candidateIds) {
      const hit = accounts.find((a) => candidateIds.includes(a.accountId));
      return hit?.userId ?? null;
    },
    async findUserById(userId) {
      return users.get(userId) ?? null;
    },
    async createUserWithWechatAccount(input) {
      users.set(input.userId, {
        id: input.userId,
        email: input.email,
        name: input.name,
        phoneNumber: null,
      });
      accounts.push({
        accountId: input.wechatAccountId,
        userId: input.userId,
      });
    },
    async insertWechatAccount(input) {
      accounts.push({
        accountId: input.wechatAccountId,
        userId: input.userId,
      });
    },
  };

  return { store, users, accounts };
}

describe("wechat-identity deep module (Candidate 06)", () => {
  it("builds unified candidate sets across unionid, mp:<openid>, and legacy bare openid", () => {
    expect(
      buildWechatAccountCandidates({
        wechatAccountId: "u_999",
        openid: "o_123",
        unionid: "u_999",
      }),
    ).toEqual(["u_999", "mp:o_123", "o_123"]);

    // Even when openid is not explicitly passed, mp:<openid> automatically includes legacy bare <openid>
    expect(
      buildWechatAccountCandidates({
        wechatAccountId: "mp:o_legacy",
      }),
    ).toEqual(["mp:o_legacy", "o_legacy"]);

    expect(
      buildWechatAccountCandidates({
        wechatAccountId: "dev_wx_abc",
      }),
    ).toEqual(["dev_wx_abc"]);
  });

  it("matches an existing user linked via legacy bare openid during QR login without creating a duplicate user", async () => {
    const { store, users, accounts } = createInMemoryIdentityStore({
      users: [
        {
          id: "user-legacy",
          email: "wx_o_abc@wechat.yunpu.local",
          name: "老用户",
          phoneNumber: "13800138000",
        },
      ],
      accounts: [{ accountId: "o_abc", userId: "user-legacy" }],
    });

    const issueSessionHeaders = vi.fn(async () => new Headers());
    const provisionNewUser = vi.fn(async () => {});
    const service = createWechatIdentityService({
      store,
      issueSessionHeaders,
      provisionNewUser,
      provisionWithInvite: vi.fn(async () => ({ accepted: false })),
      deleteAuthUser: vi.fn(async () => {}),
    });

    const result = await service.findOrCreateWechatUser({
      wechatAccountId: "mp:o_abc",
      openid: "o_abc",
      unionid: null,
      nickname: "微信新昵称",
      avatarUrl: null,
    });

    expect(result.user.id).toBe("user-legacy");
    expect(result.user.name).toBe("老用户");
    expect(result.user.email).toBe("");
    expect(users.size).toBe(1);
    expect(accounts).toHaveLength(1);
    expect(provisionNewUser).not.toHaveBeenCalled();
    expect(issueSessionHeaders).toHaveBeenCalledWith("user-legacy", undefined);
  });

  it("auto-creates a new user + canonical account on first QR login and rolls back if provisioning fails", async () => {
    const { store, users, accounts } = createInMemoryIdentityStore();
    const deleteAuthUser = vi.fn(async (uid: string) => {
      users.delete(uid);
    });
    const service = createWechatIdentityService({
      store,
      issueSessionHeaders: vi.fn(async () => new Headers()),
      provisionNewUser: vi.fn(async () => {
        throw new Error("provision boom");
      }),
      provisionWithInvite: vi.fn(async () => ({ accepted: false })),
      deleteAuthUser,
      newId: () => "uid-new-1",
    });

    await expect(
      service.findOrCreateWechatUser({
        wechatAccountId: "mp:o_new",
        openid: "o_new",
        unionid: null,
        nickname: "新族人",
        avatarUrl: null,
      }),
    ).rejects.toThrow("provision boom");

    expect(deleteAuthUser).toHaveBeenCalledWith("uid-new-1");
    expect(accounts).toHaveLength(1);
  });

  it("matches an existing mp:<openid> user when QR login later upgrades to unionid", async () => {
    const { store, users, accounts } = createInMemoryIdentityStore({
      users: [
        {
          id: "user-mp-1",
          email: "wx_mpo_up@wechat.yunpu.local",
          name: "已有小程序用户",
          phoneNumber: null,
        },
      ],
      accounts: [{ accountId: "mp:o_up", userId: "user-mp-1" }],
    });

    const service = createWechatIdentityService({
      store,
      issueSessionHeaders: vi.fn(async () => new Headers()),
      provisionNewUser: vi.fn(async () => {}),
      provisionWithInvite: vi.fn(async () => ({ accepted: false })),
      deleteAuthUser: vi.fn(async () => {}),
    });

    const result = await service.findOrCreateWechatUser({
      wechatAccountId: "u_upgraded",
      openid: "o_up",
      unionid: "u_upgraded",
      nickname: "微信用户",
      avatarUrl: null,
    });

    expect(result.user.id).toBe("user-mp-1");
    expect(users.size).toBe(1);
    expect(accounts).toHaveLength(1);
  });

  it("binds Mini Program identity idempotently for same user and rejects conflict for another user", async () => {
    const { store, accounts } = createInMemoryIdentityStore({
      accounts: [{ accountId: "o_shared", userId: "user-1" }],
    });
    const service = createWechatIdentityService({
      store,
      issueSessionHeaders: vi.fn(async () => new Headers()),
      provisionNewUser: vi.fn(async () => {}),
      provisionWithInvite: vi.fn(async () => ({ accepted: false })),
      deleteAuthUser: vi.fn(async () => {}),
    });

    const gateway = {
      exchangeCode2Session: vi.fn(async () => ({
        openid: "o_shared",
      })),
    };

    // Same user already linked via legacy bare openid -> idempotent true, no duplicate insert
    expect(
      await service.bindMiniProgramWechatAccount(
        "user-1",
        "code-1",
        "req-1",
        gateway,
      ),
    ).toBe(true);
    expect(accounts).toHaveLength(1);

    // Different user -> conflict false, no insert
    expect(
      await service.bindMiniProgramWechatAccount(
        "user-2",
        "code-2",
        "req-2",
        gateway,
      ),
    ).toBe(false);
    expect(accounts).toHaveLength(1);
  });
});

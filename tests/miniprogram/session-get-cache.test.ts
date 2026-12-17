import { createRequire } from "node:module";
import { describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const PROJECT_ID = "11111111-2222-4333-8444-555555555555";
const PERSON_ID = "22222222-3333-4444-8555-666666666666";
const { createMiniProgramSession } =
  require("../../apps/miniprogram/lib/session.js") as {
    createMiniProgramSession: (deps?: Record<string, unknown>) => {
      saveSession: (token: string, expiresAt: string, user: unknown) => void;
      signOutMiniProgram: () => Promise<void>;
      authedGet: (
        path: string,
        query?: Record<string, unknown>,
        opts?: { fresh?: boolean },
      ) => Promise<unknown>;
      authedMutate: (
        method: string,
        path: string,
        body?: Record<string, unknown>,
      ) => Promise<unknown>;
      isGetCacheFresh: (
        path: string,
        query?: Record<string, unknown>,
      ) => boolean;
      clearGetCache: () => void;
    };
  };

type RequestOptions = {
  url: string;
  method: string;
  data?: unknown;
  success?: (res: { statusCode: number; data: unknown }) => void;
  fail?: (err: { errMsg: string }) => void;
};

function createCachedSessionHarness(cacheTtlMs = 30_000) {
  let nowMs = 1_700_000_000_000;
  const storage = new Map<string, unknown>();
  const requestSpy = vi.fn((req: RequestOptions) => {
    const url = new URL(req.url);
    req.success?.({
      statusCode: 200,
      data: {
        ok: true,
        data: {
          echoPath: url.pathname,
          echoQuery: url.search,
          method: req.method,
        },
      },
    });
  });
  const wxApi = {
    getStorageSync: (key: string) => storage.get(key) ?? "",
    setStorageSync: (key: string, value: unknown) => {
      storage.set(key, value);
    },
    removeStorageSync: (key: string) => {
      storage.delete(key);
    },
    request: requestSpy,
  };
  const session = createMiniProgramSession({
    wxApi,
    config: { API_BASE_URL: "https://yunpu.t-plus.com.cn" },
    now: () => nowMs,
    cacheTtlMs,
  });
  session.saveSession("tok-ok", new Date(nowMs + 3_600_000).toISOString(), {
    id: "u1",
  });
  return {
    session,
    requestSpy,
    advance(ms: number) {
      nowMs += ms;
    },
  };
}

describe("miniprogram session GET short-TTL cache", () => {
  it("serves repeated identical GETs from cache within TTL and refetches after expiry", async () => {
    const h = createCachedSessionHarness(30_000);
    const first = await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(1);
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(true);

    const second = await h.session.authedGet("/api/v1/projects");
    expect(second).toEqual(first);
    expect(h.requestSpy).toHaveBeenCalledTimes(1);

    // 不同 query 独立缓存键
    await h.session.authedGet(`/api/v1/projects/${PROJECT_ID}/persons`, {
      q: "张",
      limit: 12,
    });
    await h.session.authedGet(`/api/v1/projects/${PROJECT_ID}/persons`, {
      limit: 12,
      q: "张",
    });
    expect(h.requestSpy).toHaveBeenCalledTimes(2);
    await h.session.authedGet(`/api/v1/projects/${PROJECT_ID}/persons`, {
      q: "李",
      limit: 12,
    });
    expect(h.requestSpy).toHaveBeenCalledTimes(3);

    // TTL 过期后重新请求
    h.advance(30_001);
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(false);
    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(4);
  });

  it("bypasses cache on fresh:true and invalidates after mutate, sign-out and manual clear", async () => {
    const h = createCachedSessionHarness(30_000);
    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(1);

    await h.session.authedGet("/api/v1/projects", undefined, { fresh: true });
    expect(h.requestSpy).toHaveBeenCalledTimes(2);

    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(2);

    await h.session.authedMutate(
      "PUT",
      `/api/v1/projects/${PROJECT_ID}/persons/${PERSON_ID}/aggregate`,
      {
        version: 1,
      },
    );
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(false);
    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(4);

    h.session.clearGetCache();
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(false);
    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(5);

    await h.session.signOutMiniProgram();
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(false);
  });

  it("can disable caching with cacheTtlMs=0", async () => {
    const h = createCachedSessionHarness(0);
    await h.session.authedGet("/api/v1/projects");
    await h.session.authedGet("/api/v1/projects");
    expect(h.requestSpy).toHaveBeenCalledTimes(2);
    expect(h.session.isGetCacheFresh("/api/v1/projects")).toBe(false);
  });

  it("caps cached GET entries so volatile search queries do not grow unbounded", async () => {
    const h = createCachedSessionHarness(30_000);
    const personsPath = `/api/v1/projects/${PROJECT_ID}/persons`;
    for (let index = 0; index < 101; index += 1) {
      await h.session.authedGet(personsPath, { q: `k${index}`, limit: 12 });
    }
    expect(h.session.isGetCacheFresh(personsPath, { q: "k0", limit: 12 })).toBe(
      false,
    );
    expect(
      h.session.isGetCacheFresh(personsPath, { q: "k100", limit: 12 }),
    ).toBe(true);
  });
});

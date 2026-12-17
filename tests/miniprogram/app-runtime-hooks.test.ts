import { createRequire } from "node:module";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "../../apps/miniprogram");

const diagnostics = require(resolve(ROOT, "lib/diagnostics.js")) as {
  STORAGE_ERROR_LOG_KEY: string;
  MAX_ERROR_ENTRIES: number;
  reportAppError: (
    kind: string,
    error: unknown,
    context?: Record<string, unknown>,
    wxApi?: Record<string, unknown>,
  ) => Record<string, unknown>;
  getRecentErrors: (
    wxApi?: Record<string, unknown>,
  ) => Array<Record<string, unknown>>;
};
const privacy = require(resolve(ROOT, "lib/privacy.js")) as {
  ensurePrivacyListener: (wxApi?: Record<string, unknown>) => void;
  subscribePendingPrivacyRequest: (
    listener: (
      pending: { id: number; eventInfo: Record<string, unknown> } | null,
    ) => void,
    wxApi?: Record<string, unknown>,
  ) => () => void;
  resolvePendingPrivacyRequest: (outcome: Record<string, unknown>) => boolean;
  resetPrivacyStateForTests: () => void;
};

afterEach(() => {
  delete (globalThis as Record<string, unknown>).wx;
  delete (globalThis as Record<string, unknown>).App;
  privacy.resetPrivacyStateForTests();
});

describe("app.js runtime hooks (update manager / error / privacy)", () => {
  it("registers update manager and privacy listener on launch and wires modal/error hooks", () => {
    const storage = new Map<string, unknown>();
    let readyHandler: (() => void) | null = null;
    let failedHandler: (() => void) | null = null;
    const applyUpdate = vi.fn();
    const showModal = vi.fn(
      (opts: { success?: (res: { confirm: boolean }) => void }) => {
        opts.success?.({ confirm: true });
      },
    );
    let privacyHandler:
      | ((
          resolve: (outcome: unknown) => void,
          eventInfo: Record<string, unknown>,
        ) => void)
      | null = null;

    const wxStub = {
      getAppBaseInfo: () => ({ theme: "light" }),
      getSystemInfoSync: () => ({ theme: "light" }),
      getUpdateManager: () => ({
        onUpdateReady: (fn: () => void) => {
          readyHandler = fn;
        },
        onUpdateFailed: (fn: () => void) => {
          failedHandler = fn;
        },
        applyUpdate,
      }),
      showModal,
      onNeedPrivacyAuthorization: (
        fn: (
          resolve: (outcome: unknown) => void,
          eventInfo: Record<string, unknown>,
        ) => void,
      ) => {
        privacyHandler = fn;
      },
      getStorageSync: (key: string) => storage.get(key),
      setStorageSync: (key: string, value: unknown) => {
        storage.set(key, value);
      },
      removeStorageSync: (key: string) => {
        storage.delete(key);
      },
      setNavigationBarColor: () => {},
      setBackgroundColor: () => {},
    };
    (globalThis as Record<string, unknown>).wx = wxStub;
    let appDef: Record<string, (...args: unknown[]) => unknown> | null = null;
    (globalThis as Record<string, unknown>).App = (
      def: Record<string, (...args: unknown[]) => unknown>,
    ) => {
      appDef = def;
    };
    const appPath = resolve(ROOT, "app.js");
    delete require.cache[require.resolve(appPath)];
    require(appPath);
    expect(appDef).not.toBeNull();
    appDef?.onLaunch?.();

    expect(typeof readyHandler).toBe("function");
    expect(typeof failedHandler).toBe("function");
    expect(typeof privacyHandler).toBe("function");

    // 更新就绪 → 弹窗确认 → applyUpdate
    readyHandler?.();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(applyUpdate).toHaveBeenCalledTimes(1);

    // 更新失败 → 落入本地诊断缓冲
    failedHandler?.();
    expect(diagnostics.getRecentErrors(wxStub).map((e) => e.kind)).toContain(
      "update_failed",
    );

    // 隐私请求 → 订阅者收到 pending → 用户同意后 resolve 并清空
    const seen: Array<{ id: number } | null> = [];
    const unsubscribe = privacy.subscribePendingPrivacyRequest((pending) => {
      seen.push(pending ? { id: pending.id } : null);
    }, wxStub);
    const resolvePending = vi.fn();
    privacyHandler?.((outcome: unknown) => resolvePending(outcome), {
      referrer: "scanCode",
    });
    expect(seen.at(-1)?.id).toBeGreaterThan(0);
    expect(
      privacy.resolvePendingPrivacyRequest({
        event: "agree",
        buttonId: "privacy-agree-btn",
      }),
    ).toBe(true);
    expect(resolvePending).toHaveBeenCalledWith({
      event: "agree",
      buttonId: "privacy-agree-btn",
    });
    expect(seen.at(-1)).toBeNull();
    unsubscribe();

    // 全局错误钩子进入诊断缓冲
    appDef?.onError?.(new Error("boom"));
    appDef?.onUnhandledRejection?.({ reason: new Error("unhandled") });
    appDef?.onPageNotFound?.({ path: "pages/missing/index" });
    const kinds = diagnostics.getRecentErrors(wxStub).map((e) => e.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "app_error",
        "unhandled_rejection",
        "page_not_found",
      ]),
    );
  });

  it("keeps the diagnostics buffer capped at MAX_ERROR_ENTRIES", () => {
    const storage = new Map<string, unknown>();
    const wxStub = {
      getStorageSync: (key: string) => storage.get(key),
      setStorageSync: (key: string, value: unknown) => {
        storage.set(key, value);
      },
    };
    for (let i = 0; i < diagnostics.MAX_ERROR_ENTRIES + 4; i += 1) {
      diagnostics.reportAppError(
        "app_error",
        new Error(`boom-${i}`),
        undefined,
        wxStub,
      );
    }
    const entries = diagnostics.getRecentErrors(wxStub);
    expect(entries).toHaveLength(diagnostics.MAX_ERROR_ENTRIES);
    expect(entries[0]?.message).toBe("boom-4");
    expect(entries.at(-1)?.message).toBe(
      `boom-${diagnostics.MAX_ERROR_ENTRIES + 3}`,
    );
  });
});

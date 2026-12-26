import { createRequire } from "node:module";
import { afterEach, describe, expect, it, vi } from "vitest";

const require = createRequire(import.meta.url);
const { isPcPlatform, readIsPc, subscribeWindowResize } =
  require("../../apps/miniprogram/lib/platform.js") as {
    isPcPlatform: (platform: unknown) => boolean;
    readIsPc: (wxApi?: unknown) => boolean;
    subscribeWindowResize: (
      handler: (w: number, h: number) => void,
    ) => () => void;
  };

afterEach(() => {
  delete (globalThis as Record<string, unknown>).wx;
  vi.restoreAllMocks();
});

describe("PC platform detection", () => {
  it("识别 windows / mac 平台，忽略大小写与后缀", () => {
    expect(isPcPlatform("windows")).toBe(true);
    expect(isPcPlatform("Windows")).toBe(true);
    expect(isPcPlatform("mac")).toBe(true);
    expect(isPcPlatform("windows 11")).toBe(true);
  });

  it("移动端、开发者工具与异常值按非 PC 处理", () => {
    expect(isPcPlatform("devtools")).toBe(false);
    expect(isPcPlatform("ios")).toBe(false);
    expect(isPcPlatform("android")).toBe(false);
    expect(isPcPlatform("")).toBe(false);
    expect(isPcPlatform(null)).toBe(false);
    expect(isPcPlatform(undefined)).toBe(false);
  });

  it("优先用 getDeviceInfo，缺失时回退 getSystemInfoSync", () => {
    expect(readIsPc({ getDeviceInfo: () => ({ platform: "windows" }) })).toBe(
      true,
    );
    expect(
      readIsPc({
        getDeviceInfo: () => ({ platform: "devtools" }),
        getSystemInfoSync: () => ({ platform: "mac" }),
      }),
    ).toBe(false);
    expect(readIsPc({ getSystemInfoSync: () => ({ platform: "mac" }) })).toBe(
      true,
    );
    expect(readIsPc({ getSystemInfoSync: () => ({ platform: "ios" }) })).toBe(
      false,
    );
  });

  it("取不到平台信息时安全降级为移动端", () => {
    expect(readIsPc({})).toBe(false);
    expect(readIsPc(null)).toBe(false);
    expect(
      readIsPc({
        getDeviceInfo: () => {
          throw new Error("boom");
        },
      }),
    ).toBe(false);
  });
});

describe("PC 大屏窗口 resize 订阅", () => {
  it("把 size 转成宽高并在注销时解绑", () => {
    const onWindowResize = vi.fn();
    const offWindowResize = vi.fn();
    (globalThis as Record<string, unknown>).wx = {
      onWindowResize,
      offWindowResize,
    };
    const handler = vi.fn();
    const unsub = subscribeWindowResize(handler);
    expect(onWindowResize).toHaveBeenCalledTimes(1);

    const listener = onWindowResize.mock.calls[0][0] as (res: unknown) => void;
    listener({ size: { windowWidth: 1024, windowHeight: 640 } });
    expect(handler).toHaveBeenCalledWith(1024, 640);
    listener({});
    expect(handler).toHaveBeenCalledWith(undefined, undefined);

    unsub();
    expect(offWindowResize).toHaveBeenCalledWith(listener);
  });

  it("基础库不支持时返回空操作", () => {
    (globalThis as Record<string, unknown>).wx = {};
    expect(() => subscribeWindowResize(() => {})()).not.toThrow();
  });
});

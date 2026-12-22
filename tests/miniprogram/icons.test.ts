import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const MINI_ROOT = resolve(import.meta.dirname, "../../apps/miniprogram");
const { getTabBarIconPaths } = require(resolve(MINI_ROOT, "lib/theme.js")) as {
  getTabBarIconPaths: (
    preset: string,
    colorScheme: string,
  ) => Array<{ index: number; iconPath: string; selectedIconPath: string }>;
};

function readPngDimensions(filePath: string): {
  width: number;
  height: number;
} {
  const buf = readFileSync(filePath);
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A
  expect(buf.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
  // IHDR width/height at offsets 16..24 (big-endian uint32)
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

describe("miniprogram Lucide icon system (ADR-0093)", () => {
  it("app.json 注册全局 yp-icon 组件，4 个 TabBar 均配置浅/深色图标引用", () => {
    const appJson = JSON.parse(
      readFileSync(resolve(MINI_ROOT, "app.json"), "utf8"),
    );
    const themeJson = JSON.parse(
      readFileSync(resolve(MINI_ROOT, "theme.json"), "utf8"),
    );

    expect(appJson.usingComponents?.["yp-icon"]).toBe(
      "/components/yp-icon/index",
    );
    expect(appJson.tabBar?.list).toHaveLength(4);

    for (const item of appJson.tabBar.list) {
      expect(item.iconPath).toMatch(/^@tabIcon/);
      expect(item.selectedIconPath).toMatch(/^@tabIcon.+Active$/);
      const normalKey = item.iconPath.slice(1);
      const activeKey = item.selectedIconPath.slice(1);

      for (const scheme of ["light", "dark"] as const) {
        const normalRel = themeJson[scheme][normalKey];
        const activeRel = themeJson[scheme][activeKey];
        expect(normalRel, `${scheme}.${normalKey}`).toMatch(
          /^assets\/icons\/tab\/.+\.png$/,
        );
        expect(activeRel, `${scheme}.${activeKey}`).toMatch(
          /^assets\/icons\/tab\/.+\.png$/,
        );

        expect(readPngDimensions(resolve(MINI_ROOT, normalRel))).toEqual({
          width: 81,
          height: 81,
        });
        expect(readPngDimensions(resolve(MINI_ROOT, activeRel))).toEqual({
          width: 81,
          height: 81,
        });
      }
    }
  });

  it("yp-icon 图标映射表包含全站核心 Lucide 线性图标并输出合法 SVG data URI", () => {
    const { ICONS } = require(
      resolve(MINI_ROOT, "components/yp-icon/icons.generated.js"),
    ) as { ICONS: Record<string, string> };

    const requiredIcons = [
      "folder-kanban",
      "git-branch",
      "library-big",
      "user",
      "search",
      "locate-fixed",
      "home",
      "network",
      "maximize-2",
      "arrow-up",
      "arrow-left",
      "chevron-down",
      "chevron-right",
      "x",
      "check",
      "plus",
      "minus",
      "users",
      "calendar",
      "file-text",
      "image",
      "pencil",
      "user-plus",
    ];
    for (const name of requiredIcons) {
      const uri = ICONS[name];
      expect(uri, `missing icon ${name}`).toBeDefined();
      expect(uri).toMatch(/^data:image\/svg\+xml,/);
      expect(decodeURIComponent(uri)).toContain("<svg");
    }
  });

  it("按主题色(青灰/暖宣)×深浅模式生成 4 套 TabBar 图标 PNG（ADR-0151）", () => {
    for (const preset of ["default", "solar-dusk"] as const) {
      for (const scheme of ["light", "dark"] as const) {
        const paths = getTabBarIconPaths(preset, scheme);
        expect(paths.map((item) => item.index)).toEqual([0, 1, 2, 3]);
        for (const item of paths) {
          expect(readPngDimensions(resolve(MINI_ROOT, item.iconPath))).toEqual({
            width: 81,
            height: 81,
          });
          expect(
            readPngDimensions(resolve(MINI_ROOT, item.selectedIconPath)),
          ).toEqual({ width: 81, height: 81 });
        }
      }
    }
    expect(getTabBarIconPaths("solar-dusk", "light")[0]).toEqual({
      index: 0,
      iconPath: "assets/icons/tab/family-solar-dusk-light.png",
      selectedIconPath: "assets/icons/tab/family-solar-dusk-light-active.png",
    });
  });
});

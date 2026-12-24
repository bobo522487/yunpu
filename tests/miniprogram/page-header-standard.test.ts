import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "../../apps/miniprogram");

function read(relativePath: string): string {
  return readFileSync(resolve(ROOT, relativePath), "utf8");
}

describe("miniprogram page header standard", () => {
  const appJson = JSON.parse(read("app.json")) as {
    pages: string[];
    tabBar: { list: Array<{ pagePath: string }> };
  };

  it("仅世系页使用自定义顶栏，其余页面沿用微信原生导航（居中标题 + 二级页原生返回）", () => {
    const tabPages = new Set(appJson.tabBar.list.map((item) => item.pagePath));
    expect(tabPages.has("pages/lineage/tree")).toBe(true);
    expect(tabPages.has("pages/family/index")).toBe(true);
    expect(tabPages.has("pages/book/index")).toBe(true);
    expect(tabPages.has("pages/me/index")).toBe(true);

    for (const pagePath of appJson.pages) {
      const config = JSON.parse(read(`${pagePath}.json`)) as {
        navigationStyle?: string;
        navigationBarTitleText?: string;
      };
      expect(
        typeof config.navigationBarTitleText,
        `${pagePath} 必须声明标题`,
      ).toBe("string");
      expect(
        (config.navigationBarTitleText || "").length,
        `${pagePath} 标题不能为空`,
      ).toBeGreaterThan(0);
      if (pagePath === "pages/lineage/tree") {
        expect(config.navigationStyle).toBe("custom");
      } else {
        expect(config.navigationStyle).not.toBe("custom");
      }
    }
  });

  it("世系页按一级 tab 处理：无返回按钮，标题以屏幕全宽中心居中且可点击切换世系", () => {
    const wxml = read("pages/lineage/tree.wxml");
    const treeJs = read("pages/lineage/tree.js");
    const treeWxss = read("pages/lineage/tree.wxss");

    // 一级 tab 不出现返回按钮及回流处理器
    expect(wxml).not.toContain("nav-back-btn");
    expect(wxml).not.toContain("nav-back-text");
    expect(wxml).not.toContain("onBackToFamily");
    expect(treeJs).not.toContain("onBackToFamily");
    expect(treeWxss).not.toContain(".nav-back-btn");

    // 居中容器内是当前世系名标题，点击仍打开世系选择器
    expect(wxml).toMatch(/<view class="nav-center">\s*<picker/);
    expect(wxml).toContain('bindchange="onLineageChange"');
    expect(wxml).toContain("chevron-down");
    expect(wxml).toContain("{{activeLineage.name || '选择世系'}}");

    // 左右对称预留胶囊安全区 => 内容盒中心 = 屏幕全宽中心
    expect(treeJs).toContain("navSidePadPx");
    expect(treeJs).not.toContain("navRightPadPx");
    expect(wxml).toMatch(
      /padding-left: \{\{navSidePadPx\}\}px; padding-right: \{\{navSidePadPx\}\}px;/,
    );

    // 居中与长标题省略样式
    expect(treeWxss).toMatch(
      /\.custom-nav\s*\{[^}]*justify-content:\s*center;/,
    );
    expect(treeWxss).toMatch(
      /\.nav-center\s*\{[^}]*justify-content:\s*center;/,
    );
    expect(treeWxss).toMatch(
      /\.nav-lineage-trigger\s*\{[^}]*justify-content:\s*center;/,
    );
    expect(treeWxss).toMatch(
      /\.nav-lineage-name\s*\{[^}]*text-overflow:\s*ellipsis;/,
    );
  });
});

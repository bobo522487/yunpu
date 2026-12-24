import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const ROOT = resolve(__dirname, "../../apps/miniprogram");

type PageDefinition = Record<string, unknown> & {
  data?: Record<string, unknown>;
};

/**
 * 加载页面定义而不执行任何生命周期：Page 是全局注册函数，页面模块加载时只做注册。
 * 测试环境无 wx 全局，但页面模块的顶层 require 只构造纯函数与惰性客户端，不触发平台调用。
 */
function loadPageDefinition(relativePath: string): PageDefinition {
  const originalPage = (globalThis as Record<string, unknown>).Page;
  let definition: PageDefinition | null = null;
  (globalThis as Record<string, unknown>).Page = (def: PageDefinition) => {
    definition = def;
  };
  try {
    const absolute = resolve(ROOT, relativePath);
    delete require.cache[require.resolve(absolute)];
    require(absolute);
  } finally {
    if (originalPage === undefined) {
      delete (globalThis as Record<string, unknown>).Page;
    } else {
      (globalThis as Record<string, unknown>).Page = originalPage;
    }
  }
  if (!definition) {
    throw new Error(`page did not call Page(): ${relativePath}`);
  }
  return definition;
}

function extractWxmlHandlers(wxml: string): string[] {
  const handlers = new Set<string>();
  const pattern = /(?:bind|catch)[:]?[a-zA-Z]+="([^"]+)"/g;
  for (const match of wxml.matchAll(pattern)) {
    const value = match[1].trim();
    // 跳过动态表达式（如 {{cond ? 'handlerA' : 'handlerB'}}），它们由 WXML 运行时求值
    if (!value || /[{}]/.test(value)) continue;
    handlers.add(value);
  }
  return [...handlers].sort();
}

function loadComponentDefinition(
  relativePath: string,
): Record<string, unknown> {
  const originalComponent = (globalThis as Record<string, unknown>).Component;
  let definition: Record<string, unknown> | null = null;
  (globalThis as Record<string, unknown>).Component = (
    def: Record<string, unknown>,
  ) => {
    definition = def;
  };
  try {
    const absolute = resolve(ROOT, relativePath);
    delete require.cache[require.resolve(absolute)];
    require(absolute);
  } finally {
    if (originalComponent === undefined) {
      delete (globalThis as Record<string, unknown>).Component;
    } else {
      (globalThis as Record<string, unknown>).Component = originalComponent;
    }
  }
  if (!definition) {
    throw new Error(`component did not call Component(): ${relativePath}`);
  }
  return definition;
}

const COMPONENTS = [
  "components/yp-icon/index",
  "components/invite-sheet/index",
  "components/privacy-popup/index",
  "components/person-detail-sheet/index",
  "components/inline-field-editor/index",
  "components/add-relative-modal/index",
  "components/date-grid-picker/index",
];

const TREE_SHEET_COMPONENTS = [
  "components/person-detail-sheet/index",
  "components/inline-field-editor/index",
  "components/add-relative-modal/index",
];

const PAGE_PAIRS = [
  "pages/family/index",
  "pages/lineage/tree",
  "pages/me/index",
  "pages/me/profile",
  "pages/me/appearance",
  "pages/book/index",
  "pages/book/reader",
  "pages/auth/confirm",
  "pages/invite/accept",
];

describe("miniprogram page assembly contract", () => {
  it.each(PAGE_PAIRS)(
    "%s WXML 中所有事件处理器都在 Page 上存在",
    (pagePath) => {
      const def = loadPageDefinition(`${pagePath}.js`);
      const wxml = readFileSync(resolve(ROOT, `${pagePath}.wxml`), "utf8");
      const handlers = extractWxmlHandlers(wxml);
      expect(handlers.length).toBeGreaterThan(0);
      const missing = handlers.filter(
        (handler) => typeof def[handler] !== "function",
      );
      expect(missing, `${pagePath} missing handlers`).toEqual([]);
    },
  );

  it("lineage tree 页面调用的会话方法都存在于 lineage-session 返回接口", () => {
    const { createMiniProgramLineageSession } = require(
      resolve(ROOT, "lib/lineage-session.js"),
    ) as {
      createMiniProgramLineageSession: (deps: Record<string, unknown>) => {
        [key: string]: unknown;
      };
    };
    const noop = () => {};
    const session = createMiniProgramLineageSession({
      transport: {
        ensureSession: async () => ({ authenticated: false }),
        resolveActiveFamilyContext: async () => ({ authenticated: false }),
        get: async () => ({}),
        mutate: async () => ({}),
      },
      storage: {
        getActiveProjectId: () => "",
        setActiveProjectId: noop,
        getActiveLineageId: () => "",
        setActiveLineageId: noop,
        readKey: () => "",
        writeKey: noop,
      },
    });

    const treeSource = [
      readFileSync(resolve(ROOT, "pages/lineage/tree.js"), "utf8"),
      readFileSync(
        resolve(ROOT, "pages/lineage/tree-form-handlers.js"),
        "utf8",
      ),
    ].join("\n");
    const called = new Set<string>();
    for (const match of treeSource.matchAll(
      /\bsession\.([A-Za-z_$][\w$]*)\s*\(/g,
    )) {
      called.add(match[1]);
    }
    const missing = [...called].filter(
      (name) => typeof session[name] !== "function",
    );
    expect(called.size).toBeGreaterThan(0);
    expect(missing, "tree.js calls undefined session methods").toEqual([]);
  });

  it.each(COMPONENTS)(
    "%s 组件 WXML 中所有事件处理器都在 Component.methods 中",
    (componentPath) => {
      const def = loadComponentDefinition(`${componentPath}.js`);
      const methods = (def.methods || {}) as Record<string, unknown>;
      const wxml = readFileSync(resolve(ROOT, `${componentPath}.wxml`), "utf8");
      const handlers = extractWxmlHandlers(wxml);
      const missing = handlers.filter(
        (handler) => typeof methods[handler] !== "function",
      );
      expect(missing, `${componentPath} missing methods`).toEqual([]);
    },
  );

  it("世系页子组件上抛的 action 名称在 tree Page 上都有对应处理器", () => {
    const def = loadPageDefinition("pages/lineage/tree.js");
    for (const componentPath of TREE_SHEET_COMPONENTS) {
      const source = readFileSync(resolve(ROOT, `${componentPath}.js`), "utf8");
      const forwarded = [
        ...source.matchAll(/forwardAction\.call\(this,\s*"([^"]+)"/g),
      ].map((match) => match[1]);
      expect(
        forwarded.length,
        `${componentPath} forwards no actions`,
      ).toBeGreaterThan(0);
      const missing = forwarded.filter(
        (name) => typeof def[name] !== "function",
      );
      expect(
        missing,
        `${componentPath} forwards missing page handlers`,
      ).toEqual([]);
    }
  });
});

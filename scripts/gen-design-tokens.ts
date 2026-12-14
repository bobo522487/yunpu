/**
 * 设计令牌产物生成器（ADR-0085）。
 *
 * 唯一源：`packages/design-tokens/tokens.json`
 * 产物：
 *   - `apps/web/src/styles/theme.css`（Web 四套预设 + `@theme inline` 映射）
 *   - `apps/miniprogram/styles/generated/tokens.wxss`（小程序 page 兜底 + 四套主题类）
 *   - `apps/miniprogram/theme.json`（微信原生导航 / TabBar 浅深色）
 *   - `apps/miniprogram/lib/theme-presets.generated.js`（预设清单 + 原生 chrome 调色板）
 *
 * 用法：
 *   `pnpm tokens:gen`   写入产物
 *   `pnpm tokens:check` 只校验产物是否与源一致（CI 用，不一致退出码 1）
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

type TokenMap = Record<string, string>;
type Mode = "default-light" | "default-dark" | "solar-dusk-light" | "solar-dusk-dark";

interface ThemePreset {
  id: string;
  label: string;
  description: string;
}

interface TokensFile {
  web: {
    modes: Record<Mode, TokenMap>;
    themeInline: TokenMap;
  };
  miniprogram: {
    modes: Record<Mode, TokenMap>;
    presets: ThemePreset[];
    webTokenMap: Record<string, string>;
  };
}

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
const tokensPath = join(repoRoot, "packages/design-tokens/tokens.json");

const MODES: Mode[] = [
  "default-light",
  "default-dark",
  "solar-dusk-light",
  "solar-dusk-dark",
];

/** Web 预设选择器，顺序与 tokens.json 中的模式顺序一致。 */
const WEB_SELECTORS: Record<Mode, string> = {
  "default-light": ":root,\n[data-preset='default']",
  "default-dark": ".dark,\n.dark[data-preset='default']",
  "solar-dusk-light": "[data-preset='solar-dusk']",
  "solar-dusk-dark": ".dark[data-preset='solar-dusk']",
};

/** 小程序主题类，与 `lib/theme.js` 的 `getThemeClass` 保持一致。 */
const MINI_SELECTORS: Record<Mode, string> = {
  "default-light": ".theme-default.theme-light",
  "default-dark": ".theme-default.theme-dark",
  "solar-dusk-light": ".theme-solar-dusk.theme-light",
  "solar-dusk-dark": ".theme-solar-dusk.theme-dark",
};

const PRODUCTS = {
  webTheme: "apps/web/src/styles/theme.css",
  miniTokens: "apps/miniprogram/styles/generated/tokens.wxss",
  miniThemeJson: "apps/miniprogram/theme.json",
  miniPresets: "apps/miniprogram/lib/theme-presets.generated.js",
} as const;

const GENERATED_BANNER = [
  "由 packages/design-tokens/tokens.json 生成，禁止手改（ADR-0085）。",
  "修改令牌请编辑 tokens.json 后运行 pnpm tokens:gen；CI 用 pnpm tokens:check 校验。",
].join("\n");

function cssBanner(): string {
  return `/* ${GENERATED_BANNER.split("\n").join("\n * ")}\n */\n\n`;
}

function renderDeclarations(tokens: TokenMap): string {
  return Object.entries(tokens)
    .map(([name, value]) => `  --${name}: ${value};`)
    .join("\n");
}

function renderWebTheme(data: TokensFile): string {
  const blocks = MODES.map((mode) => {
    const selector = WEB_SELECTORS[mode];
    return `${selector} {\n${renderDeclarations(data.web.modes[mode])}\n}\n`;
  });
  const themeInline = `@theme inline {\n${renderDeclarations(data.web.themeInline)}\n}\n`;
  return cssBanner() + blocks.join("\n") + "\n" + themeInline;
}

function renderMiniTokens(data: TokensFile): string {
  const page = `page {\n${renderDeclarations(data.miniprogram.modes["default-light"])}\n}\n`;
  const blocks = MODES.map((mode) => {
    return `${MINI_SELECTORS[mode]} {\n${renderDeclarations(
      data.miniprogram.modes[mode]
    )}\n}\n`;
  });
  return cssBanner() + page + "\n" + blocks.join("\n");
}

/** 原生导航栏 / TabBar 调色板：颜色一律取自同名令牌，仅深浅色文字风格是常量。 */
interface ChromePalette {
  bg: string;
  navBg: string;
  navFg: string;
  tabBg: string;
  tabBorder: string;
  tabColor: string;
  tabSelectedColor: string;
}

function chromePalette(tokens: TokenMap, dark: boolean): ChromePalette {
  return {
    bg: tokens.bg,
    navBg: tokens.bg,
    navFg: dark ? "#ffffff" : "#000000",
    tabBg: tokens.card,
    tabBorder: dark ? "white" : "black",
    tabColor: tokens["muted-fg"],
    tabSelectedColor: tokens.primary,
  };
}

function chromeKey(mode: Mode): string {
  return mode.replace("-light", ":light").replace("-dark", ":dark");
}

function renderMiniThemeJson(data: TokensFile): string {
  const build = (mode: Mode, dark: boolean) => {
    const chrome = chromePalette(data.miniprogram.modes[mode], dark);
    return {
      navBgColor: chrome.navBg,
      navTxtStyle: dark ? "white" : "black",
      bgColor: chrome.bg,
      bgTxtStyle: dark ? "light" : "dark",
      tabColor: chrome.tabColor,
      tabSelectedColor: chrome.tabSelectedColor,
      tabBgColor: chrome.tabBg,
      tabBorderStyle: chrome.tabBorder,
    };
  };
  return `${JSON.stringify(
    {
      light: build("default-light", false),
      dark: build("default-dark", true),
    },
    null,
    2
  )}\n`;
}

function renderMiniPresets(data: TokensFile): string {
  const palettes: Record<string, ChromePalette> = {};
  for (const mode of MODES) {
    palettes[chromeKey(mode)] = chromePalette(
      data.miniprogram.modes[mode],
      mode.endsWith("-dark")
    );
  }
  return [
    `/* ${GENERATED_BANNER.split("\n").join("\n * ")}\n */`,
    "",
    `const THEME_PRESETS = ${JSON.stringify(data.miniprogram.presets, null, 2)};`,
    "",
    `const CHROME_PALETTES = ${JSON.stringify(palettes, null, 2)};`,
    "",
    "module.exports = { THEME_PRESETS, CHROME_PALETTES };",
    "",
  ].join("\n");
}

function assertTokens(data: TokensFile): void {
  for (const mode of MODES) {
    if (!data.web.modes[mode]) throw new Error(`tokens.json 缺少 web 模式：${mode}`);
    if (!data.miniprogram.modes[mode]) {
      throw new Error(`tokens.json 缺少 miniprogram 模式：${mode}`);
    }
  }
  if (!data.web.themeInline) throw new Error("tokens.json 缺少 web.themeInline");
  for (const [miniToken, webToken] of Object.entries(data.miniprogram.webTokenMap)) {
    for (const mode of MODES) {
      if (!(webToken in data.web.modes[mode])) {
        throw new Error(
          `webTokenMap 指向不存在的令牌：${miniToken} -> ${webToken}（${mode}）`
        );
      }
    }
  }
  const presetIds = data.miniprogram.presets.map((preset) => preset.id);
  for (const mode of MODES) {
    const presetId = mode.slice(0, mode.lastIndexOf("-"));
    if (!presetIds.includes(presetId)) {
      throw new Error(`miniprogram.presets 缺少预设：${presetId}`);
    }
  }
}

function main(): void {
  const checkOnly = process.argv.includes("--check");
  const data = JSON.parse(readFileSync(tokensPath, "utf8")) as TokensFile;
  assertTokens(data);

  const products: Record<string, string> = {
    [PRODUCTS.webTheme]: renderWebTheme(data),
    [PRODUCTS.miniTokens]: renderMiniTokens(data),
    [PRODUCTS.miniThemeJson]: renderMiniThemeJson(data),
    [PRODUCTS.miniPresets]: renderMiniPresets(data),
  };

  const stale: string[] = [];
  for (const [relativePath, content] of Object.entries(products)) {
    const absolutePath = join(repoRoot, relativePath);
    if (checkOnly) {
      let current = "";
      try {
        current = readFileSync(absolutePath, "utf8");
      } catch {
        current = "";
      }
      if (current !== content) stale.push(relativePath);
      continue;
    }
    mkdirSync(dirname(absolutePath), { recursive: true });
    writeFileSync(absolutePath, content);
    console.log(`已生成 ${relativePath}`);
  }

  if (checkOnly && stale.length > 0) {
    console.error("以下设计令牌产物与 packages/design-tokens/tokens.json 不一致：");
    for (const relativePath of stale) console.error(`  - ${relativePath}`);
    console.error("请运行 pnpm tokens:gen 重新生成并提交。");
    process.exit(1);
  }
  if (checkOnly) console.log("设计令牌产物与源一致。");
}

main();
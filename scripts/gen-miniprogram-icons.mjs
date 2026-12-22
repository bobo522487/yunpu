/**
 * 从 apps/web 已安装的 lucide-react 单一真相源生成微信小程序图标资产（ADR-0093）：
 *   1. `apps/miniprogram/assets/icons/tab/*.png` — 微信原生 TabBar 81×81px PNG，
 *      按主题色（青灰 default / 暖宣 solar-dusk）× 深浅模式（light / dark）四套配色生成；
 *      颜色取自 tokens.json 派生的 `CHROME_PALETTES`（tabColor / tabSelectedColor）
 *   2. `apps/miniprogram/components/yp-icon/icons.generated.js` — 页面内 `<yp-icon>` CSS mask SVG 映射表
 *
 * 用法：
 *   pnpm icons:gen
 *   pnpm icons:check
 */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, "..");
const lucideIconsDir = join(
  repoRoot,
  "apps/web/node_modules/lucide-react/dist/esm/icons",
);
const { CHROME_PALETTES } = require(
  join(repoRoot, "apps/miniprogram/lib/theme-presets.generated.js"),
);

const TAB_ICON_MAP = [
  { key: "family", lucide: "folder-kanban" },
  { key: "lineage", lucide: "git-branch" },
  { key: "book", lucide: "library-big" },
  { key: "me", lucide: "user" },
];

const INLINE_ICONS = [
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
  "chevron-up",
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
  "crosshair",
  "sparkles",
  "refresh-cw",
  "book-open",
  "sun",
  "moon",
  "palette",
  "eye",
  "lock",
  "shield-check",
  "log-out",
  "phone",
  "circle-alert",
  "building-2",
  "inbox",
  "megaphone",
  "pin",
  "bar-chart-3",
  "trash-2",
  "link-2",
  "copy",
];

function loadPlaywright() {
  const pwPath = require.resolve("playwright", {
    paths: [join(repoRoot, "apps/web"), repoRoot],
  });
  return require(pwPath);
}

async function renderSvgsToPngs(tasks) {
  const { chromium } = loadPlaywright();
  const launchOpts = { headless: true };
  let browser;
  try {
    browser = await chromium.launch(launchOpts);
  } catch {
    browser = await chromium.launch({
      ...launchOpts,
      executablePath: "/usr/bin/chromium",
    });
  }
  try {
    const page = await browser.newPage({
      viewport: { width: 81, height: 81 },
      deviceScaleFactor: 1,
    });
    for (const task of tasks) {
      await page.setContent(
        `<!doctype html><html><body style="margin:0;padding:0;width:81px;height:81px;background:transparent;display:flex;align-items:center;justify-content:center;overflow:hidden;">${task.svg}</body></html>`,
      );
      const pngBuffer = await page.screenshot({
        type: "png",
        omitBackground: true,
        clip: { x: 0, y: 0, width: 81, height: 81 },
      });
      mkdirSync(dirname(task.abs), { recursive: true });
      writeFileSync(task.abs, pngBuffer);
      console.log(`已生成 ${task.rel}`);
    }
  } finally {
    await browser.close();
  }
}

async function readLucideNode(iconName, depth = 0) {
  if (depth > 4) throw new Error(`Lucide 图标别名层级过深：${iconName}`);
  const filePath = join(lucideIconsDir, `${iconName}.mjs`);
  const source = readFileSync(filePath, "utf8");
  const aliasMatch = source.match(/export\s*\{\s*default\s*\}\s*from\s*['"]\.\/([^'"]+)\.mjs['"]/);
  if (aliasMatch) {
    return readLucideNode(aliasMatch[1], depth + 1);
  }
  const match = source.match(/const __iconData\s*=\s*(\{[\s\S]*?\n\});/);
  if (!match) {
    throw new Error(`无法解析 Lucide 图标定义：${iconName}`);
  }
  // __iconData 是纯对象字面量，使用 Function 安全求值（仅读取本地已安装依赖）
  const iconData = new Function(`return (${match[1]});`)();
  if (!iconData || !Array.isArray(iconData.node)) {
    throw new Error(`Lucide 图标节点格式无效：${iconName}`);
  }
  return iconData.node;
}

function buildSvg(nodes, { color = "#000000", strokeWidth = 2, size = 24, padding = 0 } = {}) {
  const inner = nodes
    .map(([tag, attrs]) => {
      const attrText = Object.entries(attrs)
        .filter(([k]) => k !== "key")
        .map(([k, v]) => `${k}="${String(v)}"`)
        .join(" ");
      return `<${tag} ${attrText}/>`;
    })
    .join("");
  const viewMin = -padding;
  const viewSpan = 24 + padding * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="${viewMin} ${viewMin} ${viewSpan} ${viewSpan}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
}

function encodeSvgDataUri(svg) {
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

async function generateInlineIconsModule() {
  const entries = [];
  for (const name of INLINE_ICONS) {
    const nodes = await readLucideNode(name);
    const svg = buildSvg(nodes, { color: "#000000", strokeWidth: 2, size: 24 });
    entries.push(`  "${name}": "${encodeSvgDataUri(svg)}",`);
  }
  return [
    "/*",
    " * 由 scripts/gen-miniprogram-icons.mjs 从 lucide-react 自动生成，禁止手改（ADR-0093）。",
    " * 新增图标请编辑 INLINE_ICONS 后运行 pnpm icons:gen；CI 用 pnpm icons:check 校验。",
    " */",
    "",
    "const ICONS = {",
    ...entries,
    "};",
    "",
    "module.exports = { ICONS };",
    "",
  ].join("\n");
}

async function main() {
  const checkOnly = process.argv.includes("--check");

  const stale = [];

  // 1. 生成/校验 yp-icon SVG 映射表
  const iconsModuleRel = "apps/miniprogram/components/yp-icon/icons.generated.js";
  const iconsModuleAbs = join(repoRoot, iconsModuleRel);
  const iconsModuleContent = await generateInlineIconsModule();
  if (checkOnly) {
    let current = "";
    try {
      current = readFileSync(iconsModuleAbs, "utf8");
    } catch {
      current = "";
    }
    if (current !== iconsModuleContent) stale.push(iconsModuleRel);
  } else {
    mkdirSync(dirname(iconsModuleAbs), { recursive: true });
    writeFileSync(iconsModuleAbs, iconsModuleContent, "utf8");
    console.log(`已生成 ${iconsModuleRel}`);
  }

  // 2. 生成/校验 TabBar 81×81px PNG（仅在 --gen 或检查文件存在与尺寸时）
  // 主题色 × 深浅模式四套：青灰沿用 `{icon}-{light|dark}` 文件名；
  // 暖宣加 `-solar-dusk-` 中缀（`{icon}-solar-dusk-light[-active]` 等）。
  const colorVariants = [];
  for (const preset of ["default", "solar-dusk"]) {
    for (const scheme of ["light", "dark"]) {
      const palette = CHROME_PALETTES[`${preset}:${scheme}`];
      if (!palette) {
        throw new Error(`缺少原生 chrome 调色板：${preset}:${scheme}`);
      }
      const base = preset === "default" ? scheme : `${preset}-${scheme}`;
      colorVariants.push(
        { suffix: base, color: palette.tabColor },
        { suffix: `${base}-active`, color: palette.tabSelectedColor },
      );
    }
  }

  const renderTasks = [];
  for (const tab of TAB_ICON_MAP) {
    const nodes = await readLucideNode(tab.lucide);
    for (const variant of colorVariants) {
      const rel = `apps/miniprogram/assets/icons/tab/${tab.key}-${variant.suffix}.png`;
      const abs = join(repoRoot, rel);
      if (checkOnly) {
        try {
          const buf = readFileSync(abs);
          if (
            buf.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a" ||
            buf.readUInt32BE(16) !== 81 ||
            buf.readUInt32BE(20) !== 81
          ) {
            stale.push(rel);
          }
        } catch {
          stale.push(rel);
        }
        continue;
      }
      // 81×81 画布，四周留白（约 58×58 图标主体），视觉比例与微信原生 TabBar 一致
      const svg = buildSvg(nodes, {
        color: variant.color,
        strokeWidth: variant.suffix.endsWith("-active") ? 2.15 : 1.85,
        size: 81,
        padding: 4.5,
      });
      renderTasks.push({ rel, abs, svg });
    }
  }
  if (!checkOnly && renderTasks.length > 0) {
    await renderSvgsToPngs(renderTasks);
  }

  if (checkOnly) {
    if (stale.length > 0) {
      console.error(
        `以下小程序图标资产已过期或缺失，请运行 pnpm icons:gen：\n- ${stale.join("\n- ")}`,
      );
      process.exit(1);
    }
    console.log("小程序图标资产校验通过（Lucide 单一真相源一致）");
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

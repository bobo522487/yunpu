/* 由 packages/design-tokens/tokens.json 生成，禁止手改（ADR-0085）。
 * 修改令牌请编辑 tokens.json 后运行 pnpm tokens:gen；CI 用 pnpm tokens:check 校验。
 */

const THEME_PRESETS = [
  {
    "id": "default",
    "label": "默认冷色",
    "description": "清冷青灰"
  },
  {
    "id": "solar-dusk",
    "label": "暖阳暮色",
    "description": "温润宣纸"
  }
];

const CHROME_PALETTES = {
  "default:light": {
    "bg": "#f7fbfc",
    "navBg": "#f7fbfc",
    "navFg": "#000000",
    "tabBg": "#ffffff",
    "tabBorder": "black",
    "tabColor": "#556a73",
    "tabSelectedColor": "#007a9c"
  },
  "default:dark": {
    "bg": "#09141a",
    "navBg": "#09141a",
    "navFg": "#ffffff",
    "tabBg": "#0e1c21",
    "tabBorder": "white",
    "tabColor": "#9daeb5",
    "tabSelectedColor": "#3bb9d8"
  },
  "solar-dusk:light": {
    "bg": "#faf4ea",
    "navBg": "#faf4ea",
    "navFg": "#000000",
    "tabBg": "#fffdf9",
    "tabBorder": "black",
    "tabColor": "#6e5642",
    "tabSelectedColor": "#c86d28"
  },
  "solar-dusk:dark": {
    "bg": "#1c140e",
    "navBg": "#1c140e",
    "navFg": "#ffffff",
    "tabBg": "#261b13",
    "tabBorder": "white",
    "tabColor": "#b8a28c",
    "tabSelectedColor": "#e6a952"
  }
};

module.exports = { THEME_PRESETS, CHROME_PALETTES };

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
    "tabSelectedColor": "#007b9d"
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
    "bg": "#fcf7ef",
    "navBg": "#fcf7ef",
    "navFg": "#000000",
    "tabBg": "#fffdf9",
    "tabBorder": "black",
    "tabColor": "#76553f",
    "tabSelectedColor": "#d45e00"
  },
  "solar-dusk:dark": {
    "bg": "#1d1007",
    "navBg": "#1d1007",
    "navFg": "#ffffff",
    "tabBg": "#2a1a0e",
    "tabBorder": "white",
    "tabColor": "#b6a08a",
    "tabSelectedColor": "#f4a441"
  }
};

module.exports = { THEME_PRESETS, CHROME_PALETTES };

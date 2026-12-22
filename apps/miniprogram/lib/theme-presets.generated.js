/* 由 packages/design-tokens/tokens.json 生成，禁止手改（ADR-0085）。
 * 修改令牌请编辑 tokens.json 后运行 pnpm tokens:gen；CI 用 pnpm tokens:check 校验。
 */

const THEME_PRESETS = [
  {
    "id": "default",
    "label": "青灰",
    "description": "清冷青灰"
  },
  {
    "id": "solar-dusk",
    "label": "暖宣",
    "description": "温润宣纸"
  }
];

const CHROME_PALETTES = {
  "default:light": {
    "bg": "#f3f5f7",
    "navBg": "#f3f5f7",
    "navFg": "#000000",
    "tabBg": "#ffffff",
    "tabBorder": "black",
    "tabColor": "#5e6b75",
    "tabSelectedColor": "#007b9d"
  },
  "default:dark": {
    "bg": "#111315",
    "navBg": "#111315",
    "navFg": "#ffffff",
    "tabBg": "#141619",
    "tabBorder": "white",
    "tabColor": "#949ba4",
    "tabSelectedColor": "#4fa3c7"
  },
  "solar-dusk:light": {
    "bg": "#f8f4ec",
    "navBg": "#f8f4ec",
    "navFg": "#000000",
    "tabBg": "#fffdf9",
    "tabBorder": "black",
    "tabColor": "#756252",
    "tabSelectedColor": "#c45a00"
  },
  "solar-dusk:dark": {
    "bg": "#161311",
    "navBg": "#161311",
    "navFg": "#ffffff",
    "tabBg": "#1b1714",
    "tabBorder": "white",
    "tabColor": "#a3988c",
    "tabSelectedColor": "#e09a48"
  }
};

module.exports = { THEME_PRESETS, CHROME_PALETTES };

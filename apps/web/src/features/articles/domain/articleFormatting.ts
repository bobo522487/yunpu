export const FONT_FAMILIES = [
  {
    label: '思源宋体（默认）',
    shortLabel: '思源宋体',
    value: "'Noto Serif SC', 'Songti SC', 'SimSun', serif",
  },
  {
    label: '黄令东齐伋复刻体',
    shortLabel: '齐伋复刻体',
    value: "'QIJIC', 'QIJIFALLBACK', 'Noto Serif SC', 'Songti SC', 'STSong', serif",
  },
  {
    label: '汇文明朝体',
    shortLabel: '汇文明朝',
    value: "'Huiwen-mincho', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '京华老宋体',
    shortLabel: '京华老宋',
    value: "'KingHwa_OldSong', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '朱雀仿宋',
    shortLabel: '朱雀仿宋',
    value: "'Zhuque Fangsong', 'FangSong', 'STFangsong', 'Noto Serif SC', serif",
  },
  {
    label: '霞鹜文楷',
    shortLabel: '霞鹜文楷',
    value: "'LXGW WenKai GB', 'Kaiti SC', 'KaiTi', 'STKaiti', 'Noto Serif SC', serif",
  },
  {
    label: '马善政毛笔楷书',
    shortLabel: '马善政楷',
    value: "'Ma Shan Zheng', 'Kaiti SC', 'KaiTi', 'Noto Serif SC', serif",
  },
  {
    label: '钟齐志莽行书',
    shortLabel: '志莽行书',
    value: "'Zhi Mang Xing', 'Kaiti SC', 'KaiTi', 'Noto Serif SC', serif",
  },
  {
    label: '思源黑体',
    shortLabel: '思源黑体',
    value: "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif",
  },
] as const;

/**
 * Unicode-range chunked WOFF2 webfont stylesheets (SIL OFL / free commercial use)
 * loaded lazily when the article editor mounts so non-article pages pay zero overhead,
 * and automatically copied into the vector print iframe via `document.head` links.
 */
export const ARTICLE_WEBFONT_STYLESHEETS: ReadonlyArray<{
  id: string;
  href: string;
}> = [
  {
    id: 'puwen-font-lxgw-wenkai-gb',
    href: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-gb-web@latest/lxgwwenkaigb-regular/result.css',
  },
  {
    id: 'puwen-font-zhuque-fangsong',
    href: 'https://cdn.jsdelivr.net/npm/@free-fonts/zhuque-fangsong@1.0.0/zhuque-fangsong.min.css',
  },
  {
    id: 'puwen-font-huiwen-mincho',
    href: 'https://cdn.jsdelivr.net/npm/@chinese-fonts/hwmct/dist/%E6%B1%87%E6%96%87%E6%98%8E%E6%9C%9D%E4%BD%93/result.css',
  },
  {
    id: 'puwen-font-kinghwa-oldsong',
    href: 'https://cdn.jsdelivr.net/npm/@chinese-fonts/jhlst/dist/%E4%BA%AC%E8%8F%AF%E8%80%81%E5%AE%8B%E4%BD%93v2_002/result.css',
  },
  {
    id: 'puwen-font-qijic-cn',
    href: 'https://registry.npmmirror.com/@chinese-fonts/hldqjt/3.0.0/files/dist/qiji-fallback/result.css',
  },
  {
    id: 'puwen-font-qijic',
    href: 'https://fontsapi.zeoseven.com/81/main/result.css',
  },
];

export function ensureArticleWebfontsLoaded(): void {
  if (typeof document === 'undefined' || !document.head) return;
  for (const sheet of ARTICLE_WEBFONT_STYLESHEETS) {
    if (document.getElementById(sheet.id)) continue;
    const link = document.createElement('link');
    link.id = sheet.id;
    link.rel = 'stylesheet';
    link.href = sheet.href;
    link.crossOrigin = 'anonymous';
    document.head.appendChild(link);
  }
}

export const DEFAULT_ARTICLE_FONT_SIZE = '16px';
export const DEFAULT_ARTICLE_HEADING_SIZES = {
  h1: '21px',
  h2: '19px',
  h3: '17px',
} as const;
export const ARTICLE_HEADING_FONT_STACK =
  "'Noto Sans SC', 'PingFang SC', 'Microsoft YaHei', 'Heiti SC', 'SimHei', sans-serif";

export const FONT_SIZES = [
  { label: '12px (小五)', shortLabel: '小五', value: '12px' },
  { label: '14px (五号)', shortLabel: '五号', value: '14px' },
  { label: '15px (小四)', shortLabel: '小四', value: '15px' },
  { label: '16px (四号·默认)', shortLabel: '四号', value: '16px' },
  { label: '18px (小三)', shortLabel: '小三', value: '18px' },
  { label: '20px (三号)', shortLabel: '三号', value: '20px' },
  { label: '22px (22px)', shortLabel: '22px', value: '22px' },
  { label: '24px (二号)', shortLabel: '二号', value: '24px' },
  { label: '26px (26px)', shortLabel: '26px', value: '26px' },
  { label: '28px (一号)', shortLabel: '一号', value: '28px' },
  { label: '30px (30px)', shortLabel: '30px', value: '30px' },
  { label: '32px (小初)', shortLabel: '小初', value: '32px' },
  { label: '36px (36px)', shortLabel: '36px', value: '36px' },
] as const;

export const TEXT_COLORS = [
  { label: '默认墨色', value: '' },
  { label: '深黑', value: '#111827' },
  { label: '石青灰', value: '#4B5563' },
  { label: '朱砂红', value: '#991B1B' },
  { label: '赭石棕', value: '#92400E' },
  { label: '松烟绿', value: '#065F46' },
  { label: '靛蓝', value: '#1E40AF' },
  { label: '紫檀', value: '#6B21A8' },
] as const;

export const LINE_HEIGHT_OPTIONS: ReadonlyArray<{
  label: string;
  value: 'default' | '1.5' | '1.8' | '2.0';
}> = [
  { label: '默认行距', value: 'default' },
  { label: '1.5 倍', value: '1.5' },
  { label: '1.8 倍', value: '1.8' },
  { label: '2.0 倍', value: '2.0' },
];

export function getFontFamilyShortLabel(fontFamily: string): string {
  const clean = fontFamily.trim();
  if (!clean) return FONT_FAMILIES[0].shortLabel;
  const matched = FONT_FAMILIES.find((f) => f.value === clean);
  if (matched) return matched.shortLabel;
  // Backward compatibility for legacy saved articles using OS font stacks
  if (/QIJIC|QIJIFALLBACK/i.test(clean)) return '齐伋复刻体';
  if (/LXGW|Kaiti|KaiTi/i.test(clean)) return '霞鹜文楷';
  if (/Zhuque|FangSong/i.test(clean)) return '朱雀仿宋';
  if (/Huiwen/i.test(clean)) return '汇文明朝';
  if (/KingHwa/i.test(clean)) return '京华老宋';
  if (/Ma Shan Zheng/i.test(clean)) return '马善政楷';
  if (/Zhi Mang Xing/i.test(clean)) return '志莽行书';
  if (/Noto Sans|PingFang|Microsoft YaHei/i.test(clean)) return '思源黑体';
  if (/JetBrains Mono|monospace/i.test(clean)) return '等宽体';
  return FONT_FAMILIES[0].shortLabel;
}

export function getFontSizeShortLabel(fontSize: string): string {
  const matched = FONT_SIZES.find((s) => s.value === fontSize);
  return matched ? matched.shortLabel : fontSize || '四号';
}

export function stepFontSize(currentSize: string, direction: 1 | -1): string {
  const idx = FONT_SIZES.findIndex((s) => s.value === currentSize);
  const baseIdx = idx >= 0 ? idx : FONT_SIZES.findIndex((s) => s.value === '16px');
  const nextIdx = Math.min(FONT_SIZES.length - 1, Math.max(0, baseIdx + direction));
  return FONT_SIZES[nextIdx].value;
}

export function shouldShowSelectionBubbleMenu(params: {
  isPreview: boolean;
  isComposing: boolean;
  selectionEmpty: boolean;
  isImageSelected: boolean;
  selectedText: string;
}): boolean {
  if (params.isPreview || params.isComposing) return false;
  if (params.selectionEmpty || params.isImageSelected) return false;
  return params.selectedText.trim().length > 0;
}

export function clampContextMenuPosition(params: {
  x: number;
  y: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  padding?: number;
}): { left: number; top: number } {
  const pad = params.padding ?? 8;
  const maxLeft = Math.max(pad, params.viewportWidth - params.menuWidth - pad);
  const maxTop = Math.max(pad, params.viewportHeight - params.menuHeight - pad);
  return {
    left: Math.min(Math.max(pad, params.x), maxLeft),
    top: Math.min(Math.max(pad, params.y), maxTop),
  };
}

const STRIPPED_PROSE_STYLE_PROPS = new Set([
  'line-height',
  'font-size',
  'font-family',
]);

const PROSE_TAG_RE = /<(p|span|h[1-6]|li|blockquote|strong|em|u|a)\b([^>]*)>/gi;

/**
 * Strip pasted/editor inline typography declarations (`line-height`, `font-size`,
 * `font-family`) from prose tags while preserving alignment (`text-align`),
 * emphasis (`font-weight`, `color`), and system `<table>` block styling.
 */
export function stripInlineTypographyStyles(html?: string): string {
  if (!html) return '';
  return html.replace(PROSE_TAG_RE, (full, tag: string, attrs: string) => {
    if (!/\bstyle\s*=/i.test(attrs)) return full;
    const nextAttrs = attrs.replace(
      /\s*\bstyle\s*=\s*(["'])([\s\S]*?)\1/gi,
      (_m: string, quote: string, styleBody: string) => {
        const kept = styleBody
          .split(';')
          .map((decl) => decl.trim())
          .filter(Boolean)
          .filter((decl) => {
            const colonIdx = decl.indexOf(':');
            if (colonIdx <= 0) return false;
            const prop = decl.slice(0, colonIdx).trim().toLowerCase();
            return !STRIPPED_PROSE_STYLE_PROPS.has(prop);
          });
        if (kept.length === 0) return '';
        return ` style=${quote}${kept.join('; ')}${quote}`;
      },
    );
    return `<${tag}${nextAttrs}>`;
  });
}

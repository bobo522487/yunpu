import type { Editor } from '@tiptap/core';

export const DEFAULT_ARTICLE_FONT_STACK =
  "'Noto Serif SC', 'Source Han Serif SC', 'Songti SC', serif";

export const DEFAULT_ARTICLE_HEADING_FONT_STACK =
  "'Noto Sans SC', 'Source Han Sans SC', 'PingFang SC', 'Microsoft YaHei', sans-serif";

export const FONT_FAMILIES = [
  {
    label: '思源宋体',
    shortLabel: '思源宋体',
    value: DEFAULT_ARTICLE_FONT_STACK,
  },
  {
    label: '思源黑体',
    shortLabel: '思源黑体',
    value: DEFAULT_ARTICLE_HEADING_FONT_STACK,
  },
  {
    label: '朝华标题体',
    shortLabel: '朝华标题体',
    value: "'ZhaohuaMinA Bold', 'ZhaohuaMinA', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '京华老宋体',
    shortLabel: '京华老宋',
    value: "'KingHwa_OldSong', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '汇文明朝体',
    shortLabel: '汇文明朝',
    value: "'Huiwen-mincho', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '朱雀仿宋',
    shortLabel: '朱雀仿宋',
    value: "'Zhuque Fangsong', 'Noto Serif SC', 'Songti SC', serif",
  },
  {
    label: '黄令东齐伋复刻体',
    shortLabel: '齐伋复刻体',
    value: "'QIJIC', 'QIJIFALLBACK', 'Noto Serif SC', 'Songti SC', serif",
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
  {
    id: 'puwen-font-zhaohua-min-a',
    href: 'https://fontsapi.zeoseven.com/2101/main/result.css',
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

export const DEFAULT_ARTICLE_FONT_SIZE = '19px';
export const DEFAULT_ARTICLE_HEADING_SIZES = {
  h1: '29px',
  h2: '21px',
  h3: '20px',
} as const;
export const ARTICLE_HEADING_FONT_STACK = DEFAULT_ARTICLE_HEADING_FONT_STACK;

// 标准国标 / Word / WPS 中文字号阶梯（96dpi 下 1pt = 4/3px 取整）；谱书默认：正文 四号(19px)、H3 小三(20px)、H2 三号(21px)、H1 二号(29px)
export const FONT_SIZES = [
  { label: '小五 (9pt)', shortLabel: '小五', value: '12px' },
  { label: '五号 (10.5pt)', shortLabel: '五号', value: '14px' },
  { label: '小四 (12pt)', shortLabel: '小四', value: '16px' },
  { label: '四号 (14pt)', shortLabel: '四号', value: '19px' },
  { label: '小三 (15pt)', shortLabel: '小三', value: '20px' },
  { label: '三号 (16pt)', shortLabel: '三号', value: '21px' },
  { label: '小二 (18pt)', shortLabel: '小二', value: '24px' },
  { label: '二号 (22pt)', shortLabel: '二号', value: '29px' },
  { label: '小一 (24pt)', shortLabel: '小一', value: '32px' },
  { label: '一号 (26pt)', shortLabel: '一号', value: '35px' },
  { label: '小初 (36pt)', shortLabel: '小初', value: '48px' },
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

export const LINE_HEIGHT_PRESET_VALUES = [
  '1.2',
  '1.35',
  '1.5',
  '1.75',
  '2.0',
] as const;

export type LineHeightPresetValue = (typeof LINE_HEIGHT_PRESET_VALUES)[number];

export const DEFAULT_ARTICLE_LINE_HEIGHT: LineHeightPresetValue = '1.5';

export function normalizeLineHeightValue(
  raw: string | number | null | undefined,
): string | null {
  if (raw == null) return null;
  const trimmed = String(raw).trim();
  if (!trimmed || trimmed === 'default' || trimmed === 'normal') return null;
  const num = Number(trimmed);
  if (Number.isFinite(num) && num > 0) {
    if (Math.abs(num - 1.2) < 1e-6) return '1.2';
    if (Math.abs(num - 1.35) < 1e-6) return '1.35';
    if (Math.abs(num - 1.5) < 1e-6) return '1.5';
    if (Math.abs(num - 1.75) < 1e-6) return '1.75';
    if (Math.abs(num - 2.0) < 1e-6) return '2.0';
    if (Math.abs(num - 1.8) < 1e-6) return '1.8';
    return String(num);
  }
  return trimmed;
}

export const LINE_HEIGHT_OPTIONS: ReadonlyArray<{
  label: string;
  value: 'default' | LineHeightPresetValue;
}> = [
  { label: '跟随通用', value: 'default' },
  { label: '1.2 倍', value: '1.2' },
  { label: '1.35 倍', value: '1.35' },
  { label: '1.5 倍', value: '1.5' },
  { label: '1.75 倍', value: '1.75' },
  { label: '2.0 倍', value: '2.0' },
];

export type SelectionLineHeightState =
  | { kind: 'default' }
  | { kind: 'explicit'; value: string }
  | { kind: 'mixed' };

/**
 * 检查当前选区内全部正文段落与标题块的行距状态：
 * - 全部继承通用行距 -> `{ kind: 'default' }`
 * - 全部拥有相同的显式行距 -> `{ kind: 'explicit', value }`
 * - 跨多段且行距不一致 -> `{ kind: 'mixed' }`
 */
export function resolveSelectionLineHeight(
  editor: Editor | null | undefined,
): SelectionLineHeightState {
  if (!editor) return { kind: 'default' };
  const { from, to, $from } = editor.state.selection;
  const values = new Set<string | null>();

  editor.state.doc.nodesBetween(from, to, (node) => {
    if (node.type.name === 'paragraph' || node.type.name === 'heading') {
      values.add(
        normalizeLineHeightValue(
          node.attrs?.lineHeight as string | null | undefined,
        ),
      );
    }
  });

  if (values.size === 0) {
    for (let depth = $from.depth; depth > 0; depth -= 1) {
      const node = $from.node(depth);
      if (node.type.name === 'paragraph' || node.type.name === 'heading') {
        values.add(
          normalizeLineHeightValue(
            node.attrs?.lineHeight as string | null | undefined,
          ),
        );
        break;
      }
    }
  }

  if (values.size > 1) return { kind: 'mixed' };
  const [only] = values;
  if (!only) return { kind: 'default' };
  return { kind: 'explicit', value: only };
}

const FONT_FAMILY_FALLBACK_MATCHERS: ReadonlyArray<readonly [RegExp, string]> = [
  [/Zhaohua/i, '朝华标题体'],
  [/QIJIC|QIJIFALLBACK/i, '齐伋复刻体'],
  [/LXGW|Kaiti|KaiTi/i, '霞鹜文楷'],
  [/Zhuque/i, '朱雀仿宋'],
  [/Huiwen/i, '汇文明朝'],
  [/KingHwa/i, '京华老宋'],
  [/Ma Shan Zheng/i, '马善政楷'],
  [/Zhi Mang Xing/i, '志莽行书'],
  [/Noto Serif|Source Han Serif|SimSun|Songti SC|STSong|FangSong|STFangsong/i, '思源宋体'],
  [/Noto Sans|Source Han Sans|SimHei|Heiti SC|PingFang|Microsoft YaHei/i, '思源黑体'],
  [/JetBrains Mono|monospace/i, '等宽体'],
];

export function getFontFamilyShortLabel(fontFamily: string): string {
  const clean = fontFamily.trim();
  if (!clean) return FONT_FAMILIES[0].shortLabel;
  const matched = FONT_FAMILIES.find((f) => f.value === clean);
  if (matched) return matched.shortLabel;
  // 按首字体优先兼容标准系统字体栈与历史保存字体栈
  const firstFont = clean.split(',')[0] ?? clean;
  for (const [pattern, label] of FONT_FAMILY_FALLBACK_MATCHERS) {
    if (pattern.test(firstFont)) return label;
  }
  for (const [pattern, label] of FONT_FAMILY_FALLBACK_MATCHERS) {
    if (pattern.test(clean)) return label;
  }
  return FONT_FAMILIES[0].shortLabel;
}

export function getFontSizeShortLabel(fontSize: string): string {
  const matched = FONT_SIZES.find((s) => s.value === fontSize);
  return matched ? matched.shortLabel : fontSize || '四号';
}

export function stepFontSize(currentSize: string, direction: 1 | -1): string {
  const idx = FONT_SIZES.findIndex((s) => s.value === currentSize);
  const baseIdx =
    idx >= 0
      ? idx
      : FONT_SIZES.findIndex((s) => s.value === DEFAULT_ARTICLE_FONT_SIZE);
  const nextIdx = Math.min(FONT_SIZES.length - 1, Math.max(0, baseIdx + direction));
  return FONT_SIZES[nextIdx].value;
}

export type ArticleBlockStyle = 'p' | 'h1' | 'h2' | 'h3';

export function resolveActiveBlockStyle(
  editor: Editor | null | undefined,
): ArticleBlockStyle {
  if (!editor) return 'p';
  if (editor.isActive('heading', { level: 1 })) return 'h1';
  if (editor.isActive('heading', { level: 2 })) return 'h2';
  if (editor.isActive('heading', { level: 3 })) return 'h3';
  return 'p';
}

export function getDefaultBlockFontFamily(style: ArticleBlockStyle): string {
  return style === 'p'
    ? DEFAULT_ARTICLE_FONT_STACK
    : DEFAULT_ARTICLE_HEADING_FONT_STACK;
}

export function getDefaultBlockFontSize(style: ArticleBlockStyle): string {
  return style === 'p'
    ? DEFAULT_ARTICLE_FONT_SIZE
    : DEFAULT_ARTICLE_HEADING_SIZES[style];
}

/**
 * 解析当前活动块的有效样式、字体与字号，未显式设置行内样式时回退到当前块的默认字体（正文宋体、标题黑体）与默认字号。
 */
export function resolveActiveBlockTypography(
  editor: Editor | null | undefined,
): {
  blockStyle: ArticleBlockStyle;
  defaultFontFamily: string;
  defaultFontSize: string;
  fontFamily: string;
  fontSize: string;
} {
  const blockStyle = resolveActiveBlockStyle(editor);
  const defaultFontFamily = getDefaultBlockFontFamily(blockStyle);
  const defaultFontSize = getDefaultBlockFontSize(blockStyle);
  const textStyleAttrs = editor?.getAttributes('textStyle');
  const explicitFontFamily = (textStyleAttrs?.fontFamily as string) || '';
  const explicitFontSize = (textStyleAttrs?.fontSize as string) || '';
  return {
    blockStyle,
    defaultFontFamily,
    defaultFontSize,
    fontFamily: explicitFontFamily || defaultFontFamily,
    fontSize: explicitFontSize || defaultFontSize,
  };
}

/**
 * 应用正文或标题 1–3 段落样式，并清除选区内冲突的行内字号与字体（保留加粗、颜色、下划线等强调标记）。
 */
export function applyBlockStyle(
  editor: Editor,
  style: ArticleBlockStyle,
): void {
  const chain = editor.chain().focus();
  if (style === 'p') {
    chain.setParagraph();
  } else {
    const level = style === 'h1' ? 1 : style === 'h2' ? 2 : 3;
    chain.setHeading({ level });
  }
  chain.unsetFontSize().unsetFontFamily().run();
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

/**
 * 解析当前活动块的有效首行缩进（`'0'` 或 `'2em'`）。
 * 正文段落通过 `.article-word-prose p` 默认缩进 `2em`，标题默认无缩进 `0`。
 */
export function resolveBlockTextIndent(
  editor: Editor | null | undefined,
): '0' | '2em' {
  if (!editor) return '2em';
  const activeBlockType = editor.isActive('heading') ? 'heading' : 'paragraph';
  const raw = editor.getAttributes(activeBlockType)?.textIndent as
    | string
    | null
    | undefined;
  if (raw === '0') return '0';
  if (raw === '2em') return '2em';
  return activeBlockType === 'paragraph' ? '2em' : '0';
}

/**
 * 清除行内格式标记、将块级节点重置为正文段落、清空行距，并显式去除首行 2 字缩进。
 */
export function clearEditorFormatting(editor: Editor): void {
  editor
    .chain()
    .focus()
    .unsetAllMarks()
    .clearNodes()
    .setLineHeight(null)
    .setTextIndent('0')
    .run();
}

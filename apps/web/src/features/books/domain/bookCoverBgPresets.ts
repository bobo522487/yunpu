/**
 * 谱书封面与装帧页内置矢量预设底图（ADR-0206）：
 * - 以 `preset:<id>` 令牌存入既有 `publishingMeta.customPageImages`（无需数据库迁移）；
 * - 编译阶段通过 `resolveCoverBgImageUrl` 解析为内联 SVG Data URI，Web 画布与 PDF 导出同源渲染。
 */

export type CoverBgPresetId =
  | 'xuan_gold'
  | 'qinglv_landscape'
  | 'yunjin_cloud'
  | 'songzhu_shadow'
  | 'indigo_cloth'
  | 'cinnabar_brocade';

export interface CoverBgPresetSpec {
  id: CoverBgPresetId;
  label: string;
  description: string;
  swatchColor: string;
  svg: string;
}

export const COVER_BG_PRESET_PREFIX = 'preset:';

export const COVER_BG_PRESETS: readonly CoverBgPresetSpec[] = [
  {
    id: 'xuan_gold',
    label: '洒金宣纸',
    description: '暖米宣纸底配细腻金箔点缀',
    swatchColor: '#F3EAD6',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#F7F0E0"/>
          <stop offset="55%" stop-color="#EFE4CA"/>
          <stop offset="100%" stop-color="#E7D8B6"/>
        </linearGradient>
        <radialGradient id="glow" cx="50%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#FFFDF7" stop-opacity="0.55"/>
          <stop offset="100%" stop-color="#D4B475" stop-opacity="0.12"/>
        </radialGradient>
      </defs>
      <rect width="600" height="840" fill="url(#bg)"/>
      <rect width="600" height="840" fill="url(#glow)"/>
      <g fill="#C89F4B" opacity="0.45">
        <rect x="68" y="84" width="10" height="8" rx="1" transform="rotate(14 73 88)"/>
        <rect x="492" y="112" width="12" height="9" rx="1" transform="rotate(-18 498 116)"/>
        <rect x="148" y="210" width="7" height="6" rx="1" transform="rotate(28 151 213)"/>
        <rect x="420" y="246" width="9" height="7" rx="1" transform="rotate(-10 424 249)"/>
        <rect x="96" y="420" width="11" height="8" rx="1" transform="rotate(22 101 424)"/>
        <rect x="518" y="388" width="8" height="8" rx="1" transform="rotate(-24 522 392)"/>
        <rect x="210" y="590" width="9" height="7" rx="1" transform="rotate(11 214 593)"/>
        <rect x="462" y="640" width="12" height="9" rx="1" transform="rotate(-15 468 644)"/>
        <rect x="116" y="742" width="10" height="7" rx="1" transform="rotate(19 121 745)"/>
        <rect x="348" y="768" width="8" height="6" rx="1" transform="rotate(-20 352 771)"/>
      </g>
      <g fill="#B68B3A" opacity="0.28">
        <circle cx="280" cy="140" r="3"/>
        <circle cx="530" cy="276" r="2.5"/>
        <circle cx="72" cy="576" r="3"/>
        <circle cx="386" cy="492" r="2.5"/>
        <circle cx="264" cy="708" r="3.5"/>
      </g>
    </svg>`,
  },
  {
    id: 'qinglv_landscape',
    label: '青绿山水',
    description: '淡青远山层峦叠翠意境',
    swatchColor: '#C9D8CD',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#EEF3EC"/>
          <stop offset="55%" stop-color="#E3ECE3"/>
          <stop offset="100%" stop-color="#D2E0D5"/>
        </linearGradient>
        <linearGradient id="m1" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#8FB0A1" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="#6B8F80" stop-opacity="0.16"/>
        </linearGradient>
        <linearGradient id="m2" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#5F8677" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#3E6356" stop-opacity="0.28"/>
        </linearGradient>
        <linearGradient id="m3" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#3B6155" stop-opacity="0.58"/>
          <stop offset="100%" stop-color="#25423A" stop-opacity="0.42"/>
        </linearGradient>
      </defs>
      <rect width="600" height="840" fill="url(#sky)"/>
      <circle cx="465" cy="148" r="44" fill="#D9B778" opacity="0.22"/>
      <path d="M0 570 Q110 470 220 535 T455 500 T600 545 L600 840 L0 840 Z" fill="url(#m1)"/>
      <path d="M0 640 Q150 545 300 618 T600 580 L600 840 L0 840 Z" fill="url(#m2)"/>
      <path d="M0 715 Q180 650 365 710 T600 682 L600 840 L0 840 Z" fill="url(#m3)"/>
      <path d="M40 600 Q160 582 280 602 T560 594" fill="none" stroke="#FFFFFF" stroke-opacity="0.42" stroke-width="10" stroke-linecap="round"/>
    </svg>`,
  },
  {
    id: 'yunjin_cloud',
    label: '云锦祥云',
    description: '雅致米金云纹平铺底纹',
    swatchColor: '#EAE0C8',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F2E9D6"/>
          <stop offset="100%" stop-color="#E3D3B2"/>
        </linearGradient>
        <pattern id="cloud" width="120" height="84" patternUnits="userSpaceOnUse">
          <path d="M18 46 C18 35 32 32 38 40 C43 27 64 27 70 40 C78 33 94 37 94 48 C94 56 85 60 74 60 L32 60 C23 60 18 54 18 46 Z" fill="none" stroke="#B69352" stroke-opacity="0.26" stroke-width="1.6"/>
          <path d="M68 18 C73 10 89 10 95 19" fill="none" stroke="#B69352" stroke-opacity="0.2" stroke-width="1.3" stroke-linecap="round"/>
        </pattern>
      </defs>
      <rect width="600" height="840" fill="url(#bg)"/>
      <rect width="600" height="840" fill="url(#cloud)"/>
      <rect x="28" y="28" width="544" height="784" fill="none" stroke="#B69352" stroke-opacity="0.32" stroke-width="1.5"/>
    </svg>`,
  },
  {
    id: 'songzhu_shadow',
    label: '松竹墨影',
    description: '水墨清竹疏影留白构图',
    swatchColor: '#E5E7E4',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#F5F5F2"/>
          <stop offset="100%" stop-color="#E6E7E2"/>
        </linearGradient>
      </defs>
      <rect width="600" height="840" fill="url(#paper)"/>
      <g stroke="#4B5563" stroke-linecap="round" opacity="0.16">
        <path d="M510 840 L526 520 L542 180" stroke-width="5" fill="none"/>
        <path d="M558 840 L568 580 L576 320" stroke-width="3.5" fill="none"/>
        <path d="M524 540 L458 492" stroke-width="2" fill="none"/>
        <path d="M534 360 L470 318" stroke-width="2" fill="none"/>
        <path d="M566 610 L506 566" stroke-width="1.8" fill="none"/>
      </g>
      <g fill="#374151" opacity="0.14">
        <ellipse cx="445" cy="482" rx="30" ry="5" transform="rotate(-24 445 482)"/>
        <ellipse cx="472" cy="512" rx="26" ry="4.5" transform="rotate(14 472 512)"/>
        <ellipse cx="458" cy="308" rx="32" ry="5" transform="rotate(-18 458 308)"/>
        <ellipse cx="486" cy="338" rx="24" ry="4.5" transform="rotate(20 486 338)"/>
        <ellipse cx="496" cy="558" rx="28" ry="4.5" transform="rotate(-26 496 558)"/>
      </g>
    </svg>`,
  },
  {
    id: 'indigo_cloth',
    label: '靛蓝织锦',
    description: '深靛蓝古籍绫布经纬纹理',
    swatchColor: '#1E334E',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="indigo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#223A59"/>
          <stop offset="50%" stop-color="#1A2E47"/>
          <stop offset="100%" stop-color="#132236"/>
        </linearGradient>
        <pattern id="weave" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M0 12 L24 12 M12 0 L12 24" stroke="#93B4DC" stroke-opacity="0.09" stroke-width="1"/>
          <path d="M0 0 L24 24 M24 0 L0 24" stroke="#E2C48D" stroke-opacity="0.06" stroke-width="0.8"/>
        </pattern>
      </defs>
      <rect width="600" height="840" fill="url(#indigo)"/>
      <rect width="600" height="840" fill="url(#weave)"/>
      <rect x="24" y="24" width="552" height="792" fill="none" stroke="#D4B475" stroke-opacity="0.28" stroke-width="1.5"/>
    </svg>`,
  },
  {
    id: 'cinnabar_brocade',
    label: '朱砂绫锦',
    description: '深朱红礼制锦缎回纹暗底',
    swatchColor: '#6E2220',
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 840" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id="red" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#7B2724"/>
          <stop offset="55%" stop-color="#641E1C"/>
          <stop offset="100%" stop-color="#4D1514"/>
        </linearGradient>
        <pattern id="diamond" width="44" height="44" patternUnits="userSpaceOnUse">
          <path d="M22 4 L40 22 L22 40 L4 22 Z" fill="none" stroke="#E7C686" stroke-opacity="0.14" stroke-width="1.2"/>
          <circle cx="22" cy="22" r="2.2" fill="#E7C686" fill-opacity="0.16"/>
        </pattern>
      </defs>
      <rect width="600" height="840" fill="url(#red)"/>
      <rect width="600" height="840" fill="url(#diamond)"/>
      <rect x="24" y="24" width="552" height="792" fill="none" stroke="#E7C686" stroke-opacity="0.32" stroke-width="1.5"/>
    </svg>`,
  },
];

const PRESET_MAP = new Map<CoverBgPresetId, CoverBgPresetSpec>(
  COVER_BG_PRESETS.map((preset) => [preset.id, preset]),
);

const PRESET_DATA_URI_CACHE = new Map<CoverBgPresetId, string>();

export function encodeCoverBgPresetToken(id: CoverBgPresetId): string {
  return `${COVER_BG_PRESET_PREFIX}${id}`;
}

export function parseCoverBgPresetId(
  raw?: string | null,
): CoverBgPresetId | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed.startsWith(COVER_BG_PRESET_PREFIX)) return null;
  const candidate = trimmed.slice(COVER_BG_PRESET_PREFIX.length) as CoverBgPresetId;
  return PRESET_MAP.has(candidate) ? candidate : null;
}

export function isCoverBgPresetToken(raw?: string | null): boolean {
  return parseCoverBgPresetId(raw) !== null;
}

export function getCoverBgPresetDataUri(id: CoverBgPresetId): string {
  const cached = PRESET_DATA_URI_CACHE.get(id);
  if (cached) return cached;
  const spec = PRESET_MAP.get(id);
  if (!spec) return '';
  const compact = spec.svg.replace(/\s+/g, ' ').trim();
  const uri = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(compact)}`;
  PRESET_DATA_URI_CACHE.set(id, uri);
  return uri;
}

/**
 * 将 `customPageImages[pageKey]` 解析为可直接用于 Web `<img>` 与 PDF 渲染器的 URL：
 * - `preset:<id>` 转为内联 SVG Data URI；
 * - 普通 HTTP/Data URL 原样透传；
 * - 空字符串返回 undefined。
 */
export function resolveCoverBgImageUrl(
  raw?: string | null,
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const presetId = parseCoverBgPresetId(trimmed);
  if (presetId) {
    return getCoverBgPresetDataUri(presetId);
  }
  return trimmed;
}

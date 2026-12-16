import React from 'react';
import { sanitizeQrImageDataUrl } from '../domain/bookCover';

/**
 * 谱书封面/扉页/版权页矢量装饰艺术组件与打印校样同源 HTML-SVG 构建器（ADR-0103）。
 * 所有装饰元素均以纯 SVG 矢量绘制，无外链位图依赖，在 Web 预览与浏览器打印/导出 PDF 中 100% 锐利同源。
 */

function escapeAttr(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * 1. 四眼线装订线（封面居左 / 封底居右对称）：
 * 一条贯通天地的白线（距书脊边 8.5%）+ 4 道均布横订线（15% / 40% / 65% / 90%），
 * 精确复刻传统四眼线装家谱的五段式装订比例。
 */
export function buildThreadBindingSvgString(
  side: 'left' | 'right',
  threadColor = '#F3F4F2',
): string {
  const xLine = side === 'left' ? 44 : 474;
  const xEdge = side === 'left' ? 0 : 518;
  const stitches = [109, 291, 473, 655];
  const color = escapeAttr(threadColor);
  const hLines = stitches
    .map(
      (y) =>
        `<line x1="${xEdge}" y1="${y}" x2="${xLine}" y2="${y}" stroke="${color}" stroke-width="1.8" stroke-opacity="0.92" />` +
        `<circle cx="${xLine}" cy="${y}" r="1.9" fill="${color}" fill-opacity="0.96" />`,
    )
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 518 728" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" aria-hidden="true">
    <line x1="${xLine}" y1="0" x2="${xLine}" y2="728" stroke="${color}" stroke-width="1.8" stroke-opacity="0.92" />
    ${hLines}
  </svg>`;
}

export const ThreadBindingSpine: React.FC<{
  side: 'left' | 'right';
  threadColor?: string;
}> = ({ side, threadColor = '#F3F4F2' }) => {
  const xLine = side === 'left' ? 44 : 474;
  const xEdge = side === 'left' ? 0 : 518;
  const stitches = [109, 291, 473, 655];
  return (
    <svg
      viewBox="0 0 518 728"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <line
        x1={xLine}
        y1={0}
        x2={xLine}
        y2={728}
        stroke={threadColor}
        strokeWidth="1.8"
        strokeOpacity="0.92"
      />
      {stitches.map((y) => (
        <g key={y}>
          <line
            x1={xEdge}
            y1={y}
            x2={xLine}
            y2={y}
            stroke={threadColor}
            strokeWidth="1.8"
            strokeOpacity="0.92"
          />
          <circle
            cx={xLine}
            cy={y}
            r="1.9"
            fill={threadColor}
            fillOpacity="0.96"
          />
        </g>
      ))}
    </svg>
  );
};

/**
 * 2. 朱文方印（传统 2×2 右起竖排，如「聚兴堂印」→ 右列「聚」「兴」，左列「堂」「印」）。
 */
export function buildVermilionSealSvgString(
  sealText: string,
  size = 24,
  sealBg = '#B8332A',
): string {
  const chars = Array.from((sealText || '宗谱珍藏').slice(0, 4));
  const c0 = escapeAttr(chars[0] ?? '宗');
  const c1 = escapeAttr(chars[1] ?? '谱');
  const c2 = escapeAttr(chars[2] ?? '珍');
  const c3 = escapeAttr(chars[3] ?? '藏');
  const bg = escapeAttr(sealBg);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 40 40" aria-label="${escapeAttr(sealText)}">
    <rect x="1.5" y="1.5" width="37" height="37" rx="3" fill="${bg}" />
    <rect x="3.5" y="3.5" width="33" height="33" rx="2" fill="none" stroke="#F8E9D8" stroke-width="1" stroke-opacity="0.82" />
    <g fill="#FFF9F2" font-family='"QIJIC","Noto Serif SC","Songti SC",serif' font-size="13.5" font-weight="700" text-anchor="middle" dominant-baseline="central">
      <text x="27" y="13.5">${c0}</text>
      <text x="27" y="27.5">${c1}</text>
      <text x="13" y="13.5">${c2}</text>
      <text x="13" y="27.5">${c3}</text>
    </g>
  </svg>`;
}

export const VermilionSeal: React.FC<{
  sealText: string;
  size?: number;
  sealBg?: string;
}> = ({ sealText, size = 24, sealBg = '#B8332A' }) => {
  const chars = Array.from((sealText || '宗谱珍藏').slice(0, 4));
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-label={sealText}
      className="shrink-0"
    >
      <rect x="1.5" y="1.5" width="37" height="37" rx="3" fill={sealBg} />
      <rect
        x="3.5"
        y="3.5"
        width="33"
        height="33"
        rx="2"
        fill="none"
        stroke="#F8E9D8"
        strokeWidth="1"
        strokeOpacity="0.82"
      />
      <g
        fill="#FFF9F2"
        fontFamily='"QIJIC", "Noto Serif SC", "Songti SC", serif'
        fontSize="13.5"
        fontWeight="700"
        textAnchor="middle"
        dominantBaseline="central"
      >
        <text x="27" y="13.5">
          {chars[0] ?? '宗'}
        </text>
        <text x="27" y="27.5">
          {chars[1] ?? '谱'}
        </text>
        <text x="13" y="13.5">
          {chars[2] ?? '珍'}
        </text>
        <text x="13" y="27.5">
          {chars[3] ?? '藏'}
        </text>
      </g>
    </svg>
  );
};

/**
 * 3. 扉页正面金色双龙祥云护题纹饰（左右镜像对称，护持中轴双竖线与书名）。
 */
function buildSingleDragonScrollInner(): string {
  return `
    <!-- 顶部如意祥云冠 -->
    <path d="M126 118 C118 96, 98 92, 92 106 C86 118, 102 128, 110 120 C115 115, 110 107, 104 109" fill="none" stroke="url(#goldStroke)" stroke-width="2.4" stroke-linecap="round" />
    <path d="M112 132 C94 126, 76 136, 76 152 C76 168, 94 174, 108 164 C118 156, 114 143, 102 145" fill="none" stroke="url(#goldStroke)" stroke-width="2.2" stroke-linecap="round" />
    <path d="M128 152 C116 144, 106 154, 112 164 C118 174, 134 170, 136 158" fill="none" stroke="url(#goldStroke)" stroke-width="2" stroke-linecap="round" />
    <!-- 祥云卷枝与火焰珠 -->
    <path d="M84 178 C62 174, 48 192, 56 210 C64 226, 86 226, 96 212 C104 202, 96 190, 86 194" fill="none" stroke="url(#goldStroke)" stroke-width="2.3" stroke-linecap="round" />
    <path d="M118 188 C100 184, 92 204, 104 218 C114 230, 134 222, 136 206" fill="none" stroke="url(#goldStroke)" stroke-width="2" stroke-linecap="round" />
    <!-- 蟠龙躯干主曲线（S形盘绕） -->
    <path d="M134 234 C116 226, 92 238, 86 260 C80 282, 100 302, 118 308 C136 314, 140 338, 122 356 C104 374, 72 372, 60 350 C48 328, 60 296, 82 288" fill="none" stroke="url(#goldMain)" stroke-width="6.5" stroke-linecap="round" opacity="0.88" />
    <path d="M134 234 C116 226, 92 238, 86 260 C80 282, 100 302, 118 308 C136 314, 140 338, 122 356 C104 374, 72 372, 60 350 C48 328, 60 296, 82 288" fill="none" stroke="#F6E5A8" stroke-width="1.6" stroke-dasharray="4 4" stroke-linecap="round" />
    <!-- 龙头与龙须（朝向中轴书名） -->
    <path d="M134 246 C144 242, 150 250, 146 258 C142 266, 130 268, 124 260 C120 254, 126 248, 134 246 Z" fill="url(#goldMain)" opacity="0.92" />
    <path d="M144 248 C154 236, 158 224, 152 216" fill="none" stroke="url(#goldStroke)" stroke-width="1.6" stroke-linecap="round" />
    <path d="M146 254 C156 256, 160 266, 154 274" fill="none" stroke="url(#goldStroke)" stroke-width="1.4" stroke-linecap="round" />
    <circle cx="137" cy="253" r="1.6" fill="#7D5E1D" />
    <!-- 龙鬃与背鳍纹 -->
    <path d="M108 232 C100 220, 88 220, 82 228 M92 246 C80 238, 68 242, 64 252 M78 268 C64 266, 54 274, 52 286 M56 318 C42 320, 36 332, 42 344 M70 364 C58 374, 60 388, 72 392" fill="none" stroke="url(#goldStroke)" stroke-width="1.9" stroke-linecap="round" />
    <!-- 龙爪与云珠 -->
    <path d="M104 294 C94 300, 88 308, 92 314 M104 294 C98 306, 102 316, 108 318 M104 294 C110 304, 114 310, 118 312" fill="none" stroke="url(#goldStroke)" stroke-width="1.8" stroke-linecap="round" />
    <!-- 下部盘云与底座祥云 -->
    <path d="M126 364 C140 374, 142 396, 126 408 C110 420, 86 414, 78 398" fill="none" stroke="url(#goldMain)" stroke-width="4.5" stroke-linecap="round" opacity="0.86" />
    <path d="M138 416 C122 406, 98 412, 92 426 C86 438, 102 448, 116 442 C126 438, 134 446, 128 456 C120 468, 94 468, 84 454 C74 440, 84 424, 98 424" fill="url(#goldCloud)" fill-opacity="0.45" stroke="url(#goldStroke)" stroke-width="2" stroke-linecap="round" />
    <path d="M148 456 C136 446, 118 448, 114 460 C110 470, 124 478, 138 474 C150 470, 156 462, 148 456 Z" fill="url(#goldCloud)" fill-opacity="0.55" stroke="url(#goldStroke)" stroke-width="1.8" />
    <!-- 灵芝祥云点缀 -->
    <path d="M64 236 C54 228, 42 234, 44 244 C46 252, 58 254, 64 246" fill="url(#goldCloud)" fill-opacity="0.4" stroke="url(#goldStroke)" stroke-width="1.5" />
    <path d="M144 334 C152 328, 156 336, 150 344" fill="none" stroke="url(#goldStroke)" stroke-width="1.6" stroke-linecap="round" />
  `;
}

export function buildTitleDragonFrameSvgString(): string {
  const inner = buildSingleDragonScrollInner();
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 518 728" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" aria-hidden="true">
    <defs>
      <linearGradient id="goldMain" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#DFC476" />
        <stop offset="50%" stop-color="#C8A24A" />
        <stop offset="100%" stop-color="#A6822E" />
      </linearGradient>
      <linearGradient id="goldStroke" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#D7BA69" />
        <stop offset="100%" stop-color="#B08C38" />
      </linearGradient>
      <linearGradient id="goldCloud" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#EBD694" />
        <stop offset="100%" stop-color="#C9A64D" />
      </linearGradient>
    </defs>
    <!-- 中轴左右双竖细线 -->
    <line x1="200" y1="112" x2="200" y2="578" stroke="#4A453F" stroke-width="1.15" stroke-opacity="0.82" />
    <line x1="318" y1="112" x2="318" y2="578" stroke="#4A453F" stroke-width="1.15" stroke-opacity="0.82" />
    <!-- 左侧祥龙祥云 -->
    <g transform="translate(26, 62)">${inner}</g>
    <!-- 右侧镜像祥龙祥云 -->
    <g transform="translate(492, 62) scale(-1, 1)">${inner}</g>
  </svg>`;
}

export const TitlePageDragonFrame: React.FC = () => (
  <div
    className="pointer-events-none absolute inset-0"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: buildTitleDragonFrameSvgString() }}
  />
);

/**
 * 4. 版权页顶部水墨徽派屋檐、红梅枝与飞鹤 + 右下淡墨远山松影底纹。
 */
export function buildCopyrightBackdropSvgString(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 518 728" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" aria-hidden="true">
    <defs>
      <linearGradient id="roofInk" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#222222" />
        <stop offset="100%" stop-color="#585858" />
      </linearGradient>
      <linearGradient id="mtnBack" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#8A9298" stop-opacity="0.22" />
        <stop offset="100%" stop-color="#D7DCE0" stop-opacity="0.04" />
      </linearGradient>
      <linearGradient id="mtnFront" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#4B5359" stop-opacity="0.26" />
        <stop offset="100%" stop-color="#9BA2A8" stop-opacity="0.06" />
      </linearGradient>
    </defs>

    <!-- 顶部水墨黛瓦白墙屋檐 -->
    <g opacity="0.92">
      <!-- 左侧马头墙与黛瓦 -->
      <path d="M0 68 L138 68 L142 74 L0 74 Z" fill="url(#roofInk)" />
      <path d="M0 74 L132 74 L132 82 L0 82 Z" fill="#E8E8E6" />
      <rect x="44" y="84" width="6" height="6" fill="#2A2A2A" />
      <rect x="92" y="84" width="6" height="6" fill="#2A2A2A" />
      <!-- 中央高檐主屋 -->
      <path d="M134 44 L318 44 L326 52 L126 52 Z" fill="url(#roofInk)" />
      <path d="M138 52 L314 52 L314 82 L138 82 Z" fill="#F4F3F0" stroke="#D5D3CE" stroke-width="0.6" />
      <rect x="176" y="60" width="6" height="7" fill="#2B2B2B" />
      <rect x="274" y="60" width="6" height="7" fill="#2B2B2B" />
      <!-- 右侧叠落低檐 -->
      <path d="M312 62 L446 62 L452 68 L306 68 Z" fill="url(#roofInk)" />
      <path d="M316 68 L442 68 L442 84 L316 84 Z" fill="#F0EFEA" />
      <rect x="352" y="72" width="5" height="6" fill="#333" />
      <path d="M402 74 L518 74 L518 81 L396 81 Z" fill="url(#roofInk)" />
      <path d="M406 81 L518 81 L518 90 L406 90 Z" fill="#E6E5E0" />
    </g>

    <!-- 左上红梅折枝 -->
    <g>
      <path d="M0 54 C24 62, 54 60, 82 72 C104 82, 118 68, 134 56" fill="none" stroke="#4D352B" stroke-width="2.2" stroke-linecap="round" />
      <path d="M48 62 C58 50, 74 44, 88 46" fill="none" stroke="#4D352B" stroke-width="1.5" stroke-linecap="round" />
      <path d="M74 68 C84 82, 92 94, 102 98" fill="none" stroke="#4D352B" stroke-width="1.4" stroke-linecap="round" />
      <!-- 红梅花朵 -->
      <g fill="#C6543E">
        <circle cx="20" cy="54" r="4.2" opacity="0.88" />
        <circle cx="38" cy="64" r="3.6" opacity="0.85" />
        <circle cx="64" cy="50" r="4.5" opacity="0.9" />
        <circle cx="88" cy="46" r="3.4" opacity="0.82" />
        <circle cx="104" cy="74" r="4" opacity="0.86" />
        <circle cx="128" cy="58" r="3.2" opacity="0.84" />
        <circle cx="96" cy="94" r="3" opacity="0.78" />
      </g>
      <g fill="#F6D8A8">
        <circle cx="20" cy="54" r="1.2" />
        <circle cx="64" cy="50" r="1.3" />
        <circle cx="104" cy="74" r="1.1" />
      </g>
    </g>

    <!-- 左上水墨飞鹤 -->
    <g transform="translate(86, 118) scale(0.9)" opacity="0.82">
      <path d="M4 14 C16 8, 28 10, 38 14 C28 16, 16 17, 4 14 Z" fill="#2A2A2A" />
      <path d="M16 11 C22 2, 32 -2, 40 2 C32 6, 26 10, 22 12 Z" fill="#3D3D3D" />
      <path d="M12 14 C4 18, -2 22, -6 20 C0 16, 6 14, 12 14 Z" fill="#1F1F1F" />
      <path d="M36 14 L46 15" stroke="#222" stroke-width="1.1" stroke-linecap="round" />
      <circle cx="38" cy="13.5" r="1.2" fill="#B8332A" />
    </g>

    <!-- 右中双燕 -->
    <g transform="translate(394, 344)" fill="#1F1E1C" opacity="0.88">
      <!-- 上燕 -->
      <path d="M18 14 C10 6, 2 4, -2 8 C4 10, 10 14, 14 18 C8 22, 4 28, 2 32 C10 28, 16 24, 22 20 C28 24, 34 26, 40 22 C34 18, 28 14, 24 10 C28 4, 32 0, 34 -4 C26 0, 22 6, 18 14 Z" />
      <!-- 下燕 -->
      <g transform="translate(-26, 36) scale(0.86)">
        <path d="M18 14 C10 6, 2 4, -2 8 C4 10, 10 14, 14 18 C8 22, 4 28, 2 32 C10 28, 16 24, 22 20 C28 24, 34 26, 40 22 C34 18, 28 14, 24 10 C28 4, 32 0, 34 -4 C26 0, 22 6, 18 14 Z" />
      </g>
    </g>

    <!-- 右下淡墨远山松影底纹 -->
    <g>
      <path d="M196 728 C242 666, 288 642, 336 658 C374 670, 412 612, 456 592 C482 580, 502 592, 518 606 L518 728 Z" fill="url(#mtnBack)" />
      <path d="M294 728 C334 676, 376 664, 412 678 C442 632, 476 610, 518 634 L518 728 Z" fill="url(#mtnFront)" />
      <path d="M358 728 C392 694, 434 676, 476 692 C494 674, 508 668, 518 672 L518 728 Z" fill="#3E464C" fill-opacity="0.16" />
      <!-- 山脊松林小影 -->
      <g fill="#4A5258" fill-opacity="0.24">
        <path d="M446 692 L451 674 L456 692 Z" />
        <path d="M460 698 L466 676 L472 698 Z" />
        <path d="M484 702 L490 680 L496 702 Z" />
        <path d="M418 712 L423 696 L428 712 Z" />
      </g>
    </g>
  </svg>`;
}

export const CopyrightBackdropArtwork: React.FC = () => (
  <div
    className="pointer-events-none absolute inset-0"
    aria-hidden="true"
    dangerouslySetInnerHTML={{ __html: buildCopyrightBackdropSvgString() }}
  />
);

/**
 * 5. 版权页居中水墨圆环（Enso）+ 小程序码 + 右侧朱文竖印「扫码阅谱」。
 */
export function buildCopyrightQrMedallionHtml(qrImageDataUrl?: string): string {
  const safeQr = sanitizeQrImageDataUrl(qrImageDataUrl);
  const qrInner = safeQr
    ? `<img src="${escapeAttr(safeQr)}" alt="扫码阅谱小程序码" style="width:120px;height:120px;object-fit:contain;border-radius:50%;background:#ffffff;padding:6px;box-sizing:border-box;" />`
    : `<div style="width:112px;height:112px;border-radius:50%;border:1.5px dashed #8C857B;display:flex;align-items:center;justify-content:center;color:#6E675E;font-size:12px;text-align:center;line-height:1.5;background:rgba(255,253,249,0.9);">小程序码<br/>自动生成</div>`;

  return `<div style="position:relative;width:196px;height:196px;display:flex;align-items:center;justify-content:center;">
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 220 220" style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none;" aria-hidden="true">
      <circle cx="110" cy="110" r="88" fill="none" stroke="#1E1D1B" stroke-width="11" stroke-linecap="round" stroke-dasharray="470 90" transform="rotate(-118 110 110)" opacity="0.9" />
      <circle cx="110" cy="110" r="95" fill="none" stroke="#2D2B28" stroke-width="2.6" stroke-dasharray="160 40 80 30" transform="rotate(-30 110 110)" opacity="0.52" />
      <circle cx="110" cy="110" r="81" fill="none" stroke="#3D3A36" stroke-width="1.8" stroke-dasharray="90 35 120 45" transform="rotate(42 110 110)" opacity="0.4" />
      <!-- 顶部飞白墨锋 -->
      <path d="M116 20 C138 22, 162 34, 174 52 C156 44, 134 36, 108 32 Z" fill="#1C1B19" opacity="0.88" />
    </svg>
    <div style="position:relative;z-index:1;display:flex;align-items:center;justify-content:center;">
      ${qrInner}
    </div>
    <!-- 右侧朱文竖印：扫码阅谱 -->
    <div style="position:absolute;right:-4px;top:50%;transform:translateY(-50%);background:#B8332A;color:#FFF9F2;border:1.5px solid #B8332A;outline:1px solid #FFF9F2;outline-offset:-3px;border-radius:2px;padding:6px 4px;writing-mode:vertical-rl;text-orientation:upright;font-size:12px;letter-spacing:3px;line-height:1;font-family:'QIJIC','Noto Serif SC',serif;font-weight:600;box-shadow:0 2px 6px rgba(184,51,42,0.22);">扫码阅谱</div>
  </div>`;
}

export const CopyrightQrMedallion: React.FC<{ qrImageDataUrl?: string }> = ({
  qrImageDataUrl,
}) => {
  const safeQr = sanitizeQrImageDataUrl(qrImageDataUrl);
  return (
  <div className="relative flex h-[196px] w-[196px] items-center justify-center">
    <svg
      viewBox="0 0 220 220"
      className="pointer-events-none absolute inset-0 h-full w-full"
      aria-hidden="true"
    >
      <circle
        cx="110"
        cy="110"
        r="88"
        fill="none"
        stroke="#1E1D1B"
        strokeWidth="11"
        strokeLinecap="round"
        strokeDasharray="470 90"
        transform="rotate(-118 110 110)"
        opacity="0.9"
      />
      <circle
        cx="110"
        cy="110"
        r="95"
        fill="none"
        stroke="#2D2B28"
        strokeWidth="2.6"
        strokeDasharray="160 40 80 30"
        transform="rotate(-30 110 110)"
        opacity="0.52"
      />
      <circle
        cx="110"
        cy="110"
        r="81"
        fill="none"
        stroke="#3D3A36"
        strokeWidth="1.8"
        strokeDasharray="90 35 120 45"
        transform="rotate(42 110 110)"
        opacity="0.4"
      />
      <path
        d="M116 20 C138 22, 162 34, 174 52 C156 44, 134 36, 108 32 Z"
        fill="#1C1B19"
        opacity="0.88"
      />
    </svg>
    <div className="relative z-10 flex items-center justify-center">
      {safeQr ? (
        <img
          src={safeQr}
          alt="扫码阅谱小程序码"
          className="h-[120px] w-[120px] rounded-full bg-white object-contain p-1.5"
        />
      ) : (
        <div className="flex h-[112px] w-[112px] items-center justify-center rounded-full border border-dashed border-[#8C857B] bg-[#FFFDF9]/90 text-center text-[12px] leading-snug text-[#6E675E]">
          小程序码
          <br />
          自动生成
        </div>
      )}
    </div>
    <div
      className="absolute -right-1 top-1/2 -translate-y-1/2 rounded-[2px] border border-[#B8332A] bg-[#B8332A] px-1 py-1.5 text-[12px] font-semibold leading-none text-[#FFF9F2] shadow-xs"
      style={{
        writingMode: 'vertical-rl',
        textOrientation: 'upright',
        letterSpacing: '3px',
        fontFamily: '"QIJIC", "Noto Serif SC", serif',
        outline: '1px solid rgba(255,249,242,0.82)',
        outlineOffset: '-3px',
      }}
    >
      扫码阅谱
    </div>
  </div>
  );
};

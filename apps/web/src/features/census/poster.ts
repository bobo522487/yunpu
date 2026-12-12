import QRCode from 'qrcode';
import type { CensusTaskDto, CensusTaskQrDto } from '@yunpu/shared';

export type CensusTaskDisplayStatus = 'active' | 'paused' | 'closed' | 'expired';

export interface CensusTaskDisplayMeta {
  status: CensusTaskDisplayStatus;
  label: string;
  accepting: boolean;
}

export function resolveCensusTaskDisplayState(
  task: Pick<CensusTaskDto, 'status' | 'expiresAt'>,
  now: Date = new Date(),
): CensusTaskDisplayMeta {
  if (task.status === 'closed') {
    return { status: 'closed', label: '已关闭', accepting: false };
  }
  if (task.status === 'paused') {
    return { status: 'paused', label: '已暂停', accepting: false };
  }
  if (task.expiresAt) {
    const expiresTime = new Date(task.expiresAt).getTime();
    if (!Number.isNaN(expiresTime) && expiresTime <= now.getTime()) {
      return { status: 'expired', label: '已过期', accepting: false };
    }
  }
  return { status: 'active', label: '进行中', accepting: true };
}

export function formatCensusDate(iso: string | null): string {
  if (!iso) return '长期有效';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '长期有效';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export interface CensusPosterCaption {
  familyHeading: string;
  taskTitle: string;
  scopeLine: string;
  anchorHint: string | null;
  passcodeLine: string;
  expiryLine: string;
  footerLine: string;
}

export function buildCensusPosterCaption(input: {
  familyName: string;
  hallName?: string | null;
  task: Pick<
    CensusTaskDto,
    'title' | 'lineageName' | 'anchorPersonName' | 'hasPasscode' | 'expiresAt'
  >;
  passcodePlain?: string | null;
}): CensusPosterCaption {
  const familyName = input.familyName.trim() || '云谱家族';
  const hall = input.hallName?.trim();
  const familyHeading = hall ? `${familyName} · ${hall}` : familyName;
  const scopeLine = `归属谱系图：${input.task.lineageName || '未命名谱系图'}`;
  const anchorHint = input.task.anchorPersonName
    ? `支脉锚点：${input.task.anchorPersonName}（支下成员登记）`
    : null;

  let passcodeLine = '无需口令 · 微信扫码即可填报';
  if (input.passcodePlain?.trim()) {
    passcodeLine = `填报口令：${input.passcodePlain.trim()}`;
  } else if (input.task.hasPasscode) {
    passcodeLine = '本任务已设口令 · 请向修谱人获取';
  }

  const expiryLine = input.task.expiresAt
    ? `截止日期：${formatCensusDate(input.task.expiresAt)}`
    : '有效期：长期有效';

  return {
    familyHeading,
    taskTitle: input.task.title.trim() || '家族采丁信息登记',
    scopeLine,
    anchorHint,
    passcodeLine,
    expiryLine,
    footerLine: '微信长按或扫一扫 · 打开「云谱」小程序提交家庭成员信息',
  };
}

export function sanitizePosterFilename(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[\\/:*?"<>|\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return `${cleaned || '云谱采丁海报'}.png`;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of Array.from(text)) {
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current) {
      lines.push(current);
      current = ch;
      if (lines.length === maxLines - 1) break;
    } else {
      current = next;
    }
  }
  if (current) {
    lines.push(current);
  }
  if (lines.length === maxLines && lines.join('').length < text.length) {
    const last = lines[maxLines - 1] ?? '';
    lines[maxLines - 1] = `${last.slice(0, Math.max(0, last.length - 1))}…`;
  }
  return lines;
}

export async function resolveQrDisplayDataUrl(
  qr: CensusTaskQrDto,
): Promise<string> {
  if (qr.qrImageDataUrl) {
    return qr.qrImageDataUrl;
  }
  return QRCode.toDataURL(qr.qrUrl, {
    width: 440,
    margin: 2,
    color: {
      dark: '#221C18',
      light: '#FFFFFF',
    },
  });
}

export async function renderCensusPosterDataUrl(input: {
  familyName: string;
  hallName?: string | null;
  task: CensusTaskDto;
  qr: CensusTaskQrDto;
  passcodePlain?: string | null;
}): Promise<string> {
  const width = 750;
  const height = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('canvas_2d_unavailable');
  }

  const caption = buildCensusPosterCaption({
    familyName: input.familyName,
    hallName: input.hallName,
    task: input.task,
    passcodePlain: input.passcodePlain,
  });

  // 宣纸暖色底
  ctx.fillStyle = '#FAF6EE';
  ctx.fillRect(0, 0, width, height);

  // 朱砂双线古典边框
  ctx.strokeStyle = '#9E2A2B';
  ctx.lineWidth = 3;
  ctx.strokeRect(28, 28, width - 56, height - 56);
  ctx.strokeStyle = 'rgba(158, 42, 43, 0.32)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(40, 40, width - 80, height - 80);

  // 顶部「云谱采丁」印章条
  ctx.fillStyle = '#9E2A2B';
  ctx.beginPath();
  ctx.roundRect(width / 2 - 84, 72, 168, 40, 20);
  ctx.fill();
  ctx.fillStyle = '#FAF6EE';
  ctx.font = '600 20px "Noto Serif SC", "Songti SC", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('云谱 · 家族采丁', width / 2, 93);

  // 家族名 / 堂号
  ctx.fillStyle = '#2B2118';
  ctx.font = '700 38px "Noto Serif SC", "Songti SC", serif';
  const familyLines = wrapCanvasText(ctx, caption.familyHeading, width - 140, 2);
  let y = 162;
  for (const line of familyLines) {
    ctx.fillText(line, width / 2, y);
    y += 48;
  }

  // 任务标题
  ctx.fillStyle = '#6B4E3D';
  ctx.font = '600 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  const titleLines = wrapCanvasText(ctx, caption.taskTitle, width - 140, 2);
  y += 10;
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, y);
    y += 36;
  }

  // 谱系图 & 锚点说明卡片
  const cardY = Math.max(y + 18, 295);
  const cardHeight = caption.anchorHint ? 112 : 76;
  ctx.fillStyle = '#F2EADF';
  ctx.beginPath();
  ctx.roundRect(72, cardY, width - 144, cardHeight, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(138, 107, 79, 0.28)';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#3B2F26';
  ctx.font = '500 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(
    caption.scopeLine,
    width / 2,
    cardY + (caption.anchorHint ? 36 : 38),
  );
  if (caption.anchorHint) {
    ctx.fillStyle = '#9E2A2B';
    ctx.font = '600 21px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.fillText(caption.anchorHint, width / 2, cardY + 78);
  }

  // 二维码白底托盘
  const qrBoxSize = 404;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = cardY + cardHeight + 42;
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.roundRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 20);
  ctx.fill();
  ctx.strokeStyle = 'rgba(43, 33, 24, 0.12)';
  ctx.lineWidth = 2;
  ctx.stroke();

  const qrDataUrl = await resolveQrDisplayDataUrl(input.qr);
  const qrImg = await loadImage(qrDataUrl);
  const qrPadding = 26;
  ctx.drawImage(
    qrImg,
    qrBoxX + qrPadding,
    qrBoxY + qrPadding,
    qrBoxSize - qrPadding * 2,
    qrBoxSize - qrPadding * 2,
  );

  // 口令与截止日期
  const infoY = qrBoxY + qrBoxSize + 44;
  ctx.fillStyle = '#9E2A2B';
  ctx.font = '600 22px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(caption.passcodeLine, width / 2, infoY);

  ctx.fillStyle = '#6E6257';
  ctx.font = '400 20px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(caption.expiryLine, width / 2, infoY + 38);

  // 底部指引与编号
  ctx.fillStyle = '#4A3F35';
  ctx.font = '500 21px "PingFang SC", "Microsoft YaHei", sans-serif';
  ctx.fillText(caption.footerLine, width / 2, height - 102);

  ctx.fillStyle = '#9A8E82';
  ctx.font = '400 17px monospace';
  ctx.fillText(`任务编号：${input.task.code}`, width / 2, height - 66);

  return canvas.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl: string, filename: string): void {
  const link = document.createElement('a');
  link.href = dataUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

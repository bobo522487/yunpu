import {
  PORTRAIT_WHITE_FILL_COLOR,
  type PortraitFillMode,
} from '../utils/portraitCropMath';

const MAX_SOURCE_DIMENSION = 1280;
export const MAX_GALLERY_ITEMS = 8;

export const FILL_MODE_OPTIONS: ReadonlyArray<{
  mode: PortraitFillMode;
  label: string;
}> = [
  { mode: 'auto', label: '自动' },
  { mode: 'white', label: '纯白' },
  { mode: 'paper', label: '宣纸浅灰' },
];

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片加载失败'));
    img.src = src;
  });
}

export function compressSourceImage(img: HTMLImageElement): string {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;
  const scale = Math.min(1, MAX_SOURCE_DIMENSION / Math.max(natW, natH));
  const outW = Math.max(1, Math.round(natW * scale));
  const outH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return img.src;
  ctx.fillStyle = PORTRAIT_WHITE_FILL_COLOR;
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', 0.88);
}

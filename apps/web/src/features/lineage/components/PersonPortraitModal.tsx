import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Maximize2,
  Minimize2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalBody, ModalFooter, ModalShell } from '@/components/ui/modal';
import { errorMessage } from '../../../lib/api';
import { cn } from '../../../lib/utils';
import {
  projectMediaUrl,
  type DerivedPersonAvatarDto,
  type PersonDto,
  type PersonMediaLinkItem,
} from '../api';
import { getGenderAvatarToneClass } from '../utils/lineageTheme';
import { getPersonAvatarUrl, getPersonGender } from '../utils/personDisplay';
import {
  PORTRAIT_CROP_DIAMETER,
  PORTRAIT_DEFAULT_FILL_COLOR,
  PORTRAIT_EXPORT_SIZE,
  PORTRAIT_MAX_ZOOM,
  PORTRAIT_MIN_ZOOM,
  PORTRAIT_STAGE_SIZE,
  PORTRAIT_WHITE_FILL_COLOR,
  clampPortraitOffset,
  clampPortraitZoom,
  computeContainScale,
  computeCoverZoom,
  computeExportDrawRect,
  resolvePortraitFillColor,
  sampleImageEdgeColor,
  type PortraitFillMode,
} from '../utils/portraitCropMath';

interface PersonPortraitModalProps {
  isOpen: boolean;
  projectId?: string;
  person: PersonDto;
  displayName: string;
  mediaItems: PersonMediaLinkItem[];
  actionError?: string | null;
  onClose: () => void;
  onUploadAvatar?: (
    blob: Blob,
    contentType: string,
  ) => Promise<DerivedPersonAvatarDto | null>;
  onRemoveAvatar?: () => Promise<DerivedPersonAvatarDto | null>;
  onDeleteMediaLink?: (
    linkId: string,
  ) => Promise<{ ok: boolean; avatar: DerivedPersonAvatarDto | null }>;
}

const MAX_SOURCE_DIMENSION = 1280;
const MAX_GALLERY_ITEMS = 8;

const FILL_MODE_OPTIONS: ReadonlyArray<{
  mode: PortraitFillMode;
  label: string;
}> = [
  { mode: 'auto', label: '自动' },
  { mode: 'white', label: '纯白' },
  { mode: 'paper', label: '宣纸灰' },
];

function loadImageElement(src: string): Promise<HTMLImageElement> {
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

function compressSourceImage(img: HTMLImageElement): string {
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

export const PersonPortraitModal: React.FC<PersonPortraitModalProps> = ({
  isOpen,
  projectId,
  person,
  displayName,
  mediaItems,
  actionError = null,
  onClose,
  onUploadAvatar,
  onRemoveAvatar,
  onDeleteMediaLink,
}) => {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const loadedImageRef = useRef<HTMLImageElement | null>(null);
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    startOffsetX: number;
    startOffsetY: number;
  } | null>(null);

  const [view, setView] = useState<'overview' | 'crop'>('overview');
  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<{
    width: number;
    height: number;
  } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [fillMode, setFillMode] = useState<PortraitFillMode>('auto');
  const [autoFillColor, setAutoFillColor] = useState<string>(
    PORTRAIT_DEFAULT_FILL_COLOR,
  );
  const [isDragging, setIsDragging] = useState(false);
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [isSavingPortrait, setIsSavingPortrait] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);
  const [overviewImgError, setOverviewImgError] = useState(false);

  const activeAvatarUrl = getPersonAvatarUrl(projectId, person);

  const galleryEntries = useMemo(() => {
    if (!projectId) return [];
    const seenUrls = new Set<string>();
    const list: Array<{ item: PersonMediaLinkItem; url: string }> = [];
    for (const item of mediaItems) {
      const fileName =
        item.asset.objectKey.split('/').pop() ?? item.asset.objectKey;
      const url = projectMediaUrl(projectId, fileName);
      if (seenUrls.has(url)) continue;
      seenUrls.add(url);
      list.push({ item, url });
      if (list.length >= MAX_GALLERY_ITEMS) break;
    }
    return list;
  }, [projectId, mediaItems]);

  useEffect(() => {
    if (!isOpen) return;
    setView('overview');
    setSourceUrl('');
    setNaturalSize(null);
    loadedImageRef.current = null;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setFillMode('auto');
    setAutoFillColor(PORTRAIT_DEFAULT_FILL_COLOR);
    setIsDragging(false);
    setIsLoadingImage(false);
    setCropError(null);
    setOverviewImgError(false);
  }, [isOpen, person.id]);

  useEffect(() => {
    setOverviewImgError(false);
  }, [activeAvatarUrl]);

  // Escape in crop view steps back to overview instead of closing the modal
  useEffect(() => {
    if (!isOpen || view !== 'crop') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented) {
        e.preventDefault();
        setView('overview');
        setCropError(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, view]);

  const clampOffset = useCallback(
    (
      nextX: number,
      nextY: number,
      targetZoom: number,
      size: { width: number; height: number } | null,
    ) =>
      clampPortraitOffset(
        { x: nextX, y: nextY },
        targetZoom,
        size,
        PORTRAIT_CROP_DIAMETER,
      ),
    [],
  );

  const openCropperWithSource = useCallback(async (rawUrl: string) => {
    if (!rawUrl) return;
    setView('crop');
    setIsLoadingImage(true);
    setCropError(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setFillMode('auto');
    setAutoFillColor(PORTRAIT_DEFAULT_FILL_COLOR);

    try {
      const img = await loadImageElement(rawUrl);
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) {
        throw new Error('无法读取图片尺寸');
      }
      loadedImageRef.current = img;
      setAutoFillColor(sampleImageEdgeColor(img));
      setSourceUrl(rawUrl);
      setNaturalSize({ width: natW, height: natH });
    } catch {
      loadedImageRef.current = null;
      setSourceUrl(rawUrl);
      setNaturalSize(null);
      setCropError('图片加载失败，请点击「更换照片」重新选择本地图片。');
    } finally {
      setIsLoadingImage(false);
    }
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== 'string') return;
      setView('crop');
      setIsLoadingImage(true);
      setCropError(null);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setFillMode('auto');
      setAutoFillColor(PORTRAIT_DEFAULT_FILL_COLOR);

      try {
        const rawImg = await loadImageElement(reader.result);
        const compressedUrl = compressSourceImage(rawImg);
        const compressedImg = await loadImageElement(compressedUrl);
        loadedImageRef.current = compressedImg;
        setAutoFillColor(sampleImageEdgeColor(compressedImg));
        setSourceUrl(compressedUrl);
        setNaturalSize({
          width: compressedImg.naturalWidth || compressedImg.width,
          height: compressedImg.naturalHeight || compressedImg.height,
        });
      } catch {
        setCropError('无法读取所选图片文件，请尝试其他 JPG / PNG 图片。');
      } finally {
        setIsLoadingImage(false);
      }
    };
    reader.readAsDataURL(file);
  };

  const coverZoom = useMemo(
    () => computeCoverZoom(naturalSize, PORTRAIT_CROP_DIAMETER),
    [naturalSize],
  );
  const canToggleCover = coverZoom > 1.02;
  const isCoverFitted = canToggleCover && Math.abs(zoom - coverZoom) < 0.03;

  const handleZoomChange = (nextZoomRaw: number) => {
    const nextZoom = clampPortraitZoom(nextZoomRaw);
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom, naturalSize));
  };

  const handleToggleFitMode = () => {
    if (!naturalSize || isLoadingImage) return;
    if (canToggleCover) {
      if (isCoverFitted) {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
      } else {
        setZoom(coverZoom);
        setOffset((prev) =>
          clampOffset(prev.x, prev.y, coverZoom, naturalSize),
        );
      }
      return;
    }
    // Square image: double-click toggles between 1.0x fit and 1.35x close-up
    const nextZoom = Math.abs(zoom - 1) < 0.03 ? 1.35 : 1;
    setZoom(nextZoom);
    setOffset(
      nextZoom === 1
        ? { x: 0, y: 0 }
        : clampOffset(offset.x, offset.y, nextZoom, naturalSize),
    );
  };

  const handleResetCrop = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setFillMode('auto');
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize || isLoadingImage) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startOffsetX: offset.x,
      startOffsetY: offset.y,
    };
    setIsDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragStateRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startClientX;
    const dy = e.clientY - drag.startClientY;
    setOffset(
      clampOffset(
        drag.startOffsetX + dx,
        drag.startOffsetY + dy,
        zoom,
        naturalSize
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current?.pointerId === e.pointerId) {
      dragStateRef.current = null;
      setIsDragging(false);
    }
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!naturalSize || isLoadingImage) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    handleZoomChange(zoom + delta);
  };

  const handleSaveCroppedPortrait = async () => {
    const imgEl = loadedImageRef.current;
    if (!imgEl || !naturalSize) {
      setCropError('请先选择有效的肖像照片。');
      return;
    }

    setIsSavingPortrait(true);
    setCropError(null);
    try {
      const fillColor = resolvePortraitFillColor(fillMode, autoFillColor);
      const { dx, dy, dw, dh } = computeExportDrawRect(
        naturalSize,
        zoom,
        offset,
        PORTRAIT_CROP_DIAMETER,
        PORTRAIT_EXPORT_SIZE,
      );

      const canvas = document.createElement('canvas');
      canvas.width = PORTRAIT_EXPORT_SIZE;
      canvas.height = PORTRAIT_EXPORT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('浏览器画布不可用');
      }

      ctx.fillStyle = fillColor;
      ctx.fillRect(0, 0, PORTRAIT_EXPORT_SIZE, PORTRAIT_EXPORT_SIZE);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(imgEl, dx, dy, dw, dh);

      if (!onUploadAvatar) {
        throw new Error('当前环境未配置肖像上传服务');
      }
      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error('图片编码失败'))),
          'image/jpeg',
          0.9,
        );
      });
      const avatar = await onUploadAvatar(blob, 'image/jpeg');
      if (!avatar) {
        return;
      }
      setView('overview');
      setCropError(null);
    } catch (err) {
      setCropError(
        err instanceof Error && !/tainted|cross-origin/i.test(err.message)
          ? errorMessage(err)
          : '该外部链接图片受浏览器跨域限制无法裁剪，请点击「更换照片」上传本地图片。',
      );
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const handleRemoveActiveAvatar = async () => {
    if (!onRemoveAvatar) return;
    setIsSavingPortrait(true);
    setCropError(null);
    try {
      await onRemoveAvatar();
    } catch (err) {
      setCropError(errorMessage(err));
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const handleDeleteGalleryPhoto = async (linkId: string) => {
    if (!onDeleteMediaLink) return;
    setCropError(null);
    try {
      await onDeleteMediaLink(linkId);
    } catch (err) {
      setCropError(errorMessage(err));
    }
  };

  const avatarToneClass = getGenderAvatarToneClass(getPersonGender(person));

  const effectiveScale =
    computeContainScale(naturalSize, PORTRAIT_CROP_DIAMETER) * zoom;
  const dispW = naturalSize ? naturalSize.width * effectiveScale : 0;
  const dispH = naturalSize ? naturalSize.height * effectiveScale : 0;
  const clampedOffset = clampOffset(offset.x, offset.y, zoom, naturalSize);
  const effectiveFillColor = resolvePortraitFillColor(fillMode, autoFillColor);
  const hasActiveAvatar = Boolean(activeAvatarUrl && !overviewImgError);

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      size="xl"
      zIndexClass="z-[97]"
      closeOnEsc={view !== 'crop'}
      ariaLabelledBy={titleId}
      className="max-w-[640px]"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Tokenized Header with optional crop back-navigation */}
      <div className="shrink-0 bg-card border-b border-border px-6 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          {view === 'crop' && (
            <button
              type="button"
              aria-label="返回肖像概览"
              onClick={() => {
                setView('overview');
                setCropError(null);
              }}
              className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft size={16} aria-hidden="true" />
            </button>
          )}
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[18px] leading-6 font-semibold tracking-[-0.01em] text-foreground truncate"
            >
              {displayName}的肖像
            </h2>
            <nav
              aria-label="肖像操作路径"
              className="text-[12px] leading-4 text-muted-foreground mt-0.5 flex items-center gap-1.5"
            >
              {view === 'crop' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setView('overview');
                      setCropError(null);
                    }}
                    className="hover:text-primary hover:underline cursor-pointer"
                  >
                    变更肖像
                  </button>
                  <span aria-hidden="true">/</span>
                  <span aria-current="page">裁剪与缩放</span>
                </>
              ) : (
                <span aria-current="page">变更肖像</span>
              )}
            </nav>
          </div>
        </div>

        <button
          type="button"
          aria-label="关闭"
          onClick={onClose}
          className="w-8 h-8 -mr-1.5 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-foreground transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <X size={16} aria-hidden="true" />
        </button>
      </div>

      {view === 'overview' ? (
        <ModalBody className="space-y-6">
          {/* Centered 168px Portrait + Action Buttons */}
          <div className="flex flex-col items-center">
            <div
              className={cn(
                'w-[168px] h-[168px] rounded-full overflow-hidden border-2 flex items-center justify-center shrink-0 text-5xl font-semibold select-none shadow-[var(--shadow-card)]',
                avatarToneClass
              )}
            >
              {hasActiveAvatar ? (
                <img
                  src={activeAvatarUrl}
                  alt={`${displayName}当前肖像`}
                  referrerPolicy="no-referrer"
                  onError={() => setOverviewImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : displayName ? (
                <span>{displayName.slice(0, 1)}</span>
              ) : (
                <User size={48} aria-hidden="true" />
              )}
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {activeAvatarUrl ? (
                <>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="portrait-remove-button"
                    disabled={isSavingPortrait}
                    onClick={() => void handleRemoveActiveAvatar()}
                    className="gap-1.5 text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>移除</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="portrait-edit-button"
                    onClick={() => openCropperWithSource(activeAvatarUrl)}
                    className="gap-1.5 text-primary hover:text-primary hover:bg-[var(--surface-active)]"
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>编辑</span>
                  </Button>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    data-testid="portrait-replace-button"
                    onClick={() => fileInputRef.current?.click()}
                    className="gap-1.5 text-primary hover:text-primary hover:bg-[var(--surface-active)]"
                  >
                    <Upload size={14} aria-hidden="true" />
                    <span>更换相片</span>
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  data-testid="portrait-add-button"
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1.5"
                >
                  <Camera size={15} aria-hidden="true" />
                  <span>加入相片</span>
                </Button>
              )}
            </div>
          </div>

          {/* Gallery Section */}
          <div className="pt-4 border-t border-border space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="yp-h3 text-foreground">{displayName}的肖像相片</h3>
              <span className="text-[12px] text-muted-foreground">
                点击相片可重新拖动与缩放裁剪
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {/* Add Photo Card */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="加入相片"
                className="group min-h-[124px] rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--surface-subtle)] hover:border-primary hover:bg-[var(--surface-active)] flex flex-col items-center justify-center gap-1.5 text-primary transition-colors cursor-pointer"
              >
                <Plus size={26} strokeWidth={2} aria-hidden="true" />
                <span className="text-[13px] font-medium">加入相片</span>
              </button>

              {/* Existing Uploaded / Associated Photos */}
              {galleryEntries.map(({ item, url }, idx) => {
                const isCurrent =
                  item.link.role === 'avatar' ||
                  (Boolean(person.avatarAssetId) &&
                    item.asset.id === person.avatarAssetId);
                return (
                  <div
                    key={item.link.id}
                    className={cn(
                      'group relative min-h-[124px] rounded-lg overflow-hidden border bg-[var(--surface-subtle)]',
                      isCurrent
                        ? 'border-primary ring-2 ring-primary/30'
                        : 'border-border hover:border-primary/60'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => openCropperWithSource(url)}
                      aria-label={`选择并裁剪第 ${idx + 1} 张相片`}
                      className="w-full h-[124px] block cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    >
                      <img
                        src={url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-150"
                      />
                    </button>

                    <button
                      type="button"
                      aria-label={`从相片库移除第 ${idx + 1} 张相片`}
                      title="从相片库移除"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteGalleryPhoto(item.link.id);
                      }}
                      className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-destructive flex items-center justify-center transition-opacity cursor-pointer"
                    >
                      <X size={13} aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>

            {(actionError || cropError) && (
              <div
                role="alert"
                className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
              >
                {actionError || cropError}
              </div>
            )}
          </div>
        </ModalBody>
      ) : (
        <>
          <ModalBody className="flex flex-col items-center gap-4">
            {/* Interactive Square Crop Stage */}
            <div
              data-testid="portrait-crop-stage"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheelZoom}
              onDoubleClick={handleToggleFitMode}
              style={{
                width: PORTRAIT_STAGE_SIZE,
                height: PORTRAIT_STAGE_SIZE,
                backgroundColor: effectiveFillColor,
              }}
              className={cn(
                'relative rounded-lg overflow-hidden border border-border select-none touch-none shrink-0',
                naturalSize && !isLoadingImage
                  ? isDragging
                    ? 'cursor-grabbing'
                    : 'cursor-grab'
                  : 'cursor-default'
              )}
            >
              {naturalSize && sourceUrl && (
                <img
                  src={sourceUrl}
                  alt="待裁剪肖像"
                  draggable={false}
                  referrerPolicy="no-referrer"
                  style={{
                    width: `${dispW}px`,
                    height: `${dispH}px`,
                    left: '50%',
                    top: '50%',
                    transform: `translate(calc(-50% + ${clampedOffset.x}px), calc(-50% + ${clampedOffset.y}px))`,
                  }}
                  className="absolute max-w-none max-h-none pointer-events-none select-none"
                />
              )}

              {/* Circular Crop Cutout Mask */}
              <div
                aria-hidden="true"
                style={{
                  width: PORTRAIT_CROP_DIAMETER,
                  height: PORTRAIT_CROP_DIAMETER,
                }}
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/90 ring-1 ring-black/15 shadow-[0_0_0_9999px_rgba(0,0,0,0.6)] pointer-events-none"
              >
                {isDragging && (
                  <>
                    <div className="absolute inset-x-0 top-1/2 h-px bg-black/25 shadow-[0_0_0_1px_rgba(255,255,255,0.4)]" />
                    <div className="absolute inset-y-0 left-1/2 w-px bg-black/25 shadow-[0_0_0_1px_rgba(255,255,255,0.4)]" />
                  </>
                )}
              </div>

              {isLoadingImage && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-[13px] font-medium">
                  正在载入图片...
                </div>
              )}
            </div>

            {/* Drag / Zoom Guidance + Slider & Fill Controls */}
            <div className="w-full max-w-[380px] space-y-3">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="缩小"
                  title="缩小"
                  disabled={!naturalSize || zoom <= PORTRAIT_MIN_ZOOM}
                  onClick={() => handleZoomChange(zoom - 0.15)}
                  className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                >
                  <ZoomOut size={16} aria-hidden="true" />
                </button>

                <input
                  type="range"
                  aria-label="肖像缩放比例"
                  min={PORTRAIT_MIN_ZOOM}
                  max={PORTRAIT_MAX_ZOOM}
                  step={0.02}
                  value={zoom}
                  disabled={!naturalSize}
                  onChange={(e) =>
                    handleZoomChange(parseFloat(e.target.value))
                  }
                  className="flex-1 h-1.5 accent-primary cursor-pointer"
                />

                <button
                  type="button"
                  aria-label="放大"
                  title="放大"
                  disabled={!naturalSize || zoom >= PORTRAIT_MAX_ZOOM}
                  onClick={() => handleZoomChange(zoom + 0.15)}
                  className="w-8 h-8 rounded-md flex items-center justify-center text-muted-foreground hover:bg-[var(--surface-hover)] hover:text-primary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer shrink-0"
                >
                  <ZoomIn size={16} aria-hidden="true" />
                </button>

                <span className="w-12 text-right text-[12px] font-medium text-muted-foreground font-mono tabular-nums shrink-0">
                  {Math.round(zoom * 100)}%
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
                <div
                  role="group"
                  aria-label="缩小补边底色"
                  className="inline-flex items-center gap-1"
                >
                  <span className="text-muted-foreground mr-0.5">补边</span>
                  {FILL_MODE_OPTIONS.map((opt) => {
                    const active = fillMode === opt.mode;
                    const swatchColor = resolvePortraitFillColor(
                      opt.mode,
                      autoFillColor,
                    );
                    return (
                      <button
                        key={opt.mode}
                        type="button"
                        aria-pressed={active}
                        disabled={!naturalSize}
                        onClick={() => setFillMode(opt.mode)}
                        className={cn(
                          'inline-flex items-center gap-1 px-2 py-0.5 rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                          active
                            ? 'border-primary bg-[var(--surface-active)] text-primary font-medium'
                            : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)]',
                        )}
                      >
                        <span
                          aria-hidden="true"
                          style={{ backgroundColor: swatchColor }}
                          className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                        />
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="inline-flex items-center gap-3">
                  {canToggleCover && (
                    <button
                      type="button"
                      disabled={!naturalSize}
                      onClick={handleToggleFitMode}
                      className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
                    >
                      {isCoverFitted ? (
                        <>
                          <Minimize2 size={12} aria-hidden="true" />
                          <span>适应全图</span>
                        </>
                      ) : (
                        <>
                          <Maximize2 size={12} aria-hidden="true" />
                          <span>铺满圆框</span>
                        </>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={!naturalSize}
                    onClick={handleResetCrop}
                    className="inline-flex items-center gap-1 text-primary hover:underline disabled:opacity-40 cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <RotateCcw size={12} aria-hidden="true" />
                    <span>重置</span>
                  </button>
                </div>
              </div>

              <p className="text-[12px] text-muted-foreground text-center">
                拖动照片自由调整位置，滚轮或滑块缩放（50%–300%），双击切换适应/铺满
              </p>

              {(actionError || cropError) && (
                <div
                  role="alert"
                  className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
                >
                  {actionError || cropError}
                </div>
              )}
            </div>
          </ModalBody>

          <ModalFooter className="justify-between">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              className="gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <Upload size={14} aria-hidden="true" />
              <span>更换照片</span>
            </Button>

            <div className="flex items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={isSavingPortrait}
                onClick={() => {
                  setView('overview');
                  setCropError(null);
                }}
              >
                取消
              </Button>
              <Button
                type="button"
                disabled={!naturalSize || isLoadingImage || isSavingPortrait}
                onClick={() => void handleSaveCroppedPortrait()}
              >
                {isSavingPortrait ? '保存中...' : '保存肖像'}
              </Button>
            </div>
          </ModalFooter>
        </>
      )}
    </ModalShell>
  );
};

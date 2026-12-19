import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { ModalShell } from '@/components/ui/modal';
import { errorMessage } from '../../../lib/api';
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
  clampPortraitOffset,
  clampPortraitZoom,
  computeContainScale,
  computeCoverZoom,
  computeExportDrawRect,
  resolvePortraitFillColor,
  sampleImageEdgeColor,
  type PortraitFillMode,
} from '../utils/portraitCropMath';
import { PersonPortraitCropView } from './PersonPortraitCropView';
import { PersonPortraitOverview } from './PersonPortraitOverview';
import {
  MAX_GALLERY_ITEMS,
  compressSourceImage,
  loadImageElement,
} from './portraitImageUtils';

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

  const resetCropState = useCallback((resetAutoColor: boolean) => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setFillMode('auto');
    if (resetAutoColor) {
      setAutoFillColor(PORTRAIT_DEFAULT_FILL_COLOR);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setView('overview');
    setSourceUrl('');
    setNaturalSize(null);
    loadedImageRef.current = null;
    resetCropState(true);
    setIsDragging(false);
    setIsLoadingImage(false);
    setCropError(null);
    setOverviewImgError(false);
  }, [isOpen, person.id, resetCropState]);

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

  const openCropperWithSource = useCallback(async (rawUrl: string) => {
    if (!rawUrl) return;
    setView('crop');
    setIsLoadingImage(true);
    setCropError(null);
    resetCropState(true);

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
  }, [resetCropState]);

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
      resetCropState(true);

      try {
        const rawImg = await loadImageElement(reader.result);
        const sampledFillColor = sampleImageEdgeColor(rawImg);
        const compressedUrl = compressSourceImage(rawImg);
        const compressedImg = await loadImageElement(compressedUrl);
        loadedImageRef.current = compressedImg;
        setAutoFillColor(sampledFillColor);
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
    setOffset((prev) => clampPortraitOffset(prev, nextZoom, naturalSize));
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
          clampPortraitOffset(prev, coverZoom, naturalSize),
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
        : clampPortraitOffset(offset, nextZoom, naturalSize),
    );
  };

  const handleResetCrop = () => {
    resetCropState(false);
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
      clampPortraitOffset(
        { x: drag.startOffsetX + dx, y: drag.startOffsetY + dy },
        zoom,
        naturalSize,
      ),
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
  const clampedOffset = clampPortraitOffset(offset, zoom, naturalSize);
  const effectiveFillColor = resolvePortraitFillColor(fillMode, autoFillColor);
  const hasActiveAvatar = Boolean(activeAvatarUrl && !overviewImgError);
  const errorText = actionError || cropError;

  const backToOverview = () => {
    setView('overview');
    setCropError(null);
  };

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
              onClick={backToOverview}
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
                    onClick={backToOverview}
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
        <PersonPortraitOverview
          displayName={displayName}
          avatarToneClass={avatarToneClass}
          activeAvatarUrl={activeAvatarUrl}
          hasActiveAvatar={hasActiveAvatar}
          isSavingPortrait={isSavingPortrait}
          personAvatarAssetId={person.avatarAssetId}
          galleryEntries={galleryEntries}
          errorText={errorText}
          onImageError={() => setOverviewImgError(true)}
          onRemoveAvatar={() => void handleRemoveActiveAvatar()}
          onEditAvatar={openCropperWithSource}
          onPickFile={() => fileInputRef.current?.click()}
          onDeleteGalleryPhoto={(linkId) => void handleDeleteGalleryPhoto(linkId)}
        />
      ) : (
        <PersonPortraitCropView
          sourceUrl={sourceUrl}
          naturalSize={naturalSize}
          zoom={zoom}
          dispW={dispW}
          dispH={dispH}
          clampedOffset={clampedOffset}
          fillMode={fillMode}
          autoFillColor={autoFillColor}
          effectiveFillColor={effectiveFillColor}
          isDragging={isDragging}
          isLoadingImage={isLoadingImage}
          isSavingPortrait={isSavingPortrait}
          canToggleCover={canToggleCover}
          isCoverFitted={isCoverFitted}
          errorText={errorText}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onWheelZoom={handleWheelZoom}
          onToggleFitMode={handleToggleFitMode}
          onZoomChange={handleZoomChange}
          onFillModeChange={setFillMode}
          onResetCrop={handleResetCrop}
          onPickFile={() => fileInputRef.current?.click()}
          onCancel={backToOverview}
          onSave={() => void handleSaveCroppedPortrait()}
        />
      )}
    </ModalShell>
  );
};

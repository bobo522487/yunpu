import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { errorMessage } from '../../../lib/api';
import type { DerivedPersonAvatarDto, PersonDto } from '../api';
import { getPersonAvatarUrl } from '../utils/personDisplay';
import {
  PORTRAIT_EXPORT_HEIGHT,
  PORTRAIT_EXPORT_WIDTH,
  PORTRAIT_STAGE_MAX_HEIGHT,
  PORTRAIT_STAGE_MAX_WIDTH,
  PORTRAIT_WHITE_FILL_COLOR,
  clampCropRect,
  computeExportSourceRect,
  computeInitialCropRect,
  computeStageImageSize,
  moveCropRect,
  resizeCropRect,
  scaleCropRectCentered,
  type PortraitCropHandle,
  type PortraitRect,
  type PortraitSize,
} from '../utils/portraitCropMath';
import { PersonPortraitCropView } from './PersonPortraitCropView';
import { compressSourceImage, loadImageElement } from './portraitImageUtils';

interface PersonPortraitModalProps {
  isOpen: boolean;
  projectId?: string;
  person: PersonDto;
  displayName: string;
  actionError?: string | null;
  onClose: () => void;
  onUploadAvatar?: (
    blob: Blob,
    contentType: string,
  ) => Promise<DerivedPersonAvatarDto | null>;
  onRemoveAvatar?: () => Promise<DerivedPersonAvatarDto | null>;
}

type DragInteraction =
  | {
      kind: 'move';
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startRect: PortraitRect;
    }
  | {
      kind: 'resize';
      handle: PortraitCropHandle;
      pointerId: number;
      startClientX: number;
      startClientY: number;
      startRect: PortraitRect;
    };

export const PersonPortraitModal: React.FC<PersonPortraitModalProps> = ({
  isOpen,
  projectId,
  person,
  displayName,
  actionError = null,
  onClose,
  onUploadAvatar,
  onRemoveAvatar,
}) => {
  const titleId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<DragInteraction | null>(null);
  const loadSeqRef = useRef(0);

  const [sourceUrl, setSourceUrl] = useState<string>('');
  const [naturalSize, setNaturalSize] = useState<PortraitSize | null>(null);
  const [stageMaxWidth, setStageMaxWidth] = useState<number>(
    PORTRAIT_STAGE_MAX_WIDTH,
  );
  const [cropRect, setCropRect] = useState<PortraitRect>({
    x: 0,
    y: 0,
    width: 0,
    height: 0,
  });
  const [isLoadingImage, setIsLoadingImage] = useState(false);
  const [isSavingPortrait, setIsSavingPortrait] = useState(false);
  const [isDragOverFile, setIsDragOverFile] = useState(false);
  const [cropError, setCropError] = useState<string | null>(null);

  const activeAvatarUrl = getPersonAvatarUrl(projectId, person);

  const displaySize = computeStageImageSize(
    naturalSize,
    Math.min(PORTRAIT_STAGE_MAX_WIDTH, stageMaxWidth),
    PORTRAIT_STAGE_MAX_HEIGHT,
  );
  const prevDisplaySizeRef = useRef<PortraitSize>(displaySize);

  // Measure available stage width for responsive mobile/desktop fitting.
  useEffect(() => {
    if (!isOpen) return;
    const node = stageContainerRef.current;
    if (!node) return;

    const updateWidth = () => {
      const measured = Math.floor(node.clientWidth);
      if (measured > 120) {
        setStageMaxWidth(Math.min(PORTRAIT_STAGE_MAX_WIDTH, measured));
      }
    };
    updateWidth();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [isOpen]);

  // Proportionally remap cropRect if displaySize changes (e.g. window resize).
  useEffect(() => {
    const prev = prevDisplaySizeRef.current;
    prevDisplaySizeRef.current = displaySize;
    if (
      displaySize.width <= 0 ||
      displaySize.height <= 0 ||
      prev.width <= 0 ||
      prev.height <= 0
    ) {
      return;
    }
    if (prev.width === displaySize.width && prev.height === displaySize.height) {
      return;
    }
    const ratioX = displaySize.width / prev.width;
    const ratioY = displaySize.height / prev.height;
    setCropRect((current) =>
      clampCropRect(
        {
          x: current.x * ratioX,
          y: current.y * ratioY,
          width: current.width * ratioX,
          height: current.height * ratioY,
        },
        displaySize,
      ),
    );
  }, [displaySize.width, displaySize.height]);

  const loadRemoteSource = useCallback(
    async (url: string) => {
      const seq = ++loadSeqRef.current;
      setIsLoadingImage(true);
      setCropError(null);
      try {
        const img = await loadImageElement(url);
        if (loadSeqRef.current !== seq) return;
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) throw new Error('无法读取图片尺寸');
        const nextNatural = { width: natW, height: natH };
        const nextDisplay = computeStageImageSize(
          nextNatural,
          Math.min(PORTRAIT_STAGE_MAX_WIDTH, stageMaxWidth),
          PORTRAIT_STAGE_MAX_HEIGHT,
        );
        imageRef.current = img;
        prevDisplaySizeRef.current = nextDisplay;
        setSourceUrl(url);
        setNaturalSize(nextNatural);
        setCropRect(computeInitialCropRect(nextDisplay));
      } catch {
        if (loadSeqRef.current !== seq) return;
        imageRef.current = null;
        setSourceUrl('');
        setNaturalSize(null);
        setCropError('现有头像加载失败，请点击「选择相片」重新上传。');
      } finally {
        if (loadSeqRef.current === seq) {
          setIsLoadingImage(false);
        }
      }
    },
    [stageMaxWidth],
  );

  // Initialize modal state on open: load existing avatar directly into cropper, or show dropzone.
  useEffect(() => {
    if (!isOpen) return;
    dragRef.current = null;
    setIsDragOverFile(false);
    setCropError(null);

    if (activeAvatarUrl) {
      void loadRemoteSource(activeAvatarUrl);
    } else {
      loadSeqRef.current += 1;
      imageRef.current = null;
      setSourceUrl('');
      setNaturalSize(null);
      setCropRect({ x: 0, y: 0, width: 0, height: 0 });
      setIsLoadingImage(false);
    }
  }, [isOpen, person.id, activeAvatarUrl, loadRemoteSource]);

  const loadLocalFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith('image/')) {
        setCropError('请选择 JPG、PNG 或 WebP 格式的图片文件。');
        return;
      }
      const seq = ++loadSeqRef.current;
      setIsLoadingImage(true);
      setCropError(null);

      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result !== 'string') return;
        try {
          const rawImg = await loadImageElement(reader.result);
          const compressedUrl = compressSourceImage(rawImg);
          const loadedImg = await loadImageElement(compressedUrl);
          if (loadSeqRef.current !== seq) return;
          const natW = loadedImg.naturalWidth || loadedImg.width;
          const natH = loadedImg.naturalHeight || loadedImg.height;
          if (!natW || !natH) throw new Error('无法读取图片尺寸');
          const nextNatural = { width: natW, height: natH };
          const nextDisplay = computeStageImageSize(
            nextNatural,
            Math.min(PORTRAIT_STAGE_MAX_WIDTH, stageMaxWidth),
            PORTRAIT_STAGE_MAX_HEIGHT,
          );
          imageRef.current = loadedImg;
          prevDisplaySizeRef.current = nextDisplay;
          setSourceUrl(compressedUrl);
          setNaturalSize(nextNatural);
          setCropRect(computeInitialCropRect(nextDisplay));
        } catch {
          if (loadSeqRef.current !== seq) return;
          setCropError('无法读取所选图片文件，请尝试其他 JPG / PNG 图片。');
        } finally {
          if (loadSeqRef.current === seq) {
            setIsLoadingImage(false);
          }
        }
      };
      reader.onerror = () => {
        if (loadSeqRef.current !== seq) return;
        setCropError('读取本地图片失败，请重试。');
        setIsLoadingImage(false);
      };
      reader.readAsDataURL(file);
    },
    [stageMaxWidth],
  );

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) {
      loadLocalFile(file);
    }
  };

  const handleDragOverFile = (event: React.DragEvent<HTMLDivElement>) => {
    if (!event.dataTransfer.types.includes('Files')) return;
    event.preventDefault();
    event.stopPropagation();
    if (!isDragOverFile) setIsDragOverFile(true);
  };

  const handleDragLeaveFile = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOverFile(false);
  };

  const handleDropFile = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragOverFile(false);
    const file = event.dataTransfer.files?.[0];
    if (file) {
      loadLocalFile(file);
    }
  };

  const handleStartMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!naturalSize || isLoadingImage || isSavingPortrait) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      kind: 'move',
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: cropRect,
    };
  };

  const handleStartResize = (
    handle: PortraitCropHandle,
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    if (!naturalSize || isLoadingImage || isSavingPortrait) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragRef.current = {
      kind: 'resize',
      handle,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startRect: cropRect,
    };
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (drag.kind === 'move') {
      setCropRect(moveCropRect(drag.startRect, dx, dy, displaySize));
    } else {
      setCropRect(
        resizeCropRect(drag.startRect, drag.handle, dx, dy, displaySize),
      );
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === event.pointerId) {
      dragRef.current = null;
    }
  };

  const handleKeyDownCropBox = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (!naturalSize || isLoadingImage || isSavingPortrait) return;
    const step = event.shiftKey ? 16 : 4;
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        setCropRect((r) => moveCropRect(r, -step, 0, displaySize));
        break;
      case 'ArrowRight':
        event.preventDefault();
        setCropRect((r) => moveCropRect(r, step, 0, displaySize));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setCropRect((r) => moveCropRect(r, 0, -step, displaySize));
        break;
      case 'ArrowDown':
        event.preventDefault();
        setCropRect((r) => moveCropRect(r, 0, step, displaySize));
        break;
      case '+':
      case '=':
        event.preventDefault();
        setCropRect((r) => scaleCropRectCentered(r, 1.06, displaySize));
        break;
      case '-':
      case '_':
        event.preventDefault();
        setCropRect((r) => scaleCropRectCentered(r, 0.94, displaySize));
        break;
    }
  };

  const handleResetCrop = () => {
    if (displaySize.width > 0 && displaySize.height > 0) {
      setCropRect(computeInitialCropRect(displaySize));
    }
  };

  const handleSaveCroppedPortrait = async () => {
    const img = imageRef.current;
    if (!img || !naturalSize || displaySize.width <= 0 || displaySize.height <= 0) {
      setCropError('请先选择有效的头像照片。');
      return;
    }
    setIsSavingPortrait(true);
    setCropError(null);
    try {
      const { sx, sy, sw, sh } = computeExportSourceRect(
        cropRect,
        displaySize,
        naturalSize,
      );
      const canvas = document.createElement('canvas');
      canvas.width = PORTRAIT_EXPORT_WIDTH;
      canvas.height = PORTRAIT_EXPORT_HEIGHT;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('浏览器画布不可用');

      ctx.fillStyle = PORTRAIT_WHITE_FILL_COLOR;
      ctx.fillRect(0, 0, PORTRAIT_EXPORT_WIDTH, PORTRAIT_EXPORT_HEIGHT);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(
        img,
        sx,
        sy,
        sw,
        sh,
        0,
        0,
        PORTRAIT_EXPORT_WIDTH,
        PORTRAIT_EXPORT_HEIGHT,
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (result) resolve(result);
            else reject(new Error('图片编码失败'));
          },
          'image/jpeg',
          0.92,
        );
      });

      if (!onUploadAvatar) {
        throw new Error('当前环境未配置头像上传服务');
      }
      const ok = await onUploadAvatar(blob, 'image/jpeg');
      if (!ok) return;
      onClose();
    } catch (err) {
      if (err instanceof Error && /tainted|cross-origin/i.test(err.message)) {
        setCropError(
          '该外部链接图片受浏览器跨域限制无法裁剪，请点击「更换相片」上传本地图片。',
        );
      } else {
        setCropError(errorMessage(err));
      }
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const handleRemoveActiveAvatar = async () => {
    if (!onRemoveAvatar) return;
    setIsSavingPortrait(true);
    setCropError(null);
    try {
      const ok = await onRemoveAvatar();
      if (ok) {
        onClose();
      }
    } catch (err) {
      setCropError(errorMessage(err));
    } finally {
      setIsSavingPortrait(false);
    }
  };

  const errorText = actionError || cropError;

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[97]"
      ariaLabelledBy={titleId}
      className="max-w-[580px]"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        data-testid="portrait-file-input"
        onChange={handleFileChange}
        className="hidden"
      />

      <ModalHeader
        titleId={titleId}
        title="上传头像"
        subtitle={displayName ? `${displayName} · 一寸标准（25×35mm）` : undefined}
        onClose={onClose}
      />

      <PersonPortraitCropView
        sourceUrl={sourceUrl}
        displaySize={displaySize}
        cropRect={cropRect}
        hasActiveAvatar={Boolean(activeAvatarUrl)}
        isLoadingImage={isLoadingImage}
        isSavingPortrait={isSavingPortrait}
        isDragOverFile={isDragOverFile}
        errorText={errorText}
        stageContainerRef={stageContainerRef}
        onStartMove={handleStartMove}
        onStartResize={handleStartResize}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onKeyDownCropBox={handleKeyDownCropBox}
        onDropFile={handleDropFile}
        onDragOverFile={handleDragOverFile}
        onDragLeaveFile={handleDragLeaveFile}
        onResetCrop={handleResetCrop}
        onPickFile={() => fileInputRef.current?.click()}
        onRemoveAvatar={() => void handleRemoveActiveAvatar()}
        onCancel={onClose}
        onSave={() => void handleSaveCroppedPortrait()}
      />
    </ModalShell>
  );
};

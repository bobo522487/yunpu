import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';
import type { DerivedPersonAvatarDto } from '../api';

export interface PersonPortraitLightboxProps {
  open: boolean;
  avatarUrl?: string;
  displayName: string;
  lifespanText?: string;
  readOnly?: boolean;
  onClose: () => void;
  onEdit?: () => void;
  onRemoveAvatar?: () => Promise<DerivedPersonAvatarDto | null>;
}

export const PersonPortraitLightbox: React.FC<PersonPortraitLightboxProps> = ({
  open,
  avatarUrl,
  displayName,
  lifespanText,
  readOnly = false,
  onClose,
  onEdit,
  onRemoveAvatar,
}) => {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const prevFocused = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const raf = requestAnimationFrame(() => {
      dialogRef.current?.focus();
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented && !isRemoving) {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = prevOverflow;
      prevFocused?.focus?.();
    };
  }, [open, isRemoving, onClose]);

  if (!open || !avatarUrl) return null;

  const handleRemove = async () => {
    if (!onRemoveAvatar || isRemoving) return;
    setIsRemoving(true);
    setRemoveError(null);
    try {
      const result = await onRemoveAvatar();
      if (result) {
        onClose();
      }
    } catch (err) {
      setRemoveError(errorMessage(err));
    } finally {
      setIsRemoving(false);
    }
  };

  return createPortal(
    <div
      data-testid="portrait-lightbox-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isRemoving) {
          onClose();
        }
      }}
      className="fixed inset-0 z-[97] flex flex-col items-center justify-center p-6 bg-black/78 backdrop-blur-xs motion-safe:animate-in motion-safe:fade-in motion-safe:duration-150"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        data-testid="portrait-lightbox-dialog"
        className="relative flex flex-col items-center max-w-full max-h-full focus:outline-none"
      >
        <button
          type="button"
          aria-label="关闭头像预览"
          data-testid="portrait-lightbox-close"
          disabled={isRemoving}
          onClick={onClose}
          className="fixed top-5 right-5 w-10 h-10 rounded-full bg-white/12 hover:bg-white/22 text-white border border-white/15 flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80 disabled:opacity-50"
        >
          <X size={18} aria-hidden="true" />
        </button>

        <div className="relative rounded-xl overflow-hidden border border-white/15 bg-neutral-950/85 shadow-2xl">
          <img
            src={avatarUrl}
            alt={`${displayName}高清肖像`}
            referrerPolicy="no-referrer"
            data-testid="portrait-lightbox-image"
            className="block max-h-[68vh] max-w-[min(86vw,420px)] w-auto h-auto object-contain select-none"
          />
        </div>

        <div className="mt-4 flex flex-col items-center gap-1 text-center">
          <h2
            id={titleId}
            className="text-[16px] leading-6 font-semibold text-white tracking-tight"
          >
            {displayName}
          </h2>
          {lifespanText && (
            <p className="text-[13px] leading-4 text-white/70 tabular-nums">
              {lifespanText}
            </p>
          )}
        </div>

        {removeError && (
          <div
            role="alert"
            className="mt-3 max-w-[360px] rounded-md bg-destructive/20 border border-destructive/40 px-3 py-1.5 text-[12px] text-red-200 text-center"
          >
            {removeError}
          </div>
        )}

        {!readOnly && (onEdit || onRemoveAvatar) && (
          <div className="mt-4 flex items-center gap-2">
            {onEdit && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-testid="portrait-lightbox-edit-button"
                disabled={isRemoving}
                onClick={() => {
                  onClose();
                  onEdit();
                }}
                className="gap-1.5 rounded-full px-4 bg-white/14 text-white border border-white/15 hover:bg-white/24 hover:text-white"
              >
                <Camera size={14} aria-hidden="true" />
                <span>更换 / 裁剪</span>
              </Button>
            )}
            {onRemoveAvatar && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                data-testid="portrait-lightbox-remove-button"
                disabled={isRemoving}
                onClick={() => void handleRemove()}
                className="gap-1.5 rounded-full px-4 bg-white/10 text-white/85 border border-white/15 hover:bg-destructive/85 hover:text-white hover:border-destructive/60"
              >
                <Trash2 size={14} aria-hidden="true" />
                <span>{isRemoving ? '移除中…' : '移除头像'}</span>
              </Button>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
};

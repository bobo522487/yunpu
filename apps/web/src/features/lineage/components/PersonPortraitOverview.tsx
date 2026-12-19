import React from 'react';
import { Camera, Pencil, Plus, Trash2, Upload, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalBody } from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import type { PersonMediaLinkItem } from '../api';

export interface PersonPortraitOverviewProps {
  displayName: string;
  avatarToneClass: string;
  activeAvatarUrl: string | null | undefined;
  hasActiveAvatar: boolean;
  isSavingPortrait: boolean;
  personAvatarAssetId: string | null | undefined;
  galleryEntries: Array<{ item: PersonMediaLinkItem; url: string }>;
  errorText: string | null;
  onImageError: () => void;
  onRemoveAvatar: () => void;
  onEditAvatar: (url: string) => void;
  onPickFile: () => void;
  onDeleteGalleryPhoto: (linkId: string) => void;
}

export const PersonPortraitOverview: React.FC<PersonPortraitOverviewProps> = ({
  displayName,
  avatarToneClass,
  activeAvatarUrl,
  hasActiveAvatar,
  isSavingPortrait,
  personAvatarAssetId,
  galleryEntries,
  errorText,
  onImageError,
  onRemoveAvatar,
  onEditAvatar,
  onPickFile,
  onDeleteGalleryPhoto,
}) => (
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
            src={activeAvatarUrl ?? undefined}
            alt={`${displayName}当前肖像`}
            referrerPolicy="no-referrer"
            onError={onImageError}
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
              onClick={onRemoveAvatar}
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
              onClick={() => onEditAvatar(activeAvatarUrl)}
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
              onClick={onPickFile}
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
            onClick={onPickFile}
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
          onClick={onPickFile}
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
            (Boolean(personAvatarAssetId) &&
              item.asset.id === personAvatarAssetId);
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
                onClick={() => onEditAvatar(url)}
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
                  onDeleteGalleryPhoto(item.link.id);
                }}
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 hover:bg-destructive flex items-center justify-center transition-opacity cursor-pointer"
              >
                <X size={13} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>

      {errorText && (
        <div
          role="alert"
          className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
        >
          {errorText}
        </div>
      )}
    </div>
  </ModalBody>
);

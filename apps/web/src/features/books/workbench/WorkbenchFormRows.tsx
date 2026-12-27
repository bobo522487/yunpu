import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import type { FrontMatterBgPageKey } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { errorMessage } from '../../../lib/api';

/** 小程序式单行输入框行 */
export const MiniInputRow: React.FC<{
  id: string;
  label: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  error?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
}> = ({
  id,
  label,
  required = false,
  value,
  placeholder,
  disabled = false,
  maxLength,
  error,
  onChange,
  onBlur,
  onFocus,
}) => (
  <div className="px-2.5 py-1.5">
    <div className="min-h-[30px] flex items-center justify-between gap-2">
      <label
        htmlFor={id}
        className="min-w-[76px] shrink-0 whitespace-nowrap text-[13px] text-foreground flex items-center gap-0.5 select-none"
      >
        <span>{label}</span>
        {required && <span className="text-destructive">*</span>}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        placeholder={placeholder}
        disabled={disabled}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onFocus={onFocus}
        className={`flex-1 min-w-0 h-8 rounded-md bg-transparent px-2 text-right text-[13px] text-foreground placeholder:text-muted-foreground/65 transition-colors focus:bg-[var(--surface-subtle)] focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60 ${
          error ? 'ring-1 ring-destructive/60' : ''
        }`}
      />
    </div>
    {error && (
      <p
        role="alert"
        className="mt-0.5 text-right text-[12px] text-destructive"
      >
        {error}
      </p>
    )}
  </div>
);

/** 小程序式紧凑多行文本行 */
export const MiniTextareaRow: React.FC<{
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  rows?: number;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
}> = ({
  id,
  label,
  value,
  placeholder,
  disabled = false,
  maxLength,
  rows = 2,
  onChange,
  onBlur,
  onFocus,
}) => (
  <div className="px-3.5 py-2 space-y-1">
    <label
      htmlFor={id}
      className="block text-[12px] text-muted-foreground select-none"
    >
      {label}
    </label>
    <textarea
      id={id}
      rows={rows}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={maxLength}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onFocus={onFocus}
      className="w-full resize-none rounded-md border border-border/60 bg-[var(--surface-subtle)]/50 px-2.5 py-1.5 text-[12.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/65 focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
    />
  </div>
);

export type WorkbenchAssetUploader = (
  file: File,
  assetTitle: string,
) => Promise<string | undefined>;

/** 通用图片上传行（通过注入上传器解耦网络调用，复用于各页自定义背景与版权页小程序码） */
export const AssetImageUploadRow: React.FC<{
  assetTitle: string;
  label?: string;
  uploadedText: string;
  removeAriaLabel: string;
  thumbnailClassName?: string;
  testId?: string;
  imageUrl?: string;
  disabled?: boolean;
  onUploadFile: WorkbenchAssetUploader;
  onImageChange: (url: string | undefined) => void;
  onFocus?: () => void;
}> = ({
  assetTitle,
  label,
  uploadedText,
  removeAriaLabel,
  thumbnailClassName = 'h-9 w-7 rounded-[3px] border border-border object-cover shrink-0',
  testId,
  imageUrl,
  disabled = false,
  onUploadFile,
  onImageChange,
  onFocus,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;
    onFocus?.();
    setUploading(true);
    setUploadError(null);
    try {
      const url = await onUploadFile(file, assetTitle);
      if (url) {
        onImageChange(url);
      } else {
        setUploadError('上传未返回图片地址');
      }
    } catch (err) {
      setUploadError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div data-testid={testId} className="px-3.5 py-2 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          disabled={disabled || uploading}
          onChange={handleFileChange}
        />
        <div className="flex items-center gap-3 min-w-0">
          {label && (
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              {label}
            </span>
          )}
          {imageUrl ? (
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={imageUrl}
                alt=""
                onError={() => setImgError(true)}
                className={thumbnailClassName}
              />
              <span
                className={`text-[12px] truncate ${imgError ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {imgError ? '图片加载失败' : uploadedText}
              </span>
            </div>
          ) : (
            <span className="text-[12px] text-muted-foreground">未上传图片</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="h-7 px-2 text-[12px] gap-1"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" />
            )}
            <span>{imageUrl ? '更换' : '上传图片'}</span>
          </Button>
          {imageUrl && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled || uploading}
              aria-label={removeAriaLabel}
              onClick={() => {
                onFocus?.();
                setUploadError(null);
                onImageChange(undefined);
              }}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {uploadError && (
        <span className="text-[11px] text-destructive" role="alert">
          {uploadError}
        </span>
      )}
    </div>
  );
};

/** 仅在背景选为「自定义」时展开的图片上传行 */
export const CustomBgUploadRow: React.FC<{
  pageKey: FrontMatterBgPageKey;
  imageUrl?: string;
  disabled?: boolean;
  testId?: string;
  onUploadFile: WorkbenchAssetUploader;
  onImageChange: (url: string | undefined) => void;
  onFocus?: () => void;
}> = ({
  pageKey,
  imageUrl,
  disabled,
  testId,
  onUploadFile,
  onImageChange,
  onFocus,
}) => (
  <AssetImageUploadRow
    assetTitle={`front-matter-${pageKey}`}
    uploadedText="已上传背景图"
    removeAriaLabel="移除背景图"
    testId={testId}
    imageUrl={imageUrl}
    disabled={disabled}
    onUploadFile={onUploadFile}
    onImageChange={onImageChange}
    onFocus={onFocus}
  />
);

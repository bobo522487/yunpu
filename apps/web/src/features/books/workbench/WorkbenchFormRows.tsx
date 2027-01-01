import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2, Trash2 } from 'lucide-react';
import type { FrontMatterBgPageKey } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorPropertyRow,
  InspectorReadOnlyField,
} from '@/components/ui/inspector-primitives';
import { cn } from '../../../lib/utils';
import { errorMessage } from '../../../lib/api';

/** NocoDB 风格单行属性输入行（ADR-0199：32px 显式边框输入框） */
export const MiniInputRow: React.FC<{
  id: string;
  label: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  readOnly?: boolean;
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
  readOnly = false,
  disabled = false,
  maxLength,
  error,
  onChange,
  onBlur,
  onFocus,
}) =>
  readOnly ? (
    <div className="flex flex-col gap-1 min-w-0">
      <InspectorPropertyRow label={label}>
        <InspectorReadOnlyField id={id} ariaLabel={label} value={value} />
      </InspectorPropertyRow>
    </div>
  ) : (
  <div className="flex flex-col gap-1 min-w-0">
    <InspectorPropertyRow label={label} required={required} htmlFor={id}>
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
        className={cn(
          INSPECTOR_INPUT_CLASS,
          error ? 'border-destructive focus:border-destructive focus:ring-destructive/20' : '',
        )}
      />
    </InspectorPropertyRow>
    {error && (
      <p
        role="alert"
        className="pl-[80px] text-[11.5px] text-destructive"
      >
        {error}
      </p>
    )}
  </div>
);

/** NocoDB 风格紧凑多行文本行（ADR-0199） */
export const MiniTextareaRow: React.FC<{
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  readOnly?: boolean;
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
  readOnly = false,
  disabled = false,
  maxLength,
  rows = 2,
  onChange,
  onBlur,
  onFocus,
}) =>
  readOnly ? (
    <div className="flex flex-col gap-1.5 min-w-0">
      <span className="block text-[13px] font-medium leading-[18px] text-muted-foreground select-none">
        {label}
      </span>
      <InspectorReadOnlyField
        id={id}
        ariaLabel={label}
        value={value}
        multiline
      />
    </div>
  ) : (
  <div className="flex flex-col gap-1.5 min-w-0">
    <label
      htmlFor={id}
      className="block text-[13px] font-medium leading-[18px] text-muted-foreground select-none"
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
      className="w-full resize-none rounded-lg border border-border bg-card px-2.5 py-1.5 text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground/70 focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary/20 disabled:opacity-60"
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
  thumbnailClassName = 'h-8 w-6 rounded-[4px] border border-border object-cover shrink-0',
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
    <div data-testid={testId} className="flex flex-col gap-1.5 min-w-0">
      <div className="min-h-[32px] flex items-center justify-between gap-2 min-w-0">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          disabled={disabled || uploading}
          onChange={handleFileChange}
        />
        <div className="flex items-center gap-2.5 min-w-0">
          {label && (
            <span className="w-[68px] shrink-0 text-[13px] font-medium leading-[18px] text-muted-foreground truncate select-none">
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
            <span className="text-[12px] text-muted-foreground/70">未上传图片</span>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="h-8 px-2.5 rounded-lg border-border text-[12px] gap-1"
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
              className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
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

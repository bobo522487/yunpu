export const DEFAULT_ACCEPTED_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
] as const;

export const DEFAULT_MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const ACCEPTED_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);

export interface FileLike {
  name: string;
  size: number;
  type: string;
}

export interface RejectedImageFile {
  fileName: string;
  reason: string;
}

export interface ImageValidationResult<T extends FileLike> {
  accepted: T[];
  rejected: RejectedImageFile[];
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatMaxMbLabel(maxBytes: number): string {
  const mb = maxBytes / (1024 * 1024);
  return Number.isInteger(mb) ? `${mb}MB` : `${mb.toFixed(1)}MB`;
}

export function isAcceptedImageFile(
  file: FileLike,
  acceptedSet: Set<string>,
): boolean {
  if (file.type) {
    return acceptedSet.has(file.type.toLowerCase());
  }
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  return ACCEPTED_EXTENSIONS.has(ext);
}

export function validateImageFiles<T extends FileLike>(
  files: readonly T[],
  options?: {
    acceptedTypes?: readonly string[];
    maxFileBytes?: number;
  },
): ImageValidationResult<T> {
  const acceptedTypes = options?.acceptedTypes ?? DEFAULT_ACCEPTED_IMAGE_TYPES;
  const maxFileBytes = options?.maxFileBytes ?? DEFAULT_MAX_IMAGE_BYTES;
  const acceptedSet = new Set(acceptedTypes.map((t) => t.toLowerCase()));
  const maxMbLabel = formatMaxMbLabel(maxFileBytes);

  const accepted: T[] = [];
  const rejected: RejectedImageFile[] = [];

  for (const file of files) {
    const fileName = file.name || '未命名文件';
    if (!isAcceptedImageFile(file, acceptedSet)) {
      rejected.push({
        fileName,
        reason: '格式不支持（仅支持 PNG、JPG、WebP、GIF）',
      });
      continue;
    }
    if (file.size === 0) {
      rejected.push({
        fileName,
        reason: '文件内容为空',
      });
      continue;
    }
    if (file.size > maxFileBytes) {
      rejected.push({
        fileName,
        reason: `超过 ${maxMbLabel} 上限（当前 ${formatFileSize(file.size)}）`,
      });
      continue;
    }
    accepted.push(file);
  }

  return { accepted, rejected };
}

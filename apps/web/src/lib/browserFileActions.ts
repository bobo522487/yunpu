/**
 * 统一浏览器文件下载与隐藏 iframe PDF 打印派发模块。
 *
 * 集中管理 ObjectURL 创建/延迟回收、临时 `<a>` 锚点下载以及隐藏 `<iframe>` 打印清理，
 * 避免各业务组件重复编写易泄漏或跨浏览器不一致的 DOM 样板代码。
 */

export const DEFAULT_BLOB_REVOKE_DELAY_MS = 1_500;
export const DEFAULT_PRINT_CLEANUP_TIMEOUT_MS = 60_000;

export interface DownloadBlobOptions {
  /** 延迟释放 ObjectURL 的毫秒数，默认 1500ms（避免 Safari/Firefox 同步 revoke 截断下载流）。 */
  revokeDelayMs?: number;
}

export interface PrintPdfBlobOptions {
  /** 兜底清理隐藏 iframe 与 ObjectURL 的最大等待毫秒数，默认 60s。 */
  cleanupTimeoutMs?: number;
}

/**
 * 触发浏览器下载任意 URL（含 Data URL / ObjectURL / 同源下载链接）。
 */
export function downloadUrl(url: string, filename: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}

/**
 * 将内存 Blob 创建为临时 ObjectURL 并触发浏览器下载，下载后延迟回收 ObjectURL。
 */
export function downloadBlob(
  blob: Blob,
  filename: string,
  options?: DownloadBlobOptions,
): void {
  const revokeDelayMs =
    options?.revokeDelayMs !== undefined &&
    Number.isFinite(options.revokeDelayMs) &&
    options.revokeDelayMs >= 0
      ? options.revokeDelayMs
      : DEFAULT_BLOB_REVOKE_DELAY_MS;
  const url = URL.createObjectURL(blob);
  try {
    downloadUrl(url, filename);
  } finally {
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, revokeDelayMs);
  }
}

/**
 * 通过隐藏 `<iframe>` 派发 PDF Blob 的浏览器原生打印对话框。
 *
 * 同时注册 `afterprint`、`onerror` 与兜底定时器，保证无论打印完成、取消、加载失败
 * 或 `onload` 未触发，隐藏 iframe 与 ObjectURL 都能幂等地只清理一次。
 */
export function printPdfBlob(
  blob: Blob,
  options?: PrintPdfBlobOptions,
): () => void {
  const cleanupTimeoutMs =
    options?.cleanupTimeoutMs !== undefined &&
    Number.isFinite(options.cleanupTimeoutMs) &&
    options.cleanupTimeoutMs >= 0
      ? options.cleanupTimeoutMs
      : DEFAULT_PRINT_CLEANUP_TIMEOUT_MS;

  const url = URL.createObjectURL(blob);
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.src = url;

  let cleaned = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    if (fallbackTimer !== null) {
      clearTimeout(fallbackTimer);
      fallbackTimer = null;
    }
    try {
      iframe.contentWindow?.removeEventListener('afterprint', cleanup);
    } catch {
      // Cross-origin or detached iframe window may throw; ignore safely.
    }
    iframe.remove();
    URL.revokeObjectURL(url);
  };

  fallbackTimer = setTimeout(cleanup, cleanupTimeoutMs);
  iframe.onerror = () => {
    cleanup();
  };
  iframe.onload = () => {
    try {
      const win = iframe.contentWindow;
      win?.addEventListener('afterprint', cleanup, { once: true });
      win?.focus();
      win?.print();
    } catch {
      cleanup();
    }
  };

  document.body.appendChild(iframe);
  return cleanup;
}

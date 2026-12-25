/**
 * 谱书工作台分栏宽度持久化与钳制辅助函数（由目录栏与编辑栏共享）。
 */
export function clampPaneWidth(
  raw: number,
  min: number,
  max: number,
  fallback: number,
): number {
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.round(raw)));
}

export function loadPersistedPaneWidth(
  key: string,
  min: number,
  max: number,
  fallback: number,
): number {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return clampPaneWidth(Number(raw), min, max, fallback);
  } catch {
    return fallback;
  }
}

export function savePersistedPaneWidth(key: string, value: number): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, String(value));
  } catch {
    // 忽略隐私模式下 localStorage 不可用
  }
}

export function clearPersistedPaneWidth(key: string): void {
  try {
    if (typeof window !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // 忽略异常
  }
}

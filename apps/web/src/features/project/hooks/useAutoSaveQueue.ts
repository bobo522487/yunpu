import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export type AutoSaveStatus = 'idle' | 'saving' | 'saved' | 'error';

/**
 * 串行防抖自动保存队列（ADR-0157）：
 * - 同一时刻仅允许一条请求在途，避免连续点击/输入引发乐观锁 version 自冲突；
 * - 若在途期间收到新草稿，待当前请求返回并刷新 version 后自动续发最新一份；
 * - 组件卸载或切换项目时自动清理定时器。
 */
export function useAutoSaveQueue<T>(
  saveFn: (payload: T) => Promise<boolean>,
) {
  const [status, setStatus] = useState<AutoSaveStatus>('idle');
  const saveFnRef = useRef(saveFn);
  useEffect(() => {
    saveFnRef.current = saveFn;
  }, [saveFn]);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const pendingRef = useRef<{ hasValue: boolean; value?: T }>({
    hasValue: false,
  });
  const unmountedRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const drain = useCallback(async () => {
    if (inFlightRef.current || !pendingRef.current.hasValue) return;
    inFlightRef.current = true;
    if (!unmountedRef.current) setStatus('saving');

    try {
      while (pendingRef.current.hasValue && !unmountedRef.current) {
        const nextValue = pendingRef.current.value as T;
        pendingRef.current = { hasValue: false };
        const ok = await saveFnRef.current(nextValue);
        if (!ok) {
          if (!unmountedRef.current) setStatus('error');
          pendingRef.current = { hasValue: false };
          return;
        }
      }
      if (!unmountedRef.current) setStatus('saved');
    } finally {
      inFlightRef.current = false;
    }
  }, []);

  const schedule = useCallback(
    (payload: T, delayMs: number) => {
      pendingRef.current = { hasValue: true, value: payload };
      clearTimer();
      if (delayMs <= 0) {
        void drain();
        return;
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void drain();
      }, delayMs);
    },
    [clearTimer, drain],
  );

  const flushNow = useCallback(() => {
    clearTimer();
    if (pendingRef.current.hasValue) {
      void drain();
    }
  }, [clearTimer, drain]);

  const cancel = useCallback(() => {
    clearTimer();
    pendingRef.current = { hasValue: false };
    if (!unmountedRef.current) setStatus('idle');
  }, [clearTimer]);

  useEffect(() => {
    unmountedRef.current = false;
    return () => {
      unmountedRef.current = true;
      clearTimer();
    };
  }, [clearTimer]);

  return useMemo(
    () => ({
      status,
      schedule,
      flushNow,
      cancel,
      setStatus,
    }),
    [status, schedule, flushNow, cancel],
  );
}

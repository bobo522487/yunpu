import { useCallback, useEffect, useState, type RefObject } from 'react';

export interface ElementFullscreenState {
  /** Whether the element is currently in native browser Fullscreen API mode. */
  isFullscreen: boolean;
  /** Whether the element fell back to viewport fixed-inset fullscreen (e.g. embedded iframe / unsupported API). */
  fallbackFullscreen: boolean;
  /** True when either native or fallback fullscreen is active. */
  effectiveFullscreen: boolean;
  /** Toggles fullscreen mode on the target element, gracefully falling back to CSS fullscreen on error. */
  toggleFullscreen: () => Promise<void>;
}

/**
 * Shared fullscreen controller for document stages (article editor, unified PDF reader).
 * Syncs with browser `fullscreenchange` events and supports `Escape` exit in CSS fallback mode.
 */
export function useElementFullscreen<T extends HTMLElement>(
  targetRef: RefObject<T | null>,
): ElementFullscreenState {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [fallbackFullscreen, setFallbackFullscreen] = useState(false);

  // Sync browser native fullscreen state
  useEffect(() => {
    const onFullscreenChange = () => {
      const active = document.fullscreenElement === targetRef.current;
      setIsFullscreen(active);
      if (active) setFallbackFullscreen(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreenChange);
    };
  }, [targetRef]);

  // ESC exits fallback fullscreen
  useEffect(() => {
    if (!fallbackFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setFallbackFullscreen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [fallbackFullscreen]);

  const toggleFullscreen = useCallback(async () => {
    const root = targetRef.current;
    if (!root) return;

    if (document.fullscreenElement === root) {
      try {
        await document.exitFullscreen();
      } catch {
        setIsFullscreen(false);
      }
      return;
    }

    if (fallbackFullscreen) {
      setFallbackFullscreen(false);
      return;
    }

    if (typeof root.requestFullscreen === 'function') {
      try {
        await root.requestFullscreen();
        return;
      } catch {
        // Fall through to viewport fixed-inset fullscreen
      }
    }
    setFallbackFullscreen(true);
  }, [targetRef, fallbackFullscreen]);

  return {
    isFullscreen,
    fallbackFullscreen,
    effectiveFullscreen: isFullscreen || fallbackFullscreen,
    toggleFullscreen,
  };
}

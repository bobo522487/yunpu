import { create } from 'zustand';
import type {
  CompileArticleSliceInput,
  CompileLineageSliceInput,
  TypesetSliceResult,
} from '../features/books/domain/typesetSliceCompiler';
import type { BookRecord } from '../features/books/types';

export type PersistedTypesetSliceRecompileInput =
  | Omit<CompileArticleSliceInput, 'book'>
  | Omit<CompileLineageSliceInput, 'book' | 'graphIndex'>;

export interface TypesetSlicePreviewSession {
  slice: TypesetSliceResult;
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  recompileInput?: PersistedTypesetSliceRecompileInput;
  onSelectBook?: (bookId: string) => TypesetSliceResult | null;
}

interface PersistedTypesetSlicePayload {
  createdAt: number;
  slice: TypesetSliceResult;
  availableBooks?: readonly BookRecord[];
  selectedBookId?: string | null;
  recompileInput?: PersistedTypesetSliceRecompileInput;
}

interface TypesetSlicePreviewStoreState {
  session: TypesetSlicePreviewSession | null;
  openSlice: (session: TypesetSlicePreviewSession) => void;
  updateSlice: (
    slice: TypesetSliceResult,
    selectedBookId?: string | null,
  ) => void;
  clear: () => void;
}

const STORAGE_PREFIX = 'yunpu:typeset-slice-preview:';
const MAX_PERSISTED_SLICES = 4;

function pruneOldPersistedSlices(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  const entries: Array<{ key: string; createdAt: number }> = [];
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const k = window.localStorage.key(i);
    if (!k || !k.startsWith(STORAGE_PREFIX)) continue;
    try {
      const raw = window.localStorage.getItem(k);
      const parsed = raw
        ? (JSON.parse(raw) as Partial<PersistedTypesetSlicePayload>)
        : null;
      entries.push({ key: k, createdAt: parsed?.createdAt ?? 0 });
    } catch {
      entries.push({ key: k, createdAt: 0 });
    }
  }
  entries.sort((a, b) => b.createdAt - a.createdAt);
  for (const stale of entries.slice(MAX_PERSISTED_SLICES)) {
    try {
      window.localStorage.removeItem(stale.key);
    } catch {
      // ignore storage cleanup errors
    }
  }
}

export function persistTypesetSliceSession(
  session: Omit<TypesetSlicePreviewSession, 'onSelectBook'>,
): string {
  const key = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  if (typeof window === 'undefined' || !window.localStorage) {
    return key;
  }

  const payload: PersistedTypesetSlicePayload = {
    createdAt: Date.now(),
    slice: session.slice,
    availableBooks: session.availableBooks,
    selectedBookId: session.selectedBookId,
    recompileInput: session.recompileInput,
  };
  const serialized = JSON.stringify(payload);

  try {
    pruneOldPersistedSlices();
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, serialized);
  } catch {
    // Quota fallback: clear all older slice caches and retry once
    for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(STORAGE_PREFIX)) {
        window.localStorage.removeItem(k);
      }
    }
    try {
      window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, serialized);
    } catch {
      // If still over quota, store slice without recompileInput
      try {
        window.localStorage.setItem(
          `${STORAGE_PREFIX}${key}`,
          JSON.stringify({
            createdAt: Date.now(),
            slice: session.slice,
          }),
        );
      } catch {
        // ignore
      }
    }
  }
  return key;
}

export function loadTypesetSliceSession(
  key: string | undefined,
): TypesetSlicePreviewSession | null {
  if (!key || typeof window === 'undefined' || !window.localStorage) {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PersistedTypesetSlicePayload>;
    if (!parsed?.slice) return null;
    return {
      slice: parsed.slice,
      availableBooks: parsed.availableBooks,
      selectedBookId: parsed.selectedBookId,
      recompileInput: parsed.recompileInput,
    };
  } catch {
    return null;
  }
}

export function openTypesetSliceInNewTab(
  session: TypesetSlicePreviewSession,
): void {
  useTypesetSlicePreviewStore.getState().openSlice(session);
  const key = persistTypesetSliceSession(session);
  const url = `/book-reader/slice?key=${encodeURIComponent(key)}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}

/**
 * 排印切片预览 Store（ADR-0135 / ADR-0138）：
 * 承载封面 / 谱文 / 谱系即时切片进入新标签页 `/book-reader/slice?key=...`，
 * 不落库、不占用 BookEdition 配额。
 */
export const useTypesetSlicePreviewStore =
  create<TypesetSlicePreviewStoreState>((set) => ({
    session: null,
    openSlice: (session) => set({ session }),
    updateSlice: (slice, selectedBookId) =>
      set((state) =>
        state.session
          ? {
              session: {
                ...state.session,
                slice,
                selectedBookId:
                  selectedBookId !== undefined
                    ? selectedBookId
                    : state.session.selectedBookId,
              },
            }
          : state,
      ),
    clear: () => set({ session: null }),
  }));

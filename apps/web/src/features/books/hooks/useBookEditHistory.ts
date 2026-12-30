import { useCallback, useEffect, useRef, useState } from 'react';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type { BookMetaInput, BookRecord } from '../types';

export const BOOK_EDIT_HISTORY_LIMIT = 50;

export interface BookEditSnapshot {
  bookName: string;
  headerName: string;
  hallName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  publishingMeta?: BookRecord['layoutConfig']['publishingMeta'];
  bindingStyle: BookRecord['layoutConfig']['bindingStyle'];
  openDirection?: BookRecord['layoutConfig']['openDirection'];
  paperSize: BookRecord['layoutConfig']['paperSize'];
  startPageNo?: number;
  sections: BookRecord['sections'];
}

export interface BookHistoryStack {
  past: BookEditSnapshot[];
  future: BookEditSnapshot[];
}

export function createBookHistoryStack(): BookHistoryStack {
  return { past: [], future: [] };
}

function cloneSnapshot<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function captureBookEditSnapshot(book: BookRecord): BookEditSnapshot {
  return cloneSnapshot({
    bookName: book.bookName,
    headerName: book.headerName,
    hallName: book.hallName,
    volumeNo: book.volumeNo,
    editor: book.editor,
    compilationDate: book.compilationDate,
    publishingMeta: book.layoutConfig.publishingMeta,
    bindingStyle: book.layoutConfig.bindingStyle,
    openDirection: book.layoutConfig.openDirection,
    paperSize: book.layoutConfig.paperSize,
    startPageNo: book.layoutConfig.startPageNo,
    sections: book.sections,
  });
}

export function snapshotToBookMetaInput(
  snapshot: BookEditSnapshot,
): BookMetaInput {
  return {
    bookName: snapshot.bookName,
    headerName: snapshot.headerName,
    hallName: snapshot.hallName,
    volumeNo: snapshot.volumeNo,
    editor: snapshot.editor,
    compilationDate: snapshot.compilationDate,
    publishingMeta: snapshot.publishingMeta
      ? cloneSnapshot(snapshot.publishingMeta)
      : undefined,
    replacePublishingMeta: true,
    bindingStyle: snapshot.bindingStyle,
    openDirection: snapshot.openDirection,
    paperSize: snapshot.paperSize,
    startPageNo: snapshot.startPageNo,
    sections: cloneSnapshot(snapshot.sections),
  };
}

export function pushBookHistory(
  stack: BookHistoryStack,
  beforeSnapshot: BookEditSnapshot,
  limit = BOOK_EDIT_HISTORY_LIMIT,
): BookHistoryStack {
  const nextPast = [...stack.past, cloneSnapshot(beforeSnapshot)];
  if (nextPast.length > limit) {
    nextPast.splice(0, nextPast.length - limit);
  }
  return {
    past: nextPast,
    future: [],
  };
}

export function undoBookHistory(
  stack: BookHistoryStack,
  currentSnapshot: BookEditSnapshot,
  limit = BOOK_EDIT_HISTORY_LIMIT,
): { stack: BookHistoryStack; target: BookEditSnapshot | null } {
  if (stack.past.length === 0) {
    return { stack, target: null };
  }
  const target = stack.past[stack.past.length - 1]!;
  const nextPast = stack.past.slice(0, -1);
  const nextFuture = [...stack.future, cloneSnapshot(currentSnapshot)];
  if (nextFuture.length > limit) {
    nextFuture.splice(0, nextFuture.length - limit);
  }
  return {
    stack: { past: nextPast, future: nextFuture },
    target: cloneSnapshot(target),
  };
}

export function redoBookHistory(
  stack: BookHistoryStack,
  currentSnapshot: BookEditSnapshot,
  limit = BOOK_EDIT_HISTORY_LIMIT,
): { stack: BookHistoryStack; target: BookEditSnapshot | null } {
  if (stack.future.length === 0) {
    return { stack, target: null };
  }
  const target = stack.future[stack.future.length - 1]!;
  const nextFuture = stack.future.slice(0, -1);
  const nextPast = [...stack.past, cloneSnapshot(currentSnapshot)];
  if (nextPast.length > limit) {
    nextPast.splice(0, nextPast.length - limit);
  }
  return {
    stack: { past: nextPast, future: nextFuture },
    target: cloneSnapshot(target),
  };
}

function isEditableElementFocused(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

export interface UseBookEditHistoryOptions {
  book: BookRecord | null;
  canWrite: boolean;
  onApplySnapshot: (bookId: string, snapshot: BookEditSnapshot) => void;
}

/**
 * 会话级 50 步撤销 / 重做历史栈（ADR-0201）：
 * - 切换谱书卷册时自动清空；
 * - 监听 Cmd/Ctrl+Z 与 Cmd/Ctrl+Shift+Z / Ctrl+Y（输入框聚焦时不拦截原生文本撤销）。
 */
export function useBookEditHistory({
  book,
  canWrite,
  onApplySnapshot,
}: UseBookEditHistoryOptions) {
  const [stack, setStack] = useState<BookHistoryStack>(createBookHistoryStack);
  const bookRef = useRef<BookRecord | null>(book);
  bookRef.current = book;
  const activeBookId = book?.id ?? null;

  useEffect(() => {
    setStack(createBookHistoryStack());
  }, [activeBookId]);

  const recordBeforeChange = useCallback(() => {
    const current = bookRef.current;
    if (!current || !canWrite) return;
    const snapshot = captureBookEditSnapshot(current);
    setStack((prev) => pushBookHistory(prev, snapshot));
  }, [canWrite]);

  const handleUndo = useCallback(() => {
    const current = bookRef.current;
    if (!current || !canWrite) return;
    setStack((prev) => {
      const { stack: nextStack, target } = undoBookHistory(
        prev,
        captureBookEditSnapshot(current),
      );
      if (target) {
        queueMicrotask(() => {
          onApplySnapshot(current.id, target);
          useBookSidebarSlotStore.getState().bumpHistoryVersion();
        });
      }
      return nextStack;
    });
  }, [canWrite, onApplySnapshot]);

  const handleRedo = useCallback(() => {
    const current = bookRef.current;
    if (!current || !canWrite) return;
    setStack((prev) => {
      const { stack: nextStack, target } = redoBookHistory(
        prev,
        captureBookEditSnapshot(current),
      );
      if (target) {
        queueMicrotask(() => {
          onApplySnapshot(current.id, target);
          useBookSidebarSlotStore.getState().bumpHistoryVersion();
        });
      }
      return nextStack;
    });
  }, [canWrite, onApplySnapshot]);

  useEffect(() => {
    if (!canWrite || !activeBookId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      if (isEditableElementFocused(event.target)) return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        event.preventDefault();
        handleUndo();
      } else if ((key === 'z' && event.shiftKey) || (key === 'y' && event.ctrlKey)) {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeBookId, canWrite, handleRedo, handleUndo]);

  return {
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
    undoCount: stack.past.length,
    redoCount: stack.future.length,
    recordBeforeChange,
    handleUndo,
    handleRedo,
  };
}

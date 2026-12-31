import React, { createContext, useContext } from 'react';
import type { BookWidgetInstance } from '../types';

export interface BookEditSessionValue {
  /** 当前工作台激活的谱书 ID */
  bookId: string | null;
  /** 变更谱书元数据或目录前调用，压入会话级撤销快照 */
  recordBeforeChange: () => void;
  /** 按 bookId 隔离的撤销/重做版本号（用于取消对应谱书的待发自动保存并清空本地草稿） */
  revisionsByBookId: Record<string, number>;
  /** 跨页面复制/粘贴画布组件剪贴板（作用域收敛在当前 BookWorkspace 会话内） */
  copiedWidget: BookWidgetInstance | null;
  setCopiedWidget: (widget: BookWidgetInstance | null) => void;
}

export function bumpBookRevision(
  revisionsByBookId: Record<string, number>,
  bookId: string,
): Record<string, number> {
  if (!bookId) return revisionsByBookId;
  return {
    ...revisionsByBookId,
    [bookId]: (revisionsByBookId[bookId] ?? 0) + 1,
  };
}

export function getBookRevision(
  revisionsByBookId: Record<string, number>,
  bookId: string | null | undefined,
): number {
  if (!bookId) return 0;
  return revisionsByBookId[bookId] ?? 0;
}

const BookEditSessionContext = createContext<BookEditSessionValue | null>(null);

export const BookEditSessionProvider: React.FC<{
  value: BookEditSessionValue;
  children: React.ReactNode;
}> = ({ value, children }) => (
  <BookEditSessionContext.Provider value={value}>
    {children}
  </BookEditSessionContext.Provider>
);

export function useBookEditSession(): BookEditSessionValue | null {
  return useContext(BookEditSessionContext);
}

/**
 * 返回指定实体在当前编辑会话中的撤销/重做版本号：
 * - 仅对 `scope === 'book'` 且匹配同一 `entityKey (bookId)` 的实例触发版本号递增；
 * - 家族设置（`scope === 'family'`）或脱离 `BookWorkspace` 渲染时恒返回 0，避免跨谱书/跨作用域误取消自动保存。
 */
export function useBookHistoryRevision(
  entityKey: string,
  scope: 'book' | 'family',
): number {
  const session = useBookEditSession();
  if (!session || scope !== 'book') return 0;
  return getBookRevision(session.revisionsByBookId, entityKey);
}

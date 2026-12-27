import { create } from 'zustand';
import type { BookWidgetInstance } from '../types';

export interface BookSidebarPublishStatus {
  publishedSeq: number | null;
  isDraftOrOutdated: boolean;
}

export type BookSidebarActionType =
  | 'add_article'
  | 'add_lineage'
  | 'add_canvas_page'
  | 'add_folder'
  | 'sync_all'
  | 'unpublish';

export interface BookSidebarPendingAction {
  id: number;
  bookId: string;
  type: BookSidebarActionType;
}

interface BookSidebarSlotState {
  portalHost: HTMLElement | null;
  portalBookId: string | null;
  statusByBookId: Record<string, BookSidebarPublishStatus>;
  pendingAction: BookSidebarPendingAction | null;
  copiedWidget: BookWidgetInstance | null;
  setCopiedWidget: (widget: BookWidgetInstance | null) => void;
  setPortalHost: (bookId: string | null, host: HTMLElement | null) => void;
  setBookStatus: (bookId: string, status: BookSidebarPublishStatus) => void;
  dispatchBookAction: (bookId: string, type: BookSidebarActionType) => void;
  clearPendingAction: (actionId: number) => void;
}

let actionSeq = 0;

/**
 * 桌面端 `ProjectSidebar`（BookListPanel）与 `BookWorkspace` 之间的轻量桥接（ADR-0200）：
 * - BookListPanel 在当前展开的谱书节点下注册 Portal 宿主，BookWorkspace 直接将多级「文件夹 → 页面」树投射进去；
 * - 避免在侧栏重复触发全书实时编译，同时同步发布状态蓝点与快捷新增/取消发布指令。
 */
export const useBookSidebarSlotStore = create<BookSidebarSlotState>((set) => ({
  portalHost: null,
  portalBookId: null,
  statusByBookId: {},
  pendingAction: null,
  copiedWidget: null,
  setCopiedWidget: (widget) => set({ copiedWidget: widget }),
  setPortalHost: (bookId, host) =>
    set((state) => {
      if (state.portalHost === host && state.portalBookId === bookId) {
        return state;
      }
      return { portalBookId: bookId, portalHost: host };
    }),
  setBookStatus: (bookId, status) =>
    set((state) => {
      const prev = state.statusByBookId[bookId];
      if (
        prev &&
        prev.publishedSeq === status.publishedSeq &&
        prev.isDraftOrOutdated === status.isDraftOrOutdated
      ) {
        return state;
      }
      return {
        statusByBookId: {
          ...state.statusByBookId,
          [bookId]: status,
        },
      };
    }),
  dispatchBookAction: (bookId, type) =>
    set({
      pendingAction: {
        id: ++actionSeq,
        bookId,
        type,
      },
    }),
  clearPendingAction: (actionId) =>
    set((state) =>
      state.pendingAction?.id === actionId
        ? { pendingAction: null }
        : state,
    ),
}));

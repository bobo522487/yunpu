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
  /** 桌面端左侧谱书侧边栏是否已挂载（用于区分“谱书折叠”与“无侧栏”，防止折叠时回退弹出旧版 standalone 编辑页，ADR-0210） */
  sidebarMounted: boolean;
  portalHost: HTMLElement | null;
  portalBookId: string | null;
  /** 左侧侧边栏下半区组件目录树 Portal 宿主（ADR-0210） */
  componentPortalHost: HTMLElement | null;
  componentPortalBookId: string | null;
  /** 当前页面是否存在可展示的组件树（为 false 时左侧下半区与分隔条自动隐藏，页面树占满 100% 高度） */
  hasComponents: boolean;
  hasComponentsBookId: string | null;
  /** 当前谱书内已选中的子节点 key（用于避免父级谱书行与子级谱文/装帧页行双高亮） */
  activeItemKey: string | null;
  activeItemBookId: string | null;
  /** 撤销/重做版本号（用于通知右侧工作台清空本地草稿并取消待发自动保存，#685） */
  historyVersion: number;
  statusByBookId: Record<string, BookSidebarPublishStatus>;
  pendingAction: BookSidebarPendingAction | null;
  copiedWidget: BookWidgetInstance | null;
  setCopiedWidget: (widget: BookWidgetInstance | null) => void;
  setSidebarMounted: (mounted: boolean) => void;
  setPortalHost: (bookId: string | null, host: HTMLElement | null) => void;
  setComponentPortalHost: (bookId: string | null, host: HTMLElement | null) => void;
  setHasComponents: (bookId: string | null, hasComponents: boolean) => void;
  setActiveItemKey: (bookId: string | null, itemKey: string | null) => void;
  bumpHistoryVersion: () => void;
  setBookStatus: (bookId: string, status: BookSidebarPublishStatus) => void;
  dispatchBookAction: (bookId: string, type: BookSidebarActionType) => void;
  clearPendingAction: (actionId: number) => void;
}

let actionSeq = 0;

/**
 * 桌面端 `ProjectSidebar`（BookListPanel）与 `BookWorkspace` 之间的轻量桥接（ADR-0200 / ADR-0210）：
 * - BookListPanel 在当前展开的谱书节点下注册页面树 Portal 宿主，并在下半区注册组件目录树 Portal 宿主；
 * - 通过 `sidebarMounted` 区分“侧栏已挂载但谱书收缩”与“移动端无侧栏”，彻底杜绝谱书收缩时弹出旧版重复编辑页。
 */
export const useBookSidebarSlotStore = create<BookSidebarSlotState>((set) => ({
  sidebarMounted: false,
  portalHost: null,
  portalBookId: null,
  componentPortalHost: null,
  componentPortalBookId: null,
  hasComponents: false,
  hasComponentsBookId: null,
  activeItemKey: null,
  activeItemBookId: null,
  historyVersion: 0,
  statusByBookId: {},
  pendingAction: null,
  copiedWidget: null,
  setCopiedWidget: (widget) => set({ copiedWidget: widget }),
  setSidebarMounted: (mounted) =>
    set((state) => (state.sidebarMounted === mounted ? state : { sidebarMounted: mounted })),
  setPortalHost: (bookId, host) =>
    set((state) => {
      if (state.portalHost === host && state.portalBookId === bookId) {
        return state;
      }
      return { portalBookId: bookId, portalHost: host };
    }),
  setComponentPortalHost: (bookId, host) =>
    set((state) => {
      if (
        state.componentPortalHost === host &&
        state.componentPortalBookId === bookId
      ) {
        return state;
      }
      return { componentPortalBookId: bookId, componentPortalHost: host };
    }),
  setHasComponents: (bookId, hasComponents) =>
    set((state) => {
      if (
        state.hasComponents === hasComponents &&
        state.hasComponentsBookId === bookId
      ) {
        return state;
      }
      return { hasComponentsBookId: bookId, hasComponents };
    }),
  setActiveItemKey: (bookId, itemKey) =>
    set((state) => {
      if (
        state.activeItemBookId === bookId &&
        state.activeItemKey === itemKey
      ) {
        return state;
      }
      return { activeItemBookId: bookId, activeItemKey: itemKey };
    }),
  bumpHistoryVersion: () =>
    set((state) => ({ historyVersion: state.historyVersion + 1 })),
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

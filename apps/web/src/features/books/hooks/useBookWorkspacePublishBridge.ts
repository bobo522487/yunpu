import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import type { FamilyLayoutConfigInput } from '@yunpu/shared';
import {
  useBookEditionWorkflow,
  type BookEditionWorkflowActions,
  type GenerateEditionOptions,
} from '../editions';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type {
  BookEdition,
  BookEditionSummary,
  BookLayoutConfig,
  BookRecord,
} from '../types';
import type { BookChecklistExternalAction } from '../components/BookContentChecklist';

const DESKTOP_LG_QUERY = '(min-width: 1024px)';

function subscribeDesktopLg(callback: () => void) {
  if (typeof window === 'undefined') return () => {};
  const media = window.matchMedia(DESKTOP_LG_QUERY);
  media.addEventListener('change', callback);
  return () => media.removeEventListener('change', callback);
}

function getDesktopLgSnapshot() {
  return (
    typeof window !== 'undefined' && window.matchMedia(DESKTOP_LG_QUERY).matches
  );
}

const FALLBACK_BOOK_RECORD = {
  id: '',
  bookName: '',
  headerName: '',
  hallName: '',
  volumeNo: '',
  editor: '',
  compilationDate: '',
  sections: {},
  layoutConfig: {},
} as unknown as BookRecord;

export interface UseBookWorkspacePublishBridgeParams {
  activeBook: BookRecord | null;
  canWrite: boolean;
  bookEditions: readonly BookEditionSummary[];
  resolvedHall: string;
  livePages: readonly unknown[];
  liveLayout?: BookLayoutConfig;
  familyLayout?: FamilyLayoutConfigInput;
  onGenerateEdition: (
    options: GenerateEditionOptions,
  ) => Promise<BookEdition | null>;
  actions: BookEditionWorkflowActions;
  onSyncAllFamilyContent: () => void;
}

/**
 * 桥接 BookWorkspace 与 ProjectSidebar 谱书树、组件树及顶部「发布 / 分享」状态（ADR-0200 / ADR-0210）：
 * - 管理桌面端页面树与组件树双 Portal 槽位判定；
 * - 区分 `isSidebarMounted`（桌面侧栏已挂载）与 `isPortaledToSidebar`（当前谱书已展开），避免谱书收缩时回退渲染旧版独立编辑页；
 * - 计算当前谱书线上发布状态并同步蓝点至左侧树，消费左侧谱书行 `+` / `...` 快捷动作。
 */
export function useBookWorkspacePublishBridge({
  activeBook,
  canWrite,
  bookEditions,
  resolvedHall,
  livePages,
  liveLayout,
  familyLayout,
  onGenerateEdition,
  actions,
  onSyncAllFamilyContent,
}: UseBookWorkspacePublishBridgeParams) {
  const isDesktopLg = useSyncExternalStore(
    subscribeDesktopLg,
    getDesktopLgSnapshot,
    () => true,
  );
  const sidebarMounted = useBookSidebarSlotStore((s) => s.sidebarMounted);
  const portalHost = useBookSidebarSlotStore((s) => s.portalHost);
  const portalBookId = useBookSidebarSlotStore((s) => s.portalBookId);
  const componentPortalHost = useBookSidebarSlotStore(
    (s) => s.componentPortalHost,
  );
  const componentPortalBookId = useBookSidebarSlotStore(
    (s) => s.componentPortalBookId,
  );
  const setBookStatus = useBookSidebarSlotStore((s) => s.setBookStatus);
  const pendingSidebarAction = useBookSidebarSlotStore((s) => s.pendingAction);
  const clearPendingAction = useBookSidebarSlotStore(
    (s) => s.clearPendingAction,
  );

  const [checklistExternalAction, setChecklistExternalAction] =
    useState<BookChecklistExternalAction | null>(null);

  const liveFreshnessContext = useMemo(
    () => ({
      livePages,
      livePageCount: livePages.length,
      currentBookLayout: liveLayout ?? activeBook?.layoutConfig,
      currentFamilyLayout: familyLayout,
      fallbackBookLayout: activeBook?.layoutConfig,
    }),
    [livePages, liveLayout, familyLayout, activeBook?.layoutConfig],
  );

  const publishWorkflow = useBookEditionWorkflow({
    book: activeBook ?? FALLBACK_BOOK_RECORD,
    editions: bookEditions,
    resolvedHall,
    liveContext: liveFreshnessContext,
    freshnessEnabled: Boolean(activeBook && canWrite),
    onGenerateNewEdition: onGenerateEdition,
    actions,
  });

  const publishedEditionSeq = publishWorkflow.publishedSeq;
  const hasUnpublishedChanges =
    !publishWorkflow.publishedEdition ||
    publishWorkflow.publishedFreshness.isOutdated;

  useEffect(() => {
    if (!activeBook) return;
    setBookStatus(activeBook.id, {
      publishedSeq: publishedEditionSeq,
      isDraftOrOutdated: hasUnpublishedChanges,
    });
  }, [activeBook, publishedEditionSeq, hasUnpublishedChanges, setBookStatus]);

  const handlePublishToMiniProgram = useCallback(async () => {
    const result = await publishWorkflow.buildAndPublish();
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      if (publishWorkflow.atLimit) toast.warning(result.error);
      else toast.error(result.error);
    }
  }, [publishWorkflow]);

  const handleUnpublishFromMiniProgram = useCallback(async () => {
    const result = await publishWorkflow.unpublishCurrent();
    if (result.ok && result.message) {
      toast.success(result.message);
    } else if (result.error) {
      toast.error(result.error);
    }
  }, [publishWorkflow]);

  useEffect(() => {
    if (!pendingSidebarAction || !activeBook) return;
    if (pendingSidebarAction.bookId !== activeBook.id) return;
    clearPendingAction(pendingSidebarAction.id);
    if (pendingSidebarAction.type === 'sync_all') {
      onSyncAllFamilyContent();
    } else if (pendingSidebarAction.type === 'unpublish') {
      void handleUnpublishFromMiniProgram();
    } else {
      setChecklistExternalAction({
        id: pendingSidebarAction.id,
        type: pendingSidebarAction.type,
        ...(pendingSidebarAction.fixedPageKey
          ? { fixedPageKey: pendingSidebarAction.fixedPageKey }
          : {}),
      });
    }
  }, [
    pendingSidebarAction,
    activeBook,
    clearPendingAction,
    onSyncAllFamilyContent,
    handleUnpublishFromMiniProgram,
  ]);

  const isSidebarMounted = Boolean(isDesktopLg && sidebarMounted);
  const isPortaledToSidebar = Boolean(
    activeBook && isDesktopLg && portalHost && portalBookId === activeBook.id,
  );
  const isComponentPortaledToSidebar = Boolean(
    activeBook &&
      isDesktopLg &&
      componentPortalHost &&
      componentPortalBookId === activeBook.id,
  );

  return {
    isSidebarMounted,
    portalHost,
    isPortaledToSidebar,
    componentPortalHost,
    isComponentPortaledToSidebar,
    checklistExternalAction,
    publishWorkflow,
    publishedEditionSeq,
    hasUnpublishedChanges,
    handlePublishToMiniProgram,
    handleUnpublishFromMiniProgram,
  };
}

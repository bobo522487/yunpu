import { useEffect } from 'react';
import { toast } from 'sonner';

export interface ArticleUnloadGuardInput {
  saveError: string | null | undefined;
  hasPendingEdit: boolean;
  hasFailedSave: boolean;
}

export function shouldBlockArticleUnload(
  input: ArticleUnloadGuardInput,
): boolean {
  return Boolean(input.saveError || input.hasPendingEdit || input.hasFailedSave);
}

export interface UseArticlePersistenceGuardOptions {
  saveError: string | null | undefined;
  hasPendingArticleEdit: (articleId?: string) => boolean;
  hasFailedArticleSave: (articleId?: string) => boolean;
  retryArticleSave: (articleId?: string) => void;
  flushArticleEdit: (articleId?: string) => void;
  flushArticleEditKeepalive?: (articleId?: string) => boolean;
}

/**
 * 谱文持久化保护钩子（ADR-0227 Candidate 04 + ADR-0247）：
 * 统一收口保存失败提示、网络恢复自动重试、页面切后台（visibilitychange）/离页（pagehide）
 * keepalive 保活刷盘，以及关闭/刷新前的防丢失拦截。
 */
export function useArticlePersistenceGuard({
  saveError,
  hasPendingArticleEdit,
  hasFailedArticleSave,
  retryArticleSave,
  flushArticleEdit,
  flushArticleEditKeepalive,
}: UseArticlePersistenceGuardOptions) {
  useEffect(() => {
    if (!saveError) return;
    toast.error(`谱文保存失败：${saveError}`, {
      action: {
        label: '重试',
        onClick: () => {
          retryArticleSave();
        },
      },
    });
  }, [saveError, retryArticleSave]);

  useEffect(() => {
    const handleOnline = () => {
      if (hasFailedArticleSave()) {
        retryArticleSave();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [hasFailedArticleSave, retryArticleSave]);

  useEffect(() => {
    const flushForLeave = () => {
      if (!hasPendingArticleEdit()) return;
      if (flushArticleEditKeepalive) {
        flushArticleEditKeepalive();
      } else {
        flushArticleEdit();
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushForLeave();
      }
    };

    const handlePageHide = () => {
      flushForLeave();
    };

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const hasPending = hasPendingArticleEdit();
      if (hasPending) {
        flushForLeave();
      }
      if (
        shouldBlockArticleUnload({
          saveError,
          hasPendingEdit: hasPending,
          hasFailedSave: hasFailedArticleSave(),
        })
      ) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [
    saveError,
    hasPendingArticleEdit,
    hasFailedArticleSave,
    flushArticleEdit,
    flushArticleEditKeepalive,
  ]);
}

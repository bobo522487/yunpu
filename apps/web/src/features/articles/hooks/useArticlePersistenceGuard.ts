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
}

/**
 * 谱文持久化保护钩子（ADR-0227 Candidate 04）：
 * 统一收口保存失败提示、网络恢复自动重试、以及页面关闭/刷新前的待发编辑刷盘与防丢失拦截，
 * 避免 ArticlesPage 与 WordArticleEditor 各自注册重复的 `beforeunload` 监听。
 */
export function useArticlePersistenceGuard({
  saveError,
  hasPendingArticleEdit,
  hasFailedArticleSave,
  retryArticleSave,
  flushArticleEdit,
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
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      const hasPending = hasPendingArticleEdit();
      if (hasPending) {
        flushArticleEdit();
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
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [saveError, hasPendingArticleEdit, hasFailedArticleSave, flushArticleEdit]);
}

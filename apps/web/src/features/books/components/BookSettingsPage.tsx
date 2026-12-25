import React, { useCallback, useEffect, useMemo } from 'react';
import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { toast } from 'sonner';
import { DEFAULT_FAMILY_LAYOUT } from '@yunpu/shared';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { uploadArticleAssetRequest } from '../../articles/api';
import { useBookStore } from '../../../store/useBookStore';
import {
  useBookActions,
  useBookQrCodeQuery,
  useBookSaveState,
  useBooksQuery,
} from '../queries';
import type { BookSettingsPreviewFocus } from '../domain/bookSettingsPreviewJump';
import {
  BookStyleWorkbench,
  type BookContextualSettingsSection,
  type BookWorkbenchDraft,
  type BookWorkbenchSource,
} from '../workbench';

export interface BookSettingsPageProps {
  bookId: string;
  /** 嵌入谱书工作台左栏时指定当前面板（cover: 选择封面 / layout: 设置版式）；省略则为独立页模式 */
  embeddedPanel?: 'cover' | 'layout';
  /** 单册上下文编辑区按模块切片渲染（ADR-0188） */
  contextSection?: BookContextualSettingsSection;
  /** 切入版式设置时自动打开指定设置弹窗（如「目录 / 索引 -> 改样式」） */
  initialLayoutDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onLayoutDialogConsumed?: () => void;
  /** 操作封面扉页或体例分组时通知外部将右侧真实成书预览智能翻至对应页 */
  onPreviewFocus?: (focus: BookSettingsPreviewFocus) => void;
}

/**
 * 谱书设置（薄 adapter）：
 * 仅负责读取单册谱书与家族母版、持久化单册 publishingMeta / layoutOverride、
 * 以及提供返回编排与恢复家族默认回调；全部交互与预览逻辑收敛于 BookStyleWorkbench。
 */
export const BookSettingsPage: React.FC<BookSettingsPageProps> = ({
  bookId,
  embeddedPanel,
  contextSection,
  initialLayoutDialog,
  onLayoutDialogConsumed,
  onPreviewFocus,
}) => {
  const { projectId, project, canWrite } = useActiveProject();
  const selectBook = useBookStore((s) => s.selectBook);

  const booksQuery = useBooksQuery(projectId);
  const books = booksQuery.data ?? [];
  const book = useMemo(
    () => books.find((b) => b.id === bookId) ?? null,
    [books, bookId],
  );

  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(projectId);
  const familyLayout =
    familyLayoutRecord?.layoutConfig ?? DEFAULT_FAMILY_LAYOUT;
  const { data: bookQrCode } = useBookQrCodeQuery(projectId, bookId);
  const { updateBookMeta } = useBookActions(projectId);
  const saveState = useBookSaveState(projectId, bookId);

  useEffect(() => {
    if (projectId && bookId) {
      selectBook(projectId, bookId);
    }
  }, [projectId, bookId, selectBook]);

  const initialDraft = useMemo<BookWorkbenchDraft>(
    () => ({
      bookName: book?.bookName ?? '',
      volumeNo: book?.volumeNo ?? '',
      editor: book?.editor ?? '',
      compilationDate: book?.compilationDate ?? '',
      startPageNo: book?.startPageNo ?? book?.layoutConfig?.startPageNo ?? 1,
      publishingMeta: book?.publishingMeta ?? {},
    }),
    [book],
  );

  const persistBook = useCallback(
    async (
      nextDraft: BookWorkbenchDraft,
      options?: { replacePublishingMeta?: boolean },
    ): Promise<boolean> => {
      if (!book || !canWrite) return true;
      await updateBookMeta(book.id, {
        bookName: nextDraft.bookName,
        volumeNo: nextDraft.volumeNo,
        editor: nextDraft.editor,
        compilationDate: nextDraft.compilationDate,
        startPageNo: nextDraft.startPageNo,
        publishingMeta: nextDraft.publishingMeta,
        replacePublishingMeta: options?.replacePublishingMeta,
      });
      return true;
    },
    [book, canWrite, updateBookMeta],
  );

  const uploadAsset = useCallback(
    async (file: File, assetTitle: string): Promise<string | undefined> => {
      if (!projectId) return undefined;
      const res = await uploadArticleAssetRequest(
        projectId,
        file,
        file.type || 'image/png',
        { title: assetTitle },
      );
      return res.url;
    },
    [projectId],
  );

  const handleResetComplete = useCallback(() => {
    toast.success('已恢复跟随家族默认设置');
  }, []);

  const source = useMemo<BookWorkbenchSource | null>(() => {
    if (!book || !projectId) return null;
    return {
      scope: 'book',
      entityKey: book.id,
      projectId,
      bookId: book.id,
      familyName: project?.name ?? '',
      hallName: book.hallName || project?.hallName || '',
      familyLayout,
      initialDraft,
      headerName: book.headerName,
      sections: book.sections,
      updatedAt: book.updatedAt,
      qrImageDataUrl: bookQrCode?.resolvedDataUrl,
      qrUrl: bookQrCode?.qrUrl,
      persist: persistBook,
      onResetComplete: handleResetComplete,
    };
  }, [
    book,
    projectId,
    project?.name,
    project?.hallName,
    familyLayout,
    initialDraft,
    bookQrCode?.resolvedDataUrl,
    bookQrCode?.qrUrl,
    persistBook,
    handleResetComplete,
  ]);

  if (booksQuery.isPending) {
    return (
      <div className="flex-1 flex items-center justify-center p-8 text-sm text-muted-foreground">
        正在加载谱书设置…
      </div>
    );
  }

  if (!book || !source || !projectId) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-sm text-muted-foreground">
        <p>未找到该谱书，可能已被删除。</p>
        {projectId && (
          <Link
            to="/projects/$projectId/books"
            params={{ projectId }}
            className="text-primary hover:underline"
          >
            返回谱书列表
          </Link>
        )}
      </div>
    );
  }

  const backLink = (
    <Link
      to="/projects/$projectId/books"
      params={{ projectId }}
      search={{ book: book.id }}
      data-testid="book-settings-back-link"
      className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors shrink-0"
    >
      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
      <span>返回编排</span>
    </Link>
  );

  return (
    <BookStyleWorkbench
      source={source}
      canEdit={canWrite}
      externalSaveStatus={saveState.status}
      uploadAsset={uploadAsset}
      embeddedPanel={embeddedPanel}
      contextSection={contextSection}
      initialLayoutDialog={initialLayoutDialog}
      onLayoutDialogConsumed={onLayoutDialogConsumed}
      onPreviewFocus={onPreviewFocus}
      headerLeading={backLink}
      headerBadge={book.volumeNo || undefined}
      containerTestId="book-settings-page"
    />
  );
};

import { useImeInputProps } from '@/lib/ime';
import React, { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Info,
  Plus,
  Search,
  Settings,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import {
  useBookActions,
  useBooksQuery,
  useReorderBooksMutation,
} from '../queries';
import type { BookMetaInput, BookRecord } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';
import { BookCoverThumb } from './BookCoverThumb';

interface BookModalState {
  open: boolean;
  mode: 'create' | 'edit';
  book?: BookRecord | null;
}

const EMPTY_BOOKS: BookRecord[] = [];

export const BookListPanel: React.FC = () => {
  const { projectId: activeProjectId, project: activeProject, canWrite } =
    useActiveProject();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(activeProjectId);
  const { articleTree, articlesByKey } =
    useProjectArticlesSnapshot(activeProjectId);
  const { lineageTree, personsByChart, graphIndexByChart } =
    useProjectLineageSnapshot(activeProjectId, { includeDetails: false });

  const booksQuery = useBooksQuery(activeProjectId);
  const rawBooks = booksQuery.data ?? EMPTY_BOOKS;

  const books = useMemo(
    () => [...rawBooks].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)),
    [rawBooks],
  );

  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);

  const { createBook, updateBookMeta, duplicateBook, deleteBook } =
    useBookActions(activeProjectId);
  const reorderBooks = useReorderBooksMutation(activeProjectId);

  const [searchText, setSearchText] = useState('');
  const searchImeProps = useImeInputProps<HTMLInputElement>({
    value: searchText,
    onChange: (e) => setSearchText(e.target.value),
  });
  const [modalState, setModalState] = useState<BookModalState>({
    open: false,
    mode: 'create',
    book: null,
  });
  const [submittingModal, setSubmittingModal] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BookRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const booksById = useMemo(
    () => new Map(books.map((b) => [b.id, b])),
    [books],
  );

  const selectedId = selectedBookIdByProject[activeProjectId];
  const activeBookId =
    selectedId && booksById.has(selectedId)
      ? selectedId
      : (books[0]?.id ?? '');
  const activeBook = activeBookId ? booksById.get(activeBookId) ?? null : null;
  const activeIndex = activeBook
    ? books.findIndex((b) => b.id === activeBook.id)
    : -1;

  // 自动选中当前家族第一本谱书，确保主编排区有默认焦点。
  useEffect(() => {
    if (!activeProjectId || books.length === 0) return;
    if (!selectedId || !booksById.has(selectedId)) {
      selectBook(activeProjectId, books[0].id);
    }
  }, [activeProjectId, books, booksById, selectedId, selectBook]);

  const trimmedQuery = searchText.trim().toLowerCase();
  const filteredBooks = useMemo(() => {
    if (!trimmedQuery) return books;
    return books.filter((b) => {
      const hay = `${b.bookName} ${b.volumeNo || ''} ${b.hallName || ''}`.toLowerCase();
      return hay.includes(trimmedQuery);
    });
  }, [books, trimmedQuery]);

  const isOnBookSettingsRoute = /\/books\/[^/]+\/settings\/?$/.test(pathname);

  const openCreateModal = () => {
    if (!activeProjectId) return;
    setModalError(null);
    setModalState({
      open: true,
      mode: 'create',
      book: null,
    });
  };

  const openEditModal = (book: BookRecord) => {
    setModalError(null);
    setModalState({
      open: true,
      mode: 'edit',
      book,
    });
  };

  const openBookSettings = (book: BookRecord) => {
    if (!activeProjectId) return;
    selectBook(activeProjectId, book.id);
    void navigate({
      to: '/projects/$projectId/books/$bookId/settings',
      params: { projectId: activeProjectId, bookId: book.id },
    });
  };

  const handleSelectBookCard = (bookId: string) => {
    if (!activeProjectId) return;
    selectBook(activeProjectId, bookId);
    if (isOnBookSettingsRoute) {
      void navigate({
        to: '/projects/$projectId/books/$bookId/settings',
        params: { projectId: activeProjectId, bookId },
      });
    }
  };

  const handleModalSubmit = async (values: BookMetaInput) => {
    if (!activeProjectId) return;
    setSubmittingModal(true);
    setModalError(null);
    try {
      if (modalState.mode === 'create') {
        const assembled =
          values.autoAssemble !== false
            ? buildAutoAssembledBookSections({
                projectId: activeProjectId,
                articleTree,
                articlesByKey,
                lineageTree,
                personsByChart,
                graphIndexByChart,
              })
            : null;
        const createdId = await createBook(
          assembled && assembled.totalAdded > 0
            ? { ...values, sections: assembled.sections }
            : values,
        );
        if (createdId) {
          selectBook(activeProjectId, createdId);
          toast.success(
            assembled && assembled.totalAdded > 0
              ? `已新建谱书「${values.bookName}」，自动收入 ${assembled.addedArticlesCount} 篇谱文、${assembled.addedLineagesCount} 个谱系`
              : `已新建谱书「${values.bookName}」`,
          );
          if (isOnBookSettingsRoute) {
            void navigate({
              to: '/projects/$projectId/books',
              params: { projectId: activeProjectId },
              search: { book: createdId },
            });
          }
        }
      } else if (modalState.book) {
        await updateBookMeta(modalState.book.id, values);
        toast.success('已更新谱书基本信息');
      }
      setModalState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      const msg = errorMessage(err);
      setModalError(msg);
      toast.error(msg);
    } finally {
      setSubmittingModal(false);
    }
  };

  const handleMove = async (direction: 'up' | 'down') => {
    if (!activeBook || activeIndex < 0 || trimmedQuery) return;
    const targetIdx = direction === 'up' ? activeIndex - 1 : activeIndex + 1;
    if (targetIdx < 0 || targetIdx >= books.length) return;
    const nextOrder = books.map((b) => b.id);
    const [moved] = nextOrder.splice(activeIndex, 1);
    nextOrder.splice(targetIdx, 0, moved);
    try {
      await reorderBooks.mutateAsync(nextOrder);
    } catch (err) {
      toast.error(`调整顺序失败：${errorMessage(err)}`);
    }
  };

  const handleDuplicate = async () => {
    if (!activeBook) return;
    try {
      await duplicateBook(activeBook.id);
      toast.success(`已复制谱书「${activeBook.bookName}」`);
    } catch (err) {
      toast.error(`复制谱书失败：${errorMessage(err)}`);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const deletedId = deleteTarget.id;
      await deleteBook(deletedId);
      toast.success(`已删除谱书「${deleteTarget.bookName}」`);
      setDeleteTarget(null);
      if (isOnBookSettingsRoute && pathname.includes(`/books/${deletedId}/settings`)) {
        void navigate({
          to: '/projects/$projectId/books',
          params: { projectId: activeProjectId },
        });
      }
    } catch (err) {
      toast.error(`删除失败：${errorMessage(err)}`);
    } finally {
      setDeleting(false);
    }
  };

  const canMoveUp = !trimmedQuery && activeIndex > 0 && !reorderBooks.isPending;
  const canMoveDown =
    !trimmedQuery &&
    activeIndex >= 0 &&
    activeIndex < books.length - 1 &&
    !reorderBooks.isPending;

  return (
    <div className="flex flex-col h-full min-h-0 bg-card select-none">
      {/* 顶部图标工具条：新建 / 上移 / 下移 / 复制 / 删除 */}
      {canWrite && (
        <div className="px-2.5 h-10 border-b border-border flex items-center justify-between gap-1 shrink-0">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={openCreateModal}
              title="新建谱书"
              aria-label="新建谱书"
              data-testid="book-list-create-btn"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Plus size={15} />
            </button>
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => void handleMove('up')}
              title="上移"
              aria-label="上移谱书"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowUp size={14} />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => void handleMove('down')}
              title="下移"
              aria-label="下移谱书"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowDown size={14} />
            </button>
            <button
              type="button"
              disabled={!activeBook}
              onClick={() => void handleDuplicate()}
              title="复制谱书"
              aria-label="复制谱书"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Copy size={14} />
            </button>
            <button
              type="button"
              disabled={!activeBook}
              onClick={() => activeBook && setDeleteTarget(activeBook)}
              title="删除谱书"
              aria-label="删除谱书"
              className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-destructive/10 disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Trash2 size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 搜索框 */}
      <div className="px-2.5 py-2 border-b border-border/70 shrink-0">
        <div className="relative">
          <Search
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <input
            type="text"
            {...searchImeProps}
            placeholder="搜索谱书"
            aria-label="搜索谱书"
            className="w-full h-8 pl-7 pr-7 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/75 focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/15 transition-colors"
          />
          {searchText && (
            <button
              type="button"
              onClick={() => setSearchText('')}
              aria-label="清空搜索"
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {/* 封面卡片列表 */}
      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-2.5 space-y-2">
        {booksQuery.isPending && books.length === 0 ? (
          <div className="py-10 text-center text-[12px] text-muted-foreground">
            加载中…
          </div>
        ) : filteredBooks.length === 0 && trimmedQuery ? (
          <div className="py-8 text-center text-[12px] text-muted-foreground">
            未找到匹配「{searchText}」的谱书
          </div>
        ) : (
          filteredBooks.map((book) => {
            const isSelected = book.id === activeBookId;
            return (
              <div
                key={book.id}
                role="button"
                tabIndex={0}
                onClick={() => handleSelectBookCard(book.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelectBookCard(book.id);
                  }
                }}
                className={`group relative flex items-start gap-2.5 p-2 rounded-lg border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  isSelected
                    ? 'bg-[var(--surface-active)] border-primary/45 shadow-2xs'
                    : 'bg-background/60 border-border/75 hover:bg-[var(--surface-hover)] hover:border-border'
                }`}
              >
                <BookCoverThumb
                  book={book}
                  resolvedHall={activeProject?.hallName || ''}
                  size="sm"
                />
                <div className="flex-1 min-w-0 pr-12 pt-0.5">
                  <div
                    className={`text-[13px] font-medium leading-snug line-clamp-2 ${
                      isSelected ? 'text-primary' : 'text-foreground'
                    }`}
                    title={book.bookName}
                  >
                    {book.bookName}
                  </div>
                  {(book.volumeNo || book.hallName) && (
                    <div className="mt-1.5 space-y-0.5 text-[12px] text-muted-foreground">
                      {book.volumeNo && (
                        <div className="truncate">{book.volumeNo}</div>
                      )}
                      {book.hallName && (
                        <div className="truncate">{book.hallName}</div>
                      )}
                    </div>
                  )}
                </div>

                {/* 右上角对称双图标：谱书信息（轻量弹窗） / 谱书设置（独立设置页，ADR-0172） */}
                {canWrite && (
                  <div className="absolute top-1.5 right-1.5 z-10 flex items-center gap-0.5 transition-opacity duration-150 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 motion-reduce:transition-none">
                    <button
                      type="button"
                      data-testid="book-card-info-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEditModal(book);
                      }}
                      title="谱书信息"
                      aria-label={`修改「${book.bookName}」谱书信息`}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-background/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Info size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      data-testid="book-card-settings-btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        openBookSettings(book);
                      }}
                      title="谱书设置"
                      aria-label={`进入「${book.bookName}」谱书设置`}
                      className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-background/90 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Settings size={13} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* 底部快捷新建卡片 */}
        {canWrite && (
          <button
            type="button"
            onClick={openCreateModal}
            data-testid="book-list-bottom-create-btn"
            className="w-full py-2.5 rounded-lg border border-dashed border-border hover:border-primary/50 hover:bg-[var(--surface-hover)] text-[12px] font-medium text-muted-foreground hover:text-primary flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={13} />
            <span>新建谱书</span>
          </button>
        )}
      </div>

      {/* 底部数量统计 */}
      <div className="px-3 py-2 border-t border-border/70 text-[12px] text-muted-foreground flex items-center justify-between shrink-0 tabular-nums">
        <span>谱书数量</span>
        <span className="font-medium text-foreground">{books.length} 册</span>
      </div>

      {canWrite && (
        <>
          <BookBasicInfoModal
            open={modalState.open}
            mode={modalState.mode}
            book={modalState.book}
            familyName={activeProject?.name ?? ''}
            familyHallName={activeProject?.hallName ?? ''}
            familyJunwang={activeProject?.junwang ?? ''}
            familyLayout={familyLayoutRecord?.layoutConfig}
            existingBookCount={books.length}
            submitting={submittingModal}
            error={modalError}
            onClose={() => {
              if (!submittingModal) {
                setModalState((prev) => ({ ...prev, open: false }));
              }
            }}
            onSubmit={handleModalSubmit}
          />

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title={`删除谱书「${deleteTarget?.bookName ?? ''}」`}
            description="删除谱书只会移除编排目录与发行快照，不会影响家族内的原始谱系人物和谱文。"
            confirmLabel="确认删除"
            danger
            pending={deleting}
            onConfirm={() => void handleConfirmDelete()}
            onCancel={() => {
              if (!deleting) setDeleteTarget(null);
            }}
          />
        </>
      )}
    </div>
  );
};

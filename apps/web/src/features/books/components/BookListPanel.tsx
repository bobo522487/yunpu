import { useImeInputProps } from '@/lib/ime';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Copy,
  FilePlus,
  FolderPlus,
  GitFork,
  LayoutGrid,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import { useProjectArticlesSnapshot } from '../../articles/queries';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { useProjectLineageSnapshot } from '../../lineage/queries';
import { createEmptyBookSections } from '@yunpu/shared';
import { buildAutoAssembledBookSections } from '../domain/bookAutoAssemble';
import {
  useBookActions,
  useBooksQuery,
  useReorderBooksMutation,
} from '../queries';
import { useBookSidebarSlotStore } from '../store/useBookSidebarSlotStore';
import type { BookMetaInput, BookRecord } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';

interface BookModalState {
  open: boolean;
  mode: 'create' | 'edit';
  book?: BookRecord | null;
}

const EMPTY_BOOKS: BookRecord[] = [];

/**
 * NocoDB Classic Apps 风格「谱书 → 文件夹 → 页面」统一左侧树（ADR-0200）：
 * - 一级节点为谱书（卷一/卷二），默认手风琴展开当前激活谱书；
 * - 未发布或存在未发布更改时在谱书右侧显示蓝色圆点；
 * - 当前展开谱书下方提供 Portal 槽位，由 BookWorkspace 直接投射多级「文件夹（段/章节）→ 页面」树。
 */
export const BookListPanel: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    canWrite,
  } = useActiveProject();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (loc) => loc.pathname });
  const { data: familyLayoutRecord } =
    useFamilyLayoutConfigQuery(activeProjectId);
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

  const setPortalHost = useBookSidebarSlotStore((s) => s.setPortalHost);
  const statusByBookId = useBookSidebarSlotStore((s) => s.statusByBookId);
  const dispatchBookAction = useBookSidebarSlotStore(
    (s) => s.dispatchBookAction,
  );

  const { createBook, updateBookMeta, duplicateBook, deleteBook } =
    useBookActions(activeProjectId);
  const reorderBooks = useReorderBooksMutation(activeProjectId);

  const [searchText, setSearchText] = useState('');
  const searchImeProps = useImeInputProps<HTMLInputElement>({
    value: searchText,
    onChange: (e) => setSearchText(e.target.value),
  });
  const [activeBookCollapsed, setActiveBookCollapsed] = useState(false);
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

  // 自动选中当前家族第一本谱书，确保主编排区有默认焦点。
  useEffect(() => {
    if (!activeProjectId || books.length === 0) return;
    if (!selectedId || !booksById.has(selectedId)) {
      selectBook(activeProjectId, books[0].id);
    }
  }, [activeProjectId, books, booksById, selectedId, selectBook]);

  // 切换激活谱书时默认展开该谱书的页面树
  useEffect(() => {
    setActiveBookCollapsed(false);
  }, [activeBookId]);

  // 卸载时清理 Portal 槽位
  useEffect(() => {
    return () => {
      setPortalHost(null, null);
    };
  }, [setPortalHost]);

  const handlePortalHostRef = useCallback(
    (el: HTMLDivElement | null) => {
      setPortalHost(el ? activeBookId : null, el);
    },
    [activeBookId, setPortalHost],
  );

  const trimmedQuery = searchText.trim().toLowerCase();
  const filteredBooks = useMemo(() => {
    if (!trimmedQuery) return books;
    return books.filter((b) => {
      const hay =
        `${b.bookName} ${b.volumeNo || ''} ${b.hallName || ''}`.toLowerCase();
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

  const openEditMetaModal = (book: BookRecord) => {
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
      to: '/projects/$projectId/books',
      params: { projectId: activeProjectId },
      search: { book: book.id, mode: 'edit', target: 'global' },
    });
  };

  const handleSelectBookRow = (bookId: string) => {
    if (!activeProjectId) return;
    if (bookId === activeBookId) {
      setActiveBookCollapsed((prev) => !prev);
      return;
    }
    selectBook(activeProjectId, bookId);
    setActiveBookCollapsed(false);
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
          values.autoAssemble === true
            ? buildAutoAssembledBookSections({
                projectId: activeProjectId,
                articleTree,
                articlesByKey,
                lineageTree,
                personsByChart,
                graphIndexByChart,
              })
            : null;
        const blankSections = createEmptyBookSections({
          enabledFixedPages: [],
        });
        const createdId = await createBook(
          assembled && assembled.totalAdded > 0
            ? { ...values, sections: assembled.sections }
            : { ...values, sections: blankSections },
        );
        if (createdId) {
          selectBook(activeProjectId, createdId);
          toast.success(
            assembled && assembled.totalAdded > 0
              ? `已新建谱书「${values.bookName}」，自动收入 ${assembled.addedArticlesCount} 篇谱文、${assembled.addedLineagesCount} 个世系`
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

  const handleMoveBook = async (
    book: BookRecord,
    direction: 'up' | 'down',
  ) => {
    const idx = books.findIndex((b) => b.id === book.id);
    if (idx < 0 || trimmedQuery) return;
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= books.length) return;
    const nextOrder = books.map((b) => b.id);
    const [moved] = nextOrder.splice(idx, 1);
    nextOrder.splice(targetIdx, 0, moved);
    try {
      await reorderBooks.mutateAsync(nextOrder);
    } catch (err) {
      toast.error(`调整顺序失败：${errorMessage(err)}`);
    }
  };

  const handleDuplicateBook = async (book: BookRecord) => {
    try {
      await duplicateBook(book.id);
      toast.success(`已复制谱书「${book.bookName}」`);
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
      if (
        isOnBookSettingsRoute &&
        pathname.includes(`/books/${deletedId}/settings`)
      ) {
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

  return (
    <div
      data-testid="book-app-tree-sidebar"
      className="flex h-full min-h-0 flex-col bg-sidebar select-none"
    >
      {/* 顶部新建谱书主入口（对齐 NocoDB "+ New classic app"） */}
      {canWrite && (
        <div className="shrink-0 px-2.5 pt-2.5 pb-1.5">
          <button
            type="button"
            onClick={openCreateModal}
            data-testid="book-list-create-btn"
            className="yp-touch-target flex h-8 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-primary/25 bg-primary/8 px-2.5 text-[12px] font-medium text-primary transition-colors hover:bg-primary/14 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Plus size={14} aria-hidden="true" />
            <span>新建谱书</span>
          </button>
        </div>
      )}

      {/* 多卷时提供轻量搜索框 */}
      {books.length > 2 && (
        <div className="shrink-0 px-2.5 pb-2">
          <div className="relative">
            <Search
              size={13}
              className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
            />
            <input
              type="text"
              {...searchImeProps}
              placeholder="筛选谱书…"
              aria-label="筛选谱书"
              className="h-7 w-full rounded-md border border-border/80 bg-background pl-7 pr-7 text-[12px] text-foreground placeholder:text-muted-foreground/75 transition-colors focus:border-primary/60 focus:outline-none focus:ring-2 focus:ring-primary/15"
            />
            {searchText && (
              <button
                type="button"
                onClick={() => setSearchText('')}
                aria-label="清空搜索"
                className="absolute top-1/2 right-2 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* NocoDB 风格多级树：谱书 → 文件夹（段/章节）→ 页面 */}
      <div className="min-h-0 flex-1 overflow-y-auto px-1.5 py-1 space-y-1">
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
            const isExpanded = isSelected && !activeBookCollapsed;
            const bookIndex = books.findIndex((b) => b.id === book.id);
            const canMoveUp =
              !trimmedQuery && bookIndex > 0 && !reorderBooks.isPending;
            const canMoveDown =
              !trimmedQuery &&
              bookIndex >= 0 &&
              bookIndex < books.length - 1 &&
              !reorderBooks.isPending;
            const status = statusByBookId[book.id];
            const showBlueDot = status ? status.isDraftOrOutdated : false;
            const label = book.volumeNo
              ? `${book.bookName} · ${book.volumeNo}`
              : book.bookName;

            return (
              <div key={book.id} className="space-y-0.5">
                {/* 一级节点：谱书（对应 NocoDB App） */}
                <div
                  data-testid={`book-card-${book.id}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSelectBookRow(book.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleSelectBookRow(book.id);
                    }
                  }}
                  className={`group relative flex h-8 cursor-pointer items-center gap-1 rounded-md px-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? 'bg-[var(--surface-active)] text-foreground font-semibold'
                      : 'text-foreground/85 hover:bg-[var(--surface-hover)] hover:text-foreground'
                  }`}
                >
                  <span className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground">
                    {isExpanded ? (
                      <ChevronDown size={13} aria-hidden="true" />
                    ) : (
                      <ChevronRight size={13} aria-hidden="true" />
                    )}
                  </span>
                  <BookOpen
                    size={14}
                    className={`shrink-0 ${
                      isSelected ? 'text-primary' : 'text-muted-foreground'
                    }`}
                    aria-hidden="true"
                  />
                  <span
                    className="min-w-0 flex-1 truncate text-[13px]"
                    title={label}
                  >
                    {label}
                  </span>

                  {/* 未发布 / 有未发布更改蓝色圆点 */}
                  {showBlueDot && (
                    <span
                      data-testid={`book-draft-dot-${book.id}`}
                      title={
                        status?.publishedSeq
                          ? '有未发布更改'
                          : '草稿（尚未发布到小程序）'
                      }
                      className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary"
                    />
                  )}

                  {/* 悬停快捷操作：... 更多菜单 + 新增内容 */}
                  {canWrite && (
                    <div
                      className="flex shrink-0 items-center gap-0.5 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100 [@media(hover:hover)]:group-focus-within:opacity-100 transition-opacity"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <button
                            type="button"
                            aria-label={`更多操作：${book.bookName}`}
                            title="谱书操作"
                            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background/80 hover:text-foreground"
                          >
                            <MoreHorizontal size={13} aria-hidden="true" />
                          </button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-44">
                          <DropdownMenuItem
                            onSelect={() => openEditMetaModal(book)}
                            className="gap-2 text-[12px]"
                          >
                            <Pencil size={13} aria-hidden="true" />
                            <span>重命名 / 卷信息</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            data-testid="book-card-settings-btn"
                            onSelect={() => openBookSettings(book)}
                            className="gap-2 text-[12px]"
                          >
                            <Settings size={13} aria-hidden="true" />
                            <span>全书设置</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onSelect={() => void handleDuplicateBook(book)}
                            className="gap-2 text-[12px]"
                          >
                            <Copy size={13} aria-hidden="true" />
                            <span>复制谱书</span>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            disabled={!canMoveUp}
                            onSelect={() => void handleMoveBook(book, 'up')}
                            className="gap-2 text-[12px]"
                          >
                            <ArrowUp size={13} aria-hidden="true" />
                            <span>上移</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={!canMoveDown}
                            onSelect={() => void handleMoveBook(book, 'down')}
                            className="gap-2 text-[12px]"
                          >
                            <ArrowDown size={13} aria-hidden="true" />
                            <span>下移</span>
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            disabled={!status?.publishedSeq}
                            onSelect={() => {
                              selectBook(activeProjectId, book.id);
                              dispatchBookAction(book.id, 'unpublish');
                            }}
                            className="gap-2 text-[12px]"
                          >
                            <Unlink size={13} aria-hidden="true" />
                            <span>取消发布（小程序下线）</span>
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            variant="destructive"
                            onSelect={() => setDeleteTarget(book)}
                            className="gap-2 text-[12px]"
                          >
                            <Trash2 size={13} aria-hidden="true" />
                            <span>删除谱书</span>
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>

                      {isSelected && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <button
                              type="button"
                              aria-label={`向「${book.bookName}」添加内容`}
                              title="添加页面或文件夹"
                              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-background/80 hover:text-primary"
                            >
                              <Plus size={13} aria-hidden="true" />
                            </button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="start" className="w-44">
                            <DropdownMenuItem
                              onSelect={() => {
                                setActiveBookCollapsed(false);
                                dispatchBookAction(book.id, 'add_article');
                              }}
                              className="gap-2 text-[12px]"
                            >
                              <FilePlus size={13} aria-hidden="true" />
                              <span>添加谱文页面</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                setActiveBookCollapsed(false);
                                dispatchBookAction(book.id, 'add_lineage');
                              }}
                              className="gap-2 text-[12px]"
                            >
                              <GitFork size={13} aria-hidden="true" />
                              <span>添加世系页面</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              data-testid="book-sidebar-add-canvas-page-btn"
                              onSelect={() => {
                                setActiveBookCollapsed(false);
                                dispatchBookAction(book.id, 'add_canvas_page');
                              }}
                              className="gap-2 text-[12px]"
                            >
                              <LayoutGrid size={13} aria-hidden="true" />
                              <span>新建组件页（自由拼装）</span>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => {
                                setActiveBookCollapsed(false);
                                dispatchBookAction(book.id, 'add_folder');
                              }}
                              className="gap-2 text-[12px]"
                            >
                              <FolderPlus size={13} aria-hidden="true" />
                              <span>新建文件夹（章节）</span>
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              onSelect={() => {
                                setActiveBookCollapsed(false);
                                dispatchBookAction(book.id, 'sync_all');
                              }}
                              className="gap-2 text-[12px]"
                            >
                              <RefreshCw size={13} aria-hidden="true" />
                              <span>同步全族内容</span>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </div>
                  )}
                </div>

                {/* 二/三级节点槽位：由 BookWorkspace 投射扁平「文件夹 → 页面」多级树 */}
                {isExpanded && (
                  <div
                    ref={handlePortalHostRef}
                    data-testid="book-tree-pages-slot"
                    className="ml-2.5 border-l border-border/65 pl-1.5 pb-1"
                  />
                )}
              </div>
            );
          })
        )}
      </div>

      {/* 底部极简数量统计 */}
      <div className="flex shrink-0 items-center justify-between border-t border-border/70 px-3 py-2 text-[12px] text-muted-foreground tabular-nums">
        <span>谱书</span>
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
            description="删除谱书只会移除编排目录与发行快照，不会影响家族内的原始世系人物和谱文。"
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

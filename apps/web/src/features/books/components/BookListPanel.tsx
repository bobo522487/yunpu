import React, { useEffect, useMemo, useState } from 'react';
import { BookOpen, Folder, FolderOpen, FolderPlus, Plus } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { FolderDto } from '@yunpu/shared';
import { Tree } from '../../../components/common/Tree/Tree';
import {
  diffTreeCollapseState,
  diffTreeDirectoryMoves,
} from '../../../components/common/Tree/treePersistence';
import type {
  FlattenedItem,
  TreeItem,
} from '../../../components/common/Tree/types';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import {
  createFolderRequest,
  deleteFolderRequest,
  updateFolderRequest,
} from '../../lineage/api';
import { updateBookRequest } from '../api';
import {
  invalidateBooksList,
  useBookActions,
  useBooksDirectoryQuery,
} from '../queries';
import type { BookMetaInput, BookRecord } from '../types';
import { BookMetaModal } from './BookMetaModal';

interface BookModalState {
  open: boolean;
  mode: 'create' | 'edit';
  parentId?: string;
  bookId?: string;
  initialValue?: Partial<BookMetaInput>;
}

const EMPTY_COLLAPSED: Record<string, boolean> = {};
const EMPTY_BOOKS: BookRecord[] = [];
const EMPTY_FOLDERS: FolderDto[] = [];

function nextDefaultBookFolderName(folders: FolderDto[]): string {
  const existing = new Set(folders.map((f) => f.name));
  if (!existing.has('新建分组')) return '新建分组';
  for (let i = 2; i < 1000; i += 1) {
    const candidate = `新建分组 ${i}`;
    if (!existing.has(candidate)) return candidate;
  }
  return `新建分组 ${Date.now()}`;
}

function buildBookTree(
  folders: FolderDto[],
  books: BookRecord[],
  collapsedMap: Record<string, boolean>,
): TreeItem[] {
  const sortedFolders = [...folders].sort((a, b) => a.seq - b.seq);
  const sortedBooks = [...books].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0));

  const booksByFolder = new Map<string, BookRecord[]>();
  const rootBooks: BookRecord[] = [];
  const folderIds = new Set(sortedFolders.map((f) => f.id));

  for (const book of sortedBooks) {
    if (book.folderId && folderIds.has(book.folderId)) {
      const list = booksByFolder.get(book.folderId) ?? [];
      list.push(book);
      booksByFolder.set(book.folderId, list);
    } else {
      rootBooks.push(book);
    }
  }

  const toBookNode = (book: BookRecord): TreeItem => ({
    id: book.id,
    type: 'book',
    data: { name: book.bookName },
    children: [],
  });

  const folderNodes: TreeItem[] = sortedFolders.map((folder) => ({
    id: folder.id,
    type: 'folder',
    collapsed: Boolean(collapsedMap[folder.id]),
    data: { name: folder.name },
    children: (booksByFolder.get(folder.id) ?? []).map(toBookNode),
  }));

  return [...folderNodes, ...rootBooks.map(toBookNode)];
}

export const BookListPanel: React.FC = () => {
  const queryClient = useQueryClient();
  const { projectId: activeProjectId, project: activeProject } =
    useActiveProject();

  const directoryQuery = useBooksDirectoryQuery(activeProjectId);
  const books = directoryQuery.data?.books ?? EMPTY_BOOKS;
  const folders = directoryQuery.data?.folders ?? EMPTY_FOLDERS;

  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const collapsedFolders = useBookStore(
    (s) => s.collapsedFoldersByProject[activeProjectId] ?? EMPTY_COLLAPSED,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const setFolderCollapsed = useBookStore((s) => s.setFolderCollapsed);
  const setCollapsedFolders = useBookStore((s) => s.setCollapsedFolders);

  const { createBook, updateBookMeta, duplicateBook, deleteBook } =
    useBookActions(activeProjectId);

  const [actionError, setActionError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<BookModalState>({
    open: false,
    mode: 'create',
  });
  const [deleteTarget, setDeleteTarget] = useState<{
    kind: 'book' | 'folder';
    id: string;
    name: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const booksById = useMemo(
    () => new Map(books.map((b) => [b.id, b])),
    [books],
  );
  const foldersById = useMemo(
    () => new Map(folders.map((f) => [f.id, f])),
    [folders],
  );

  const treeItems = useMemo(
    () => buildBookTree(folders, books, collapsedFolders),
    [folders, books, collapsedFolders],
  );

  const selectedId = selectedBookIdByProject[activeProjectId];
  const activeBookId =
    selectedId && booksById.has(selectedId)
      ? selectedId
      : (books[0]?.id ?? '');

  // 自动选中当前家族第一本谱书，确保右侧编辑区有默认焦点。
  useEffect(() => {
    if (!activeProjectId || books.length === 0) return;
    if (!selectedId || !booksById.has(selectedId)) {
      selectBook(activeProjectId, books[0].id);
    }
  }, [activeProjectId, books, booksById, selectedId, selectBook]);

  const handleSelect = (item: FlattenedItem) => {
    const id = String(item.id);
    if (item.type === 'folder') {
      setFolderCollapsed(activeProjectId, id, !item.collapsed);
      return;
    }
    selectBook(activeProjectId, id);
  };

  const handleAddFolder = async () => {
    if (!activeProjectId) return;
    setActionError(null);
    try {
      await createFolderRequest(activeProjectId, {
        name: nextDefaultBookFolderName(folders),
        kind: 'book',
        seq: folders.length,
      });
      await invalidateBooksList(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const openCreateModal = (parentId?: string) => {
    const baseName = activeProject?.name
      ? `${activeProject.name}宗谱`
      : '族谱卷一';
    const nextVolumeNo = `第${books.length + 1}卷`;
    setModalState({
      open: true,
      mode: 'create',
      parentId,
      initialValue: {
        bookName: baseName,
        headerName: baseName,
        hallName: activeProject?.hallName || '',
        volumeNo: nextVolumeNo,
        editor: activeProject?.hallName
          ? `${activeProject.hallName}编委会`
          : '家族编委会',
        compilationDate: new Date().toISOString().slice(0, 10),
      },
    });
  };

  const openEditModal = (bookId: string) => {
    const book = booksById.get(bookId);
    if (!book) return;
    setModalState({
      open: true,
      mode: 'edit',
      bookId: book.id,
      initialValue: {
        bookName: book.bookName,
        headerName: book.headerName,
        hallName: book.hallName,
        volumeNo: book.volumeNo,
        editor: book.editor,
        compilationDate: book.compilationDate,
      },
    });
  };

  const handleModalSubmit = async (values: BookMetaInput) => {
    setActionError(null);
    try {
      if (modalState.mode === 'create') {
        await createBook(values, modalState.parentId ?? null);
      } else if (modalState.bookId) {
        await updateBookMeta(modalState.bookId, values);
      }
      setModalState((prev) => ({ ...prev, open: false }));
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleRenameNode = async (id: string, name: string) => {
    const clean = name.trim();
    if (!clean || !activeProjectId) return;
    setActionError(null);
    try {
      if (foldersById.has(id)) {
        await updateFolderRequest(activeProjectId, id, { name: clean });
        await invalidateBooksList(queryClient, activeProjectId);
        return;
      }
      const book = booksById.get(id);
      if (!book) return;
      await updateBookRequest(activeProjectId, id, {
        bookName: clean,
        version: book.version ?? 1,
      });
      await invalidateBooksList(queryClient, activeProjectId);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  const handleRequestRemove = (id: string) => {
    const folder = foldersById.get(id);
    if (folder) {
      setDeleteTarget({ kind: 'folder', id: folder.id, name: folder.name });
      return;
    }
    const book = booksById.get(id);
    if (book) {
      setDeleteTarget({ kind: 'book', id: book.id, name: book.bookName });
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !activeProjectId) return;
    setDeleting(true);
    setActionError(null);
    try {
      if (deleteTarget.kind === 'folder') {
        await deleteFolderRequest(activeProjectId, deleteTarget.id);
        await invalidateBooksList(queryClient, activeProjectId);
        toast.success(`已删除分组「${deleteTarget.name}」`);
      } else {
        await deleteBook(deleteTarget.id);
        toast.success(`已删除谱书「${deleteTarget.name}」`);
      }
      setDeleteTarget(null);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setDeleting(false);
    }
  };

  const handleTreeChange = async (nextItems: TreeItem[]) => {
    if (!activeProjectId) return;

    const { changed: collapseChanged, nextCollapsed } = diffTreeCollapseState(
      nextItems,
      collapsedFolders,
    );
    if (collapseChanged) {
      setCollapsedFolders(activeProjectId, nextCollapsed);
    }

    const bookLeafMetaById = new Map(
      books.map((b) => [
        b.id,
        {
          id: b.id,
          folderId: b.folderId ?? null,
          seq: b.seq ?? 0,
          version: b.version ?? 1,
        },
      ]),
    );
    const { folderSeqUpdates, leafMoveUpdates } = diffTreeDirectoryMoves(
      nextItems,
      foldersById,
      bookLeafMetaById,
    );

    const updates: Promise<unknown>[] = [
      ...folderSeqUpdates.map((u) =>
        updateFolderRequest(activeProjectId, u.id, { seq: u.seq }),
      ),
      ...leafMoveUpdates.map((u) =>
        updateBookRequest(activeProjectId, u.id, {
          folderId: u.folderId,
          seq: u.seq,
          version: u.version,
        }),
      ),
    ];

    if (updates.length > 0) {
      setActionError(null);
      try {
        await Promise.all(updates);
        await invalidateBooksList(queryClient, activeProjectId);
      } catch (err) {
        setActionError(errorMessage(err));
        await invalidateBooksList(queryClient, activeProjectId);
      }
    }
  };

  const renderIcon = (item: FlattenedItem) => {
    if (item.type === 'folder') {
      return item.collapsed ? (
        <Folder size={15} className="text-primary/85" />
      ) : (
        <FolderOpen size={15} className="text-primary/85" />
      );
    }
    return <BookOpen size={14} className="text-primary/80" />;
  };

  return (
    <>
      <div
        className="flex-1 min-h-0 flex flex-col overflow-hidden select-none"
        data-testid="book-list-panel"
      >
        <div className="px-3 pt-2.5 pb-1.5 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[12px] font-semibold text-muted-foreground">
            谱书目录
          </span>
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => void handleAddFolder()}
              title="新建分组"
              aria-label="新建分组"
              className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              <FolderPlus size={13} />
            </button>
            <button
              type="button"
              onClick={() => openCreateModal()}
              title="新建谱书"
              aria-label="新建谱书"
              className="w-6 h-6 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer"
            >
              <Plus size={14} />
            </button>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mx-3 mb-2 rounded-md border border-destructive/40 bg-destructive/10 px-2.5 py-1.5 text-[11px] text-destructive"
          >
            {actionError}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-1.5 pb-3">
          {directoryQuery.isPending && treeItems.length === 0 ? (
            <div className="px-3 py-6 text-center text-[12px] text-muted-foreground">
              正在加载谱书目录...
            </div>
          ) : treeItems.length === 0 ? (
            <div className="px-2.5 py-6 text-center space-y-2.5">
              <p className="text-[12px] text-muted-foreground">暂无谱书</p>
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="w-full h-7 rounded-md bg-primary text-primary-foreground text-[12px] font-medium hover:bg-primary/90 transition-colors cursor-pointer"
              >
                新建谱书
              </button>
            </div>
          ) : (
            <Tree
              items={treeItems}
              onItemsChange={(next) => void handleTreeChange(next)}
              activeId={activeBookId}
              onSelect={handleSelect}
              onEdit={openEditModal}
              editLabel="编辑属性"
              canEdit={(item) => item.type === 'book'}
              onRename={(id, name) => void handleRenameNode(id, name)}
              onRemove={handleRequestRemove}
              onAdd={(id) => openCreateModal(id)}
              onDuplicate={(id) => {
                if (!booksById.has(id)) return;
                setActionError(null);
                void duplicateBook(id).catch((err) =>
                  setActionError(errorMessage(err)),
                );
              }}
              renderIcon={renderIcon}
              collapsible
              removable
              indicator
              canHaveChildren={(item) => item.type === 'folder'}
              validateParent={(item, parentId) => {
                if (item.type === 'folder') {
                  return parentId === null;
                }
                return parentId === null || foldersById.has(String(parentId));
              }}
            />
          )}
        </div>
      </div>

      <BookMetaModal
        open={modalState.open}
        mode={modalState.mode}
        initialValue={modalState.initialValue}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={(values) => void handleModalSubmit(values)}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTarget?.kind === 'folder' ? '删除分组' : '删除谱书'}
        description={
          deleteTarget?.kind === 'folder'
            ? `删除分组「${deleteTarget.name}」后，分组内的谱书将自动移回根目录，不会被删除。`
            : `删除谱书「${deleteTarget?.name ?? ''}」及其已生成的成书版本后无法恢复，确定继续？`
        }
        confirmLabel="确认删除"
        danger
        pending={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </>
  );
};

import React, { useEffect, useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { toast } from 'sonner';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  GripVertical,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import {
  useBookActions,
  useBooksQuery,
  useReorderBooksMutation,
} from '../queries';
import type { BookMetaInput, BookRecord } from '../types';
import { BookCoverThumb } from './BookCoverThumb';
import { BookMetaModal } from './BookMetaModal';

interface BookModalState {
  open: boolean;
  mode: 'create' | 'edit';
  bookId?: string;
  initialValue?: Partial<BookMetaInput>;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function')
      return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  return reduced;
}

interface SortableBookCardProps {
  book: BookRecord;
  isActive: boolean;
  isFirst: boolean;
  isLast: boolean;
  reducedMotion: boolean;
  onSelect: () => void;
  onMove: (direction: -1 | 1) => void;
  onEdit: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
}

const SortableBookCard: React.FC<SortableBookCardProps> = ({
  book,
  isActive,
  isFirst,
  isLast,
  reducedMotion,
  onSelect,
  onMove,
  onEdit,
  onDuplicate,
  onDelete,
}) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: book.id });

  const metaParts = [book.hallName, book.compilationDate].filter(Boolean);

  return (
    <div
      ref={setNodeRef}
      data-testid={`book-card-${book.id}`}
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      }}
      style={{
        transform: CSS.Transform.toString(transform),
        transition: reducedMotion ? undefined : transition,
        opacity: isDragging ? 0.6 : undefined,
      }}
      className={`group rounded-xl border p-2.5 transition-all cursor-pointer select-none ${
        isActive
          ? 'border-primary/60 bg-primary/[0.06] dark:bg-primary/15 shadow-xs'
          : 'border-border bg-card hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]'
      }`}
    >
      <div className="flex items-start gap-2.5">
        <button
          type="button"
          data-testid={`book-drag-handle-${book.id}`}
          aria-label={`拖动排序《${book.bookName}》`}
          title="拖动排序"
          {...attributes}
          {...listeners}
          onClick={(e) => e.stopPropagation()}
          className="touch-none p-1 mt-0.5 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-grab active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <GripVertical size={14} />
        </button>

        <BookCoverThumb
          bookName={book.bookName}
          volumeNo={book.volumeNo}
          bindingStyle={book.layoutConfig.bindingStyle}
          size="sm"
        />

        <div className="flex-1 min-w-0 flex flex-col justify-between min-h-[70px]">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-1.5">
              <h4
                className={`text-[13px] font-semibold truncate ${
                  isActive ? 'text-primary' : 'text-foreground'
                }`}
              >
                {book.bookName}
              </h4>
            </div>
            <div className="mt-1 space-y-0.5 text-[11px] text-muted-foreground tabular-nums">
              {book.volumeNo && (
                <div className="truncate">{book.volumeNo}</div>
              )}
              {metaParts.length > 0 && (
                <div className="truncate">{metaParts.join(' · ')}</div>
              )}
            </div>
          </div>

          {/* Card Actions */}
          <div
            className="flex items-center justify-end gap-0.5 pt-1.5 mt-1 border-t border-border/50"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              disabled={isFirst}
              aria-label="上移"
              title="上移"
              onClick={() => onMove(-1)}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ArrowUp size={13} />
            </button>
            <button
              type="button"
              disabled={isLast}
              aria-label="下移"
              title="下移"
              onClick={() => onMove(1)}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <ArrowDown size={13} />
            </button>
            <button
              type="button"
              aria-label="修改"
              title="修改"
              onClick={onEdit}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <Pencil size={13} />
            </button>
            <button
              type="button"
              aria-label="复制"
              title="复制"
              onClick={onDuplicate}
              className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <Copy size={13} />
            </button>
            <button
              type="button"
              aria-label="删除"
              title="删除"
              onClick={onDelete}
              className="p-1 rounded text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors cursor-pointer"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const BookListPanel: React.FC = () => {
  const {
    projectId: activeProjectId,
    project: activeProject,
    surname: projectSurname,
  } = useActiveProject();

  const { data: books = [] } = useBooksQuery(activeProjectId);
  const selectedBookIdByProject = useBookStore(
    (s) => s.selectedBookIdByProject,
  );
  const selectBook = useBookStore((s) => s.selectBook);
  const {
    createBook,
    updateBookMeta,
    duplicateBook,
    deleteBook,
    moveBook,
  } = useBookActions(activeProjectId);
  const reorderBooks = useReorderBooksMutation(activeProjectId);
  const reducedMotion = usePrefersReducedMotion();

  const [modalState, setModalState] = useState<BookModalState>({
    open: false,
    mode: 'create',
  });
  const [deleteTarget, setDeleteTarget] = useState<BookRecord | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const selectedBookId =
    selectedBookIdByProject[activeProjectId] || books[0]?.id || '';

  const bookLabel = (id: string | null) => {
    const book = books.find((b) => b.id === id);
    return book ? `《${book.bookName}》` : '该谱书';
  };

  const announcements = useMemo<Announcements>(
    () => ({
      onDragStart({ active }) {
        setActiveId(String(active.id));
        return `已开始拖动${bookLabel(String(active.id))}，可使用方向键移动，空格放下。`;
      },
      onDragOver({ active, over }) {
        return over
          ? `${bookLabel(String(active.id))}已移动到${bookLabel(String(over.id))}的位置。`
          : `${bookLabel(String(active.id))}未移动到任何其他谱书位置。`;
      },
      onDragEnd({ active, over }) {
        setActiveId(null);
        return over
          ? `${bookLabel(String(active.id))}排序完成，已放到${bookLabel(String(over.id))}的位置。`
          : `${bookLabel(String(active.id))}排序结束，位置未改变。`;
      },
      onDragCancel() {
        setActiveId(null);
        return '已取消拖拽排序，谱书位置未改变。';
      },
    }),
    // bookLabel closes over the live books list; events read the latest render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [books],
  );

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    setActiveId(null);
    if (!over || !activeProjectId || active.id === over.id) return;
    const oldIndex = books.findIndex((b) => b.id === active.id);
    const newIndex = books.findIndex((b) => b.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    const nextIds = arrayMove(books, oldIndex, newIndex).map((b) => b.id);
    reorderBooks.mutate(nextIds, {
      onError: (err) =>
        toast.error(`调整顺序失败：${errorMessage(err)}`),
    });
  };

  const activeBook = books.find((b) => b.id === activeId);

  const openCreateModal = () => {
    const familyLabel = activeProject?.name || '本族';
    setModalState({
      open: true,
      mode: 'create',
      initialValue: {
        bookName: familyLabel.includes('谱')
          ? familyLabel
          : `${familyLabel}族谱`,
        headerName: projectSurname ? `${projectSurname}氏宗谱` : familyLabel,
        hallName:
          activeProject?.hallName ||
          (projectSurname ? `${projectSurname}氏宗堂` : ''),
        volumeNo: `卷${books.length + 1}`,
        editor: activeProject?.hallName
          ? `${activeProject.hallName}编委会`
          : '家族编委会',
        compilationDate: new Date().toISOString().slice(0, 10),
      },
    });
  };

  const openEditModal = (book: BookRecord) => {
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

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
      {/* Sub-header: active family hint + quick create */}
      <div className="px-3 py-2.5 border-b border-border flex items-center justify-between gap-2 shrink-0 bg-[var(--surface-subtle)]">
        <p className="text-[12px] text-muted-foreground truncate">
          当前家族 ·{' '}
          <span className="font-medium text-foreground">
            {activeProject?.name || '未命名家族'}
          </span>
        </p>
        <button
          type="button"
          onClick={openCreateModal}
          title="新建谱书"
          className="inline-flex items-center gap-1 h-6 px-2 rounded-md text-[12px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus size={14} />
          <span>新建</span>
        </button>
      </div>

      {/* Book List */}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        accessibility={{ announcements }}
        onDragEnd={handleDragEnd}
      >
        <div
          aria-label="谱书列表"
          className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5"
        >
          <SortableContext
            items={books.map((b) => b.id)}
            strategy={verticalListSortingStrategy}
          >
            {books.map((book, idx) => (
              <SortableBookCard
                key={book.id}
                book={book}
                isActive={book.id === selectedBookId}
                isFirst={idx === 0}
                isLast={idx === books.length - 1}
                reducedMotion={reducedMotion}
                onSelect={() => selectBook(activeProjectId, book.id)}
                onMove={(direction) => {
                  void moveBook(book.id, direction).catch((err) =>
                    toast.error(`调整顺序失败：${errorMessage(err)}`),
                  );
                }}
                onEdit={() => openEditModal(book)}
                onDuplicate={() => {
                  void duplicateBook(book.id).catch((err) =>
                    toast.error(`复制谱书失败：${errorMessage(err)}`),
                  );
                }}
                onDelete={() => setDeleteTarget(book)}
              />
            ))}
          </SortableContext>

          {/* Dashed Bottom Create Book Card */}
          <button
            type="button"
            onClick={openCreateModal}
            className="w-full rounded-xl border border-dashed border-border hover:border-primary/50 hover:bg-primary/[0.04] p-3 flex items-center justify-center gap-2 text-[12px] font-medium text-muted-foreground hover:text-primary transition-all cursor-pointer"
          >
            <Plus size={14} />
            <span>创建谱书</span>
          </button>
        </div>

        {!reducedMotion && activeBook && (
          <DragOverlay dropAnimation={null}>
            <div className="rounded-lg border border-primary/50 bg-card px-3 py-2 text-[12px] font-medium text-foreground shadow-lg">
              {activeBook.bookName}
              {activeBook.volumeNo ? ` · ${activeBook.volumeNo}` : ''}
            </div>
          </DragOverlay>
        )}
      </DndContext>

      <BookMetaModal
        open={modalState.open}
        mode={modalState.mode}
        initialValue={modalState.initialValue}
        onClose={() => setModalState((prev) => ({ ...prev, open: false }))}
        onSubmit={(values) => {
          if (modalState.mode === 'create') {
            void createBook(values).catch((err) =>
              toast.error(`创建谱书失败：${errorMessage(err)}`),
            );
          } else if (modalState.bookId) {
            void updateBookMeta(modalState.bookId, values).catch((err) =>
              toast.error(`修改谱书失败：${errorMessage(err)}`),
            );
          }
          setModalState((prev) => ({ ...prev, open: false }));
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="删除谱书"
        description={`确定要删除《${deleteTarget?.bookName || ''}》吗？该谱书的目录编排与已生成的谱例快照将被一并移除，但不会影响原谱系图与谱文库中的内容。`}
        confirmLabel="确认删除"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void deleteBook(deleteTarget.id).catch((err) =>
              toast.error(`删除谱书失败：${errorMessage(err)}`),
            );
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};

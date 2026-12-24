import React from 'react';
import { BookOpen, Plus } from 'lucide-react';
import type { FamilyLayoutConfigInput } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import type { BookMetaInput } from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';

export interface BookWorkspaceEmptyStateProps {
  canWrite: boolean;
  familyName: string;
  familyHallName: string;
  familyJunwang: string;
  familyLayout?: FamilyLayoutConfigInput;
  existingBookCount: number;
  createModalOpen: boolean;
  creatingBook: boolean;
  createBookError: string | null;
  onOpenCreateModal: () => void;
  onCloseCreateModal: () => void;
  onSubmitCreate: (values: BookMetaInput) => Promise<void> | void;
}

export const BookWorkspaceEmptyState: React.FC<
  BookWorkspaceEmptyStateProps
> = ({
  canWrite,
  familyName,
  familyHallName,
  familyJunwang,
  familyLayout,
  existingBookCount,
  createModalOpen,
  creatingBook,
  createBookError,
  onOpenCreateModal,
  onCloseCreateModal,
  onSubmitCreate,
}) => (
  <div className="flex-1 flex items-center justify-center p-6 bg-background">
    <div className="max-w-md text-center space-y-4">
      <div className="w-12 h-12 mx-auto rounded-2xl border border-border bg-[var(--surface-subtle)] flex items-center justify-center text-primary">
        <BookOpen size={22} />
      </div>
      <div className="space-y-1.5">
        <h2 className="text-[18px] font-bold text-foreground">
          {canWrite ? '还没有创建谱书' : '暂无可阅览谱书版本'}
        </h2>
        <p className="text-[13px] text-muted-foreground leading-relaxed">
          {canWrite
            ? '点击下方按钮创建第一本谱书，系统会自动装入家族已有的谱系与谱文，几秒即可预览成书。'
            : '暂无已发布的谱书版本。'}
        </p>
      </div>
      {canWrite && (
        <Button
          type="button"
          data-testid="empty-create-book-btn"
          onClick={onOpenCreateModal}
          className="yp-touch-target gap-1.5"
        >
          <Plus size={15} /> 新建谱书
        </Button>
      )}
    </div>

    {canWrite && (
      <BookBasicInfoModal
        open={createModalOpen}
        mode="create"
        familyName={familyName}
        familyHallName={familyHallName}
        familyJunwang={familyJunwang}
        familyLayout={familyLayout}
        existingBookCount={existingBookCount}
        submitting={creatingBook}
        error={createBookError}
        onClose={onCloseCreateModal}
        onSubmit={onSubmitCreate}
      />
    )}
  </div>
);

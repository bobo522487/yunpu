import React, { useMemo, useState } from 'react';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import ConfirmDialog from '../../dashboard/components/ConfirmDialog';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  ACTIVE_CATALOG_SECTION_CODES,
  resolveCatalogDropCommand,
  type BookCatalogCommand,
  type CatalogDragSource,
  type CatalogDropTarget,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogSectionCode,
} from '../types';
import { CatalogFrontMatter } from './CatalogFrontMatter';
import { CatalogSection } from './CatalogSection';
import { LineageSettingsModal } from './LineageSettingsModal';

const SECTION_ORDER = ACTIVE_CATALOG_SECTION_CODES;

export interface BookCatalogWorkbenchProps {
  projectId: string;
  book: BookRecord;
  activeSection: CatalogSectionCode;
  onSelectSection: (section: CatalogSectionCode) => void;
  auditIssues?: BookArticleAuditIssue[];
  pageRanges?: Record<string, { start: number; end: number }>;
  generationWords?: string[];
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onCommand: (command: BookCatalogCommand) => void;
  onEditBookMeta?: () => void;
  onToggleTitlePage?: (enabled: boolean) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
}

/**
 * 目录编排工作台（单一状态流）：只负责拖拽上下文、当前弹窗与分节编排；
 * 卡片渲染与分节视图拆分到 CatalogSection / Catalog*Card。
 */
export const BookCatalogWorkbench: React.FC<BookCatalogWorkbenchProps> = ({
  projectId,
  book,
  activeSection,
  onSelectSection,
  auditIssues = [],
  pageRanges = {},
  generationWords = [],
  graphIndexByChart,
  onCommand,
  onEditBookMeta,
  onToggleTitlePage,
  onRequestReplaceArticle,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
}) => {
  const [settingsNode, setSettingsNode] = useState<CatalogLineageNode | null>(
    null,
  );
  const [deleteTarget, setDeleteTarget] = useState<{
    id: string;
    title: string;
  } | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const issueByArticleId = useMemo(
    () => new Map(auditIssues.map((issue) => [issue.sourceArticleId, issue])),
    [auditIssues],
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const activeData = active.data.current as
      | Omit<CatalogDragSource, 'id'>
      | undefined;
    const overData = over.data.current as
      | Omit<CatalogDropTarget, 'id'>
      | undefined;
    if (!activeData || !overData) return;

    const command = resolveCatalogDropCommand(
      book.sections,
      { id: String(active.id), ...activeData },
      { id: String(over.id), ...overData },
    );
    if (command) onCommand(command);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <div className="flex-1 min-w-0 overflow-y-auto overflow-x-hidden px-4 sm:px-5 py-4 space-y-4">
        <CatalogFrontMatter
          book={book}
          onEditBookMeta={onEditBookMeta}
          onToggleTitlePage={onToggleTitlePage}
        />

        {SECTION_ORDER.map((code) => (
          <CatalogSection
            key={code}
            projectId={projectId}
            book={book}
            sectionCode={code}
            isActive={
              activeSection === code ||
              (code === 'body' && activeSection === 'lineage')
            }
            pageRanges={pageRanges}
            generationWords={generationWords}
            graphIndexByChart={graphIndexByChart}
            issueByArticleId={issueByArticleId}
            onSelectSection={onSelectSection}
            onCommand={onCommand}
            onRequestReplaceArticle={onRequestReplaceArticle}
            onRequestPickLineageStart={onRequestPickLineageStart}
            onRequestPickLineageEnd={onRequestPickLineageEnd}
            onOpenSettings={setSettingsNode}
            onRequestDelete={(id, title) => setDeleteTarget({ id, title })}
          />
        ))}

        <LineageSettingsModal
          open={Boolean(settingsNode)}
          node={settingsNode}
          onClose={() => setSettingsNode(null)}
          onSave={(updates) => {
            if (!settingsNode) return;
            onCommand({
              type: 'update_lineage_ref',
              nodeId: settingsNode.id,
              updates,
            });
            setSettingsNode(null);
          }}
        />

        <ConfirmDialog
          open={Boolean(deleteTarget)}
          title={`移出「${deleteTarget?.title ?? ''}」`}
          description="仅从当前谱书目录中移除该条目，不会删除原始谱文或谱系人物。"
          confirmLabel="确认移除"
          danger
          onConfirm={() => {
            if (deleteTarget) {
              onCommand({ type: 'remove_node', nodeId: deleteTarget.id });
            }
            setDeleteTarget(null);
          }}
          onCancel={() => setDeleteTarget(null)}
        />
      </div>
    </DndContext>
  );
};

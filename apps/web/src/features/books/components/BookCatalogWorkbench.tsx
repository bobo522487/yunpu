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
  getCatalogVolumes,
  resolveCatalogDropCommand,
  type BookCatalogCommand,
  type CatalogDragSource,
  type CatalogDropTarget,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogVolume,
} from '../types';
import { CatalogFrontMatter } from './CatalogFrontMatter';
import { CatalogSection } from './CatalogSection';
import { LineageSettingsModal } from './LineageSettingsModal';

export interface BookCatalogWorkbenchProps {
  projectId: string;
  book: BookRecord;
  activeVolumeId: string;
  onSelectVolume: (volumeId: string) => void;
  auditIssues?: BookArticleAuditIssue[];
  pageRanges?: Record<string, { start: number; end: number }>;
  generationWords?: string[];
  graphIndexByChart: Record<string, LineageGraphIndex>;
  onCommand: (command: BookCatalogCommand) => void;
  onEditBookMeta?: () => void;
  onToggleTitlePage?: (enabled: boolean) => void;
  onRequestAddArticle?: (volume: CatalogVolume) => void;
  onRequestAddLineage?: (volume: CatalogVolume) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
}

interface PendingConfirm {
  title: string;
  description: string;
  confirmLabel: string;
  command: BookCatalogCommand;
}

/**
 * 目录编排工作台（单一状态流）：负责拖拽上下文、固定四段分节与确认弹窗；
 * 卡片渲染、分节视图与工具栏拆分到 CatalogSection / Catalog*Card。
 */
export const BookCatalogWorkbench: React.FC<BookCatalogWorkbenchProps> = ({
  projectId,
  book,
  activeVolumeId,
  onSelectVolume,
  auditIssues = [],
  pageRanges = {},
  generationWords = [],
  graphIndexByChart,
  onCommand,
  onEditBookMeta,
  onToggleTitlePage,
  onRequestAddArticle,
  onRequestAddLineage,
  onRequestReplaceArticle,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
}) => {
  const [settingsNode, setSettingsNode] = useState<CatalogLineageNode | null>(
    null,
  );
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const volumes = useMemo(
    () => getCatalogVolumes(book.sections),
    [book.sections],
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

  const handleRequestDeleteNode = (id: string, title: string) => {
    setPendingConfirm({
      title: `移出「${title}」`,
      description: '仅从目录移出，不影响原谱文与谱系。',
      confirmLabel: '确认移除',
      command: { type: 'remove_node', nodeId: id },
    });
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

        {volumes.map((volume) => (
          <CatalogSection
            key={volume.id}
            projectId={projectId}
            volume={volume}
            isActive={activeVolumeId === volume.id}
            pageRanges={pageRanges}
            generationWords={generationWords}
            graphIndexByChart={graphIndexByChart}
            issueByArticleId={issueByArticleId}
            onSelectVolume={onSelectVolume}
            onCommand={onCommand}
            onRequestAddArticle={onRequestAddArticle}
            onRequestAddLineage={onRequestAddLineage}
            onRequestReplaceArticle={onRequestReplaceArticle}
            onRequestPickLineageStart={onRequestPickLineageStart}
            onRequestPickLineageEnd={onRequestPickLineageEnd}
            onOpenSettings={setSettingsNode}
            onRequestDelete={handleRequestDeleteNode}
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
          open={Boolean(pendingConfirm)}
          title={pendingConfirm?.title ?? ''}
          description={pendingConfirm?.description ?? ''}
          confirmLabel={pendingConfirm?.confirmLabel ?? '确认'}
          danger
          onConfirm={() => {
            if (pendingConfirm) onCommand(pendingConfirm.command);
            setPendingConfirm(null);
          }}
          onCancel={() => setPendingConfirm(null)}
        />
      </div>
    </DndContext>
  );
};

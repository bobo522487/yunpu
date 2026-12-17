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
  BOOK_VOLUME_PRESETS,
  countCatalogItems,
  getCatalogVolumes,
  resolveCatalogDropCommand,
  type BookCatalogCommand,
  type BookVolumePresetId,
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
import { CatalogVolumeBar } from './CatalogVolumeBar';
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
 * 目录编排工作台（单一状态流）：负责拖拽上下文、分卷管理与确认弹窗；
 * 卡片渲染、分卷视图与工具栏拆分到 CatalogSection / CatalogVolumeBar / Catalog*Card。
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

  const handleRequestDeleteVolume = (volume: CatalogVolume) => {
    if (volume.items.length === 0) {
      onCommand({ type: 'remove_volume', volumeId: volume.id });
      return;
    }
    setPendingConfirm({
      title: `删除「${volume.title}」`,
      description: `将移出该卷内 ${volume.items.length} 个目录条目，不影响原谱文与谱系。`,
      confirmLabel: '确认删除',
      command: { type: 'remove_volume', volumeId: volume.id },
    });
  };

  const handlePickPreset = (presetId: BookVolumePresetId) => {
    if (countCatalogItems(book.sections) === 0) {
      onCommand({ type: 'apply_volume_preset', presetId });
      return;
    }
    const presetName =
      BOOK_VOLUME_PRESETS.find((p) => p.id === presetId)?.name ?? '';
    setPendingConfirm({
      title: `套用「${presetName}」`,
      description: '当前目录已有条目，套用模板将重置分卷结构，不影响原谱文与谱系。',
      confirmLabel: '确认套用',
      command: { type: 'apply_volume_preset', presetId },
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

        <CatalogVolumeBar
          volumeCount={volumes.length}
          onAddVolume={() => onCommand({ type: 'add_volume' })}
          onSelectPreset={handlePickPreset}
        />

        {volumes.map((volume, idx) => (
          <CatalogSection
            key={volume.id}
            projectId={projectId}
            volume={volume}
            volumeIndex={idx}
            volumeTotal={volumes.length}
            isActive={activeVolumeId === volume.id}
            pageRanges={pageRanges}
            generationWords={generationWords}
            graphIndexByChart={graphIndexByChart}
            issueByArticleId={issueByArticleId}
            onSelectVolume={onSelectVolume}
            onCommand={onCommand}
            onRequestReplaceArticle={onRequestReplaceArticle}
            onRequestPickLineageStart={onRequestPickLineageStart}
            onRequestPickLineageEnd={onRequestPickLineageEnd}
            onOpenSettings={setSettingsNode}
            onRequestDelete={handleRequestDeleteNode}
            onRequestDeleteVolume={handleRequestDeleteVolume}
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

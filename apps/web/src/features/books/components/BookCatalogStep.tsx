import React, { useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  getCatalogVolumes,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type {
  BookRecord,
  CatalogLineageNode,
  CatalogVolume,
} from '../types';
import { AddArticleModal } from './AddArticleModal';
import { AddLineageModal } from './AddLineageModal';
import {
  BookAssetPickerPanel,
  type AssetPickerSelectionMode,
  type AssetPickerTab,
  type BookAssetPickerPanelProps,
} from './BookAssetPickerPanel';
import {
  BookCatalogWorkbench,
  type BookCatalogWorkbenchProps,
} from './BookCatalogWorkbench';
import { LineageMemberPickerModal } from './LineageMemberPickerModal';
import { useBookCatalogInteractions } from './useBookCatalogInteractions';

export interface BookCatalogStepProps {
  projectId: string;
  book: BookRecord;
  auditIssues?: BookArticleAuditIssue[];
  pageRanges?: Record<string, { start: number; end: number }>;
  generationWords: string[];
  graphIndexByChart: BookCatalogWorkbenchProps['graphIndexByChart'];
  dispatchCatalogCommand: (
    bookId: string,
    command: BookCatalogCommand,
  ) => { blockedReason?: string };
  lineageTree: BookAssetPickerPanelProps['lineageTree'];
  personsByChart: BookAssetPickerPanelProps['personsByChart'];
  articleTree: BookAssetPickerPanelProps['articleTree'];
  articlesByKey: BookAssetPickerPanelProps['articlesByKey'];
}

interface MemberPickerTarget {
  mode: 'start' | 'end';
  node: CatalogLineageNode;
}

/**
 * 第一步「目录编排」步骤模块（ADR-0099 / ADR-0108）：
 * 固定「卷首 / 正文 / 世系 / 附录」四段结构，挂载添加谱文 / 添加世系 / 族人选择弹窗与右侧素材池。
 */
export const BookCatalogStep: React.FC<BookCatalogStepProps> = ({
  projectId,
  book,
  auditIssues,
  pageRanges,
  generationWords,
  graphIndexByChart,
  dispatchCatalogCommand,
  lineageTree,
  personsByChart,
  articleTree,
  articlesByKey,
}) => {
  const volumes = useMemo(
    () => getCatalogVolumes(book.sections),
    [book.sections],
  );
  const [selectedVolumeId, setSelectedVolumeId] = useState<string>(
    () => volumes[0]?.id ?? 'preface',
  );
  const [pickerTab, setPickerTab] = useState<AssetPickerTab>('article');
  const [selectionMode, setSelectionMode] =
    useState<AssetPickerSelectionMode | null>(null);
  const [articleModalTarget, setArticleModalTarget] =
    useState<CatalogVolume | null>(null);
  const [lineageModalTarget, setLineageModalTarget] =
    useState<CatalogVolume | null>(null);
  const [memberPickerTarget, setMemberPickerTarget] =
    useState<MemberPickerTarget | null>(null);

  const activeVolume =
    volumes.find((v) => v.id === selectedVolumeId) ?? volumes[0];
  const activeVolumeId = activeVolume?.id ?? 'preface';
  const activeSectionLabel = activeVolume?.title ?? '卷首';

  const handleSelectVolume = (volumeId: string) => {
    if (volumeId !== selectedVolumeId) {
      setSelectedVolumeId(volumeId);
      setSelectionMode(null);
    }
  };

  const {
    handleCatalogCommand,
    handlePickLineageMember,
    handlePickArticle,
    handleRequestReplaceArticle,
    handlePickArticleFolder,
  } = useBookCatalogInteractions({
    activeBook: book,
    activeVolumeId,
    activeVolumeTitle: activeSectionLabel,
    selectionMode,
    setSelectionMode,
    setPickerTab,
    dispatchCatalogCommand,
  });

  const handlePickLineageTarget = ({
    chartId,
    chartName,
    person,
    generation,
  }: {
    chartId: string;
    chartName: string;
    person: { id: string; displayName?: string };
    generation: number;
  }) => {
    if (!memberPickerTarget) return;
    const memberName = person.displayName || '未命名族人';
    const isStart = memberPickerTarget.mode === 'start';
    handleCatalogCommand({
      type: 'update_lineage_ref',
      nodeId: memberPickerTarget.node.id,
      updates: isStart
        ? { chartId, chartName, startMemberId: person.id, startMemberName: memberName }
        : { endMemberId: person.id, endMemberName: memberName },
    });
    toast.success(`已将${isStart ? '起始' : '结束'}族人更新为 [${generation}世] ${memberName}`);
  };

  const renderPicker = (className?: string) => (
    <BookAssetPickerPanel
      projectId={projectId}
      book={book}
      activeSectionLabel={activeSectionLabel}
      activeTab={pickerTab}
      onTabChange={setPickerTab}
      selectionMode={selectionMode}
      onCancelSelectionMode={() => setSelectionMode(null)}
      lineageTree={lineageTree}
      personsByChart={personsByChart}
      graphIndexByChart={graphIndexByChart}
      articleTree={articleTree}
      articlesByKey={articlesByKey}
      className={className}
      onPickLineageMember={handlePickLineageMember}
      onPickArticle={handlePickArticle}
      onPickArticleFolder={handlePickArticleFolder}
    />
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <main className="flex-1 min-w-0 min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          <BookCatalogWorkbench
            projectId={projectId}
            book={book}
            activeVolumeId={activeVolumeId}
            onSelectVolume={handleSelectVolume}
            auditIssues={auditIssues}
            pageRanges={pageRanges}
            generationWords={generationWords}
            graphIndexByChart={graphIndexByChart}
            onCommand={handleCatalogCommand}
            onRequestAddArticle={(vol) => setArticleModalTarget(vol)}
            onRequestAddLineage={(vol) => setLineageModalTarget(vol)}
            onRequestReplaceArticle={handleRequestReplaceArticle}
            onRequestPickLineageStart={(node) => setMemberPickerTarget({ mode: 'start', node })}
            onRequestPickLineageEnd={(node) => setMemberPickerTarget({ mode: 'end', node })}
          />
        </main>

        <div className="hidden lg:flex shrink-0">{renderPicker()}</div>
      </div>

      <AddArticleModal
        open={Boolean(articleModalTarget)}
        projectId={projectId}
        book={book}
        targetSectionTitle={articleModalTarget?.title ?? activeSectionLabel}
        articleTree={articleTree}
        articlesByKey={articlesByKey}
        onClose={() => setArticleModalTarget(null)}
        onConfirm={(articles) => {
          if (!articleModalTarget || articles.length === 0) return;
          handleCatalogCommand({
            type: 'add_articles',
            volumeId: articleModalTarget.id,
            articles,
          });
          toast.success(
            `已将 ${articles.length} 篇谱文加入${articleModalTarget.title}`,
          );
        }}
      />

      <AddLineageModal
        open={Boolean(lineageModalTarget)}
        projectId={projectId}
        lineageTree={lineageTree}
        personsByChart={personsByChart}
        graphIndexByChart={graphIndexByChart}
        onClose={() => setLineageModalTarget(null)}
        onConfirm={(payload) => {
          const targetId = lineageModalTarget?.id ?? 'lineage';
          handleCatalogCommand({
            type: 'add_lineage_ref',
            volumeId: targetId,
            payload,
          });
          toast.success(`已将「${payload.totalTitle}」加入世系`);
        }}
      />

      <LineageMemberPickerModal
        open={Boolean(memberPickerTarget)}
        title={
          memberPickerTarget?.mode === 'end'
            ? `选择「${memberPickerTarget.node.totalTitle || memberPickerTarget.node.startMemberName}」结束族人`
            : `选择「${memberPickerTarget?.node.totalTitle || memberPickerTarget?.node.startMemberName || ''}」起始族人`
        }
        projectId={projectId}
        lineageTree={lineageTree}
        personsByChart={personsByChart}
        graphIndexByChart={graphIndexByChart}
        initialChartId={memberPickerTarget?.node.chartId}
        restrictChartId={
          memberPickerTarget?.mode === 'end'
            ? memberPickerTarget.node.chartId
            : undefined
        }
        excludePersonId={
          memberPickerTarget?.mode === 'end'
            ? memberPickerTarget.node.startMemberId
            : undefined
        }
        selectedPersonId={
          memberPickerTarget?.mode === 'end'
            ? memberPickerTarget.node.endMemberId
            : memberPickerTarget?.node.startMemberId
        }
        onClose={() => setMemberPickerTarget(null)}
        onPick={handlePickLineageTarget}
      />
    </div>
  );
};

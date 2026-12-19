import React, { useState } from 'react';
import { FileText, GitFork, X } from 'lucide-react';
import type { TreeItem } from '../../../components/common/Tree/types';
import type { ArticleDocument } from '../../articles/types';
import type { PersonDto } from '../../lineage/api';
import type { LineageGraphIndex } from '../../lineage/domain/lineageGraphIndex';
import type { BookRecord } from '../types';
import { BookArticlePickerTab } from './BookArticlePickerTab';
import { BookLineagePickerTab } from './BookLineagePickerTab';

export type AssetPickerTab = 'lineage' | 'article';

export interface AssetPickerSelectionMode {
  kind: 'replace_lineage_start' | 'replace_lineage_end' | 'replace_article';
  nodeId: string;
  label: string;
}

export interface BookAssetPickerPanelProps {
  projectId: string;
  book: BookRecord;
  activeSectionLabel: string;
  activeTab: AssetPickerTab;
  onTabChange: (tab: AssetPickerTab) => void;
  selectionMode: AssetPickerSelectionMode | null;
  onCancelSelectionMode: () => void;
  lineageTree: TreeItem[];
  personsByChart: Record<string, PersonDto[]>;
  graphIndexByChart: Record<string, LineageGraphIndex>;
  articleTree?: TreeItem[];
  articlesByKey: Record<string, ArticleDocument>;
  onPickLineageMember: (payload: {
    chartId: string;
    chartName: string;
    person: PersonDto;
    generation: number;
  }) => void;
  onPickArticle: (article: {
    sourceArticleId: string;
    sourceTitle: string;
  }) => void;
  onPickArticleFolder?: (payload: {
    folderId: string;
    folderName: string;
    articles: Array<{ sourceArticleId: string; sourceTitle: string }>;
  }) => void;
  /** 窄屏抽屉中可覆盖固定宽度与边框。 */
  className?: string;
}

export const BookAssetPickerPanel: React.FC<BookAssetPickerPanelProps> = ({
  projectId,
  book,
  activeSectionLabel,
  activeTab,
  onTabChange,
  selectionMode,
  onCancelSelectionMode,
  lineageTree,
  personsByChart,
  graphIndexByChart,
  articleTree,
  articlesByKey,
  onPickLineageMember,
  onPickArticle,
  onPickArticleFolder,
  className = '',
}) => {
  const [selectedChartId, setSelectedChartId] = useState<string>('');
  const [generationFilter, setGenerationFilter] = useState<string>('all');
  const [memberKeyword, setMemberKeyword] = useState('');
  const [articleKeyword, setArticleKeyword] = useState('');
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [expandedRootSig, setExpandedRootSig] = useState<string>('');
  const [collapsedArticleFolders, setCollapsedArticleFolders] = useState<
    Record<string, boolean>
  >({});

  const memberActionLabel =
    selectionMode?.kind === 'replace_lineage_start' ||
    selectionMode?.kind === 'replace_lineage_end'
      ? '选定'
      : '加入';

  const articleActionLabel =
    selectionMode?.kind === 'replace_article' ? '替换' : '加入';

  return (
    <aside
      aria-label="谱书素材池"
      className={`bg-card flex flex-col min-h-0 select-none ${className || 'w-[320px] shrink-0 border-l border-border'}`}
    >
      {/* 双 Tab 头部：谱系分支 | 谱文 */}
      <div className="flex border-b border-border shrink-0">
        <button
          type="button"
          onClick={() => onTabChange('lineage')}
          aria-pressed={activeTab === 'lineage'}
          className={`yp-touch-target flex-1 py-2.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activeTab === 'lineage'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <GitFork size={14} />
          <span>谱系分支</span>
        </button>
        <button
          type="button"
          onClick={() => onTabChange('article')}
          aria-pressed={activeTab === 'article'}
          className={`yp-touch-target flex-1 py-2.5 text-[13px] font-medium border-b-2 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            activeTab === 'article'
              ? 'border-primary text-primary'
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <FileText size={14} />
          <span>谱文</span>
        </button>
      </div>

      {/* 目标提示条 */}
      {selectionMode ? (
        <div className="px-3 py-2 bg-primary/10 border-b border-primary/20 flex items-center justify-between gap-2 text-[12px] shrink-0">
          <span className="text-primary font-medium truncate">
            {selectionMode.label}
          </span>
          <button
            type="button"
            onClick={onCancelSelectionMode}
            className="text-muted-foreground hover:text-foreground cursor-pointer shrink-0 inline-flex items-center gap-0.5"
          >
            <X size={12} />
            <span>取消</span>
          </button>
        </div>
      ) : (
        <div className="px-3 py-2 bg-[var(--surface-subtle)] border-b border-border/70 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
          <span>
            点击加入至：
            <strong className="font-medium text-foreground ml-0.5">
              {activeSectionLabel}
            </strong>
          </span>
        </div>
      )}

      {activeTab === 'lineage' ? (
        <BookLineagePickerTab
          projectId={projectId}
          lineageTree={lineageTree}
          personsByChart={personsByChart}
          graphIndexByChart={graphIndexByChart}
          actionLabel={memberActionLabel}
          selectedChartId={selectedChartId}
          onSelectedChartIdChange={setSelectedChartId}
          generationFilter={generationFilter}
          onGenerationFilterChange={setGenerationFilter}
          memberKeyword={memberKeyword}
          onMemberKeywordChange={setMemberKeyword}
          expandedIds={expandedIds}
          onExpandedIdsChange={setExpandedIds}
          expandedRootSig={expandedRootSig}
          onExpandedRootSigChange={setExpandedRootSig}
          onPickLineageMember={onPickLineageMember}
        />
      ) : (
        <BookArticlePickerTab
          projectId={projectId}
          book={book}
          articleTree={articleTree}
          articlesByKey={articlesByKey}
          isReplacingArticle={selectionMode?.kind === 'replace_article'}
          actionLabel={articleActionLabel}
          articleKeyword={articleKeyword}
          onArticleKeywordChange={setArticleKeyword}
          collapsedArticleFolders={collapsedArticleFolders}
          onCollapsedArticleFoldersChange={setCollapsedArticleFolders}
          onPickArticle={onPickArticle}
          onPickArticleFolder={onPickArticleFolder}
        />
      )}
    </aside>
  );
};

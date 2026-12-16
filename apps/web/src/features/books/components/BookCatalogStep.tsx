import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import { SECTION_META } from '../domain/bookCatalog';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import type {
  BookRecord,
  CatalogArticleNode,
  CatalogLineageNode,
  CatalogSectionCode,
} from '../types';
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

export interface BookCatalogStepProps {
  projectId: string;
  book: BookRecord;
  activeSection: CatalogSectionCode;
  onSelectSection: (section: CatalogSectionCode) => void;
  auditIssues?: BookArticleAuditIssue[];
  pageRanges?: Record<string, { start: number; end: number }>;
  generationWords: string[];
  graphIndexByChart: BookCatalogWorkbenchProps['graphIndexByChart'];
  onCommand: BookCatalogWorkbenchProps['onCommand'];
  onEditBookMeta: () => void;
  onToggleTitlePage: (enabled: boolean) => void;
  onRequestReplaceArticle: (node: CatalogArticleNode) => void;
  onRequestPickLineageStart: (node: CatalogLineageNode) => void;
  onRequestPickLineageEnd: (node: CatalogLineageNode) => void;
  pickerTab: AssetPickerTab;
  onTabChange: (tab: AssetPickerTab) => void;
  selectionMode: AssetPickerSelectionMode | null;
  onCancelSelectionMode: () => void;
  lineageTree: BookAssetPickerPanelProps['lineageTree'];
  personsByChart: BookAssetPickerPanelProps['personsByChart'];
  articleTree: BookAssetPickerPanelProps['articleTree'];
  articlesByKey: BookAssetPickerPanelProps['articlesByKey'];
  onPickLineageMember: BookAssetPickerPanelProps['onPickLineageMember'];
  onPickArticle: BookAssetPickerPanelProps['onPickArticle'];
  onPickArticleFolder: NonNullable<
    BookAssetPickerPanelProps['onPickArticleFolder']
  >;
  onNextStep: () => void;
}

/**
 * 第一步「目录编排」步骤壳（ADR-0099 W2/W13/W14）：
 * 桌面端展示主编辑区 + 右侧素材池；窄屏将素材池收拢为可访问抽屉。
 */
export const BookCatalogStep: React.FC<BookCatalogStepProps> = ({
  projectId,
  book,
  activeSection,
  onSelectSection,
  auditIssues,
  pageRanges,
  generationWords,
  graphIndexByChart,
  onCommand,
  onEditBookMeta,
  onToggleTitlePage,
  onRequestReplaceArticle,
  onRequestPickLineageStart,
  onRequestPickLineageEnd,
  pickerTab,
  onTabChange,
  selectionMode,
  onCancelSelectionMode,
  lineageTree,
  personsByChart,
  articleTree,
  articlesByKey,
  onPickLineageMember,
  onPickArticle,
  onPickArticleFolder,
  onNextStep,
}) => {
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);

  useEffect(() => {
    setMobilePickerOpen(false);
  }, [book.id]);

  const activeSectionLabel = SECTION_META[activeSection].title;

  const handlePickLineageMember: BookAssetPickerPanelProps['onPickLineageMember'] =
    (payload) => {
      onPickLineageMember(payload);
      setMobilePickerOpen(false);
    };
  const handlePickArticle: BookAssetPickerPanelProps['onPickArticle'] = (
    payload,
  ) => {
    onPickArticle(payload);
    setMobilePickerOpen(false);
  };
  const handlePickArticleFolder: NonNullable<
    BookAssetPickerPanelProps['onPickArticleFolder']
  > = (payload) => {
    onPickArticleFolder(payload);
    setMobilePickerOpen(false);
  };

  const renderPicker = (className?: string) => (
    <BookAssetPickerPanel
      projectId={projectId}
      book={book}
      activeSection={activeSection}
      activeSectionLabel={activeSectionLabel}
      activeTab={pickerTab}
      onTabChange={onTabChange}
      selectionMode={selectionMode}
      onCancelSelectionMode={onCancelSelectionMode}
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
            activeSection={activeSection}
            onSelectSection={onSelectSection}
            auditIssues={auditIssues}
            pageRanges={pageRanges}
            generationWords={generationWords}
            graphIndexByChart={graphIndexByChart}
            onCommand={onCommand}
            onEditBookMeta={onEditBookMeta}
            onToggleTitlePage={onToggleTitlePage}
            onRequestReplaceArticle={onRequestReplaceArticle}
            onRequestPickLineageStart={onRequestPickLineageStart}
            onRequestPickLineageEnd={onRequestPickLineageEnd}
          />
        </main>

        <div className="hidden lg:flex shrink-0">{renderPicker()}</div>
      </div>
      <div className="min-h-10 px-4 py-2 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <span className="text-[12px] text-muted-foreground truncate hidden sm:inline">
          目录编排完成后，下一步设置版式并预览分页效果。
        </span>
        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setMobilePickerOpen(true)}
            className="yp-touch-target lg:hidden h-8 px-3 text-[12px]"
          >
            素材池
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onNextStep}
            className="yp-touch-target h-8 px-3 gap-1.5 text-[12px] shrink-0"
          >
            下一步：设置版式 <ChevronRight size={13} />
          </Button>
        </div>
      </div>

      {/* 窄屏素材池抽屉（W13）：复用可访问 ModalShell，桌面端隐藏 */}
      <ModalShell
        open={mobilePickerOpen}
        onClose={() => setMobilePickerOpen(false)}
        size="lg"
        zIndexClass="z-[88]"
        ariaLabel={`素材池 · ${activeSectionLabel}`}
        className="max-h-[88vh]"
      >
        <ModalHeader
          title={`素材池 · ${activeSectionLabel}`}
          onClose={() => setMobilePickerOpen(false)}
        />
        <div className="flex-1 min-h-0 flex h-[65vh] max-h-[65vh]">
          {renderPicker('w-full border-l-0 flex-1 min-h-0')}
        </div>
      </ModalShell>
    </div>
  );
};

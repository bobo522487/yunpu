import React, { useMemo, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ModalHeader, ModalShell } from '@/components/ui/modal';
import type { BookArticleAuditIssue } from '../domain/bookArticleAudit';
import {
  getCatalogVolumes,
  type BookCatalogCommand,
} from '../domain/bookCatalog';
import type { BookRecord } from '../types';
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
  onEditBookMeta: () => void;
  onToggleTitlePage: (enabled: boolean) => void;
  lineageTree: BookAssetPickerPanelProps['lineageTree'];
  personsByChart: BookAssetPickerPanelProps['personsByChart'];
  articleTree: BookAssetPickerPanelProps['articleTree'];
  articlesByKey: BookAssetPickerPanelProps['articlesByKey'];
  onNextStep: () => void;
}

/**
 * 第一步「目录编排」步骤模块（ADR-0099 W2/W13/W14 / ADR-0106）：
 * 自管理当前选中分卷、素材池 Tab 与替换选择模式，统一通过 useBookCatalogInteractions
 * 调度目录命令；桌面端展示主编辑区 + 右侧素材池，窄屏将素材池收拢为可访问抽屉。
 */
export const BookCatalogStep: React.FC<BookCatalogStepProps> = ({
  projectId,
  book,
  auditIssues,
  pageRanges,
  generationWords,
  graphIndexByChart,
  dispatchCatalogCommand,
  onEditBookMeta,
  onToggleTitlePage,
  lineageTree,
  personsByChart,
  articleTree,
  articlesByKey,
  onNextStep,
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
  const [mobilePickerOpen, setMobilePickerOpen] = useState(false);

  const activeVolume =
    volumes.find((v) => v.id === selectedVolumeId) ?? volumes[0];
  const activeVolumeId = activeVolume?.id ?? 'preface';
  const activeSectionLabel = activeVolume?.title ?? '卷首';

  const handleSelectVolume = (volumeId: string) => {
    setSelectedVolumeId(volumeId);
    setSelectionMode(null);
  };

  const {
    handleCatalogCommand,
    handlePickLineageMember: pickLineageMember,
    handlePickArticle: pickArticle,
    handleRequestReplaceArticle,
    handlePickArticleFolder: pickArticleFolder,
    handleRequestPickLineageStart,
    handleRequestPickLineageEnd,
  } = useBookCatalogInteractions({
    activeBook: book,
    activeVolumeId,
    activeVolumeTitle: activeSectionLabel,
    selectionMode,
    setSelectionMode,
    setPickerTab,
    dispatchCatalogCommand,
  });

  const handlePickLineageMember: BookAssetPickerPanelProps['onPickLineageMember'] =
    (payload) => {
      pickLineageMember(payload);
      setMobilePickerOpen(false);
    };
  const handlePickArticle: BookAssetPickerPanelProps['onPickArticle'] = (
    payload,
  ) => {
    pickArticle(payload);
    setMobilePickerOpen(false);
  };
  const handlePickArticleFolder: NonNullable<
    BookAssetPickerPanelProps['onPickArticleFolder']
  > = (payload) => {
    pickArticleFolder(payload);
    setMobilePickerOpen(false);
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
            onEditBookMeta={onEditBookMeta}
            onToggleTitlePage={onToggleTitlePage}
            onRequestReplaceArticle={handleRequestReplaceArticle}
            onRequestPickLineageStart={handleRequestPickLineageStart}
            onRequestPickLineageEnd={handleRequestPickLineageEnd}
          />
        </main>

        <div className="hidden lg:flex shrink-0">{renderPicker()}</div>
      </div>
      <div className="min-h-10 px-4 py-2 border-t border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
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
            设置版式 <ChevronRight size={13} />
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

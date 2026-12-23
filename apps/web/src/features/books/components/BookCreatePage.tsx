import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  BadgeCheck,
  BookPlus,
  ChevronDown,
  ChevronUp,
  GitFork,
  LayoutGrid,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  type BookLayoutOverride,
  type BookPublishingMeta,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import {
  BOOK_STYLE_PRESETS,
  normalizeStartPageNo,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import { useBookActions, useBooksQuery } from '../queries';
import type { BookLayoutConfig, BookRecord } from '../types';
import { CompiledPageRenderer } from './CompiledPageRenderer';
import { PRESET_MINI_THUMBNAIL } from './StylePresetCardGrid';

export type BookCreatePresetChoice = 'family_default' | BookStylePreset['id'];

const CHINESE_VOLUME_NUMS = [
  '一',
  '二',
  '三',
  '四',
  '五',
  '六',
  '七',
  '八',
  '九',
  '十',
];

function suggestNextVolumeNo(
  existingCount: number,
  familyDefaultVolumeNo?: string,
): string {
  if (existingCount <= 0) {
    return familyDefaultVolumeNo?.trim() || '卷一';
  }
  const nextIndex = existingCount;
  if (nextIndex < CHINESE_VOLUME_NUMS.length) {
    return `卷${CHINESE_VOLUME_NUMS[nextIndex]}`;
  }
  return `卷${nextIndex + 1}`;
}

function bindingLabel(bindingStyle?: string): string {
  return bindingStyle === 'hardcover' ? '精装' : '线装';
}

function openDirectionLabel(openDirection?: string): string {
  return openDirection === 'left' ? '左翻' : '右翻';
}

function paperSizeLabel(paperSize?: string): string {
  if (paperSize === 'd16_210x285') return '大度16开';
  if (paperSize === 'k16_185x260') return '正度16开';
  return '标准线装';
}

const PRESET_ICON: Record<string, React.ReactNode> = {
  family_default: <Sparkles className="h-4 w-4 shrink-0" />,
  euler: <BadgeCheck className="h-4 w-4 shrink-0" />,
  su: <GitFork className="h-4 w-4 shrink-0" />,
  modern_double: <LayoutGrid className="h-4 w-4 shrink-0" />,
};

const PREVIEW_BASE_WIDTH = 280;

export const BookCreatePage: React.FC = () => {
  const { projectId, project, canWrite } = useActiveProject();
  const navigate = useNavigate();
  const selectBook = useBookStore((s) => s.selectBook);
  const { createBook } = useBookActions(projectId);
  const { data: existingBooks = [] } = useBooksQuery(projectId);
  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(projectId);

  const familyLayout = familyLayoutRecord?.layoutConfig ?? DEFAULT_FAMILY_LAYOUT;
  const fmDefaults = familyLayout.frontMatterDefaults;
  const familyPreset = useMemo(
    () =>
      BOOK_STYLE_PRESETS.find((p) => p.id === familyLayout.lineageStyle) ??
      BOOK_STYLE_PRESETS[0]!,
    [familyLayout.lineageStyle],
  );

  const [bookName, setBookName] = useState('');
  const [volumeNo, setVolumeNo] = useState('');
  const [volumeTitle, setVolumeTitle] = useState('');
  const [editor, setEditor] = useState('');
  const [editionRound, setEditionRound] = useState('');
  const [coverYear, setCoverYear] = useState('');
  const [compilationDate, setCompilationDate] = useState('');
  const [startPageNo, setStartPageNo] = useState('1');
  const [archiveCode, setArchiveCode] = useState('');
  const [printSheets, setPrintSheets] = useState('');
  const [printRun, setPrintRun] = useState('');
  const [showMoreFields, setShowMoreFields] = useState(false);
  const [presetChoice, setPresetChoice] =
    useState<BookCreatePresetChoice>('family_default');
  const [submitting, setSubmitting] = useState(false);
  const [bookNameError, setBookNameError] = useState('');
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (hydratedRef.current || !project) return;
    hydratedRef.current = true;
    const defaultName =
      fmDefaults?.bookName?.trim() ||
      (project.name ? `${project.name}家谱` : '家族谱书');
    const defaultEditor =
      fmDefaults?.editor?.trim() ||
      fmDefaults?.publisher?.trim() ||
      (project.name ? `${project.name}编纂委员会` : '');
    setBookName(defaultName);
    setVolumeNo(
      suggestNextVolumeNo(existingBooks.length, familyLayout.defaultVolumeNo),
    );
    setVolumeTitle(fmDefaults?.volumeTitle ?? '');
    setEditor(defaultEditor);
    setEditionRound(fmDefaults?.editionRound ?? '');
    setCoverYear(fmDefaults?.coverYear ?? '');
    setCompilationDate(fmDefaults?.compilationDate ?? '');
  }, [
    project,
    existingBooks.length,
    familyLayout.defaultVolumeNo,
    fmDefaults?.bookName,
    fmDefaults?.editor,
    fmDefaults?.publisher,
    fmDefaults?.volumeTitle,
    fmDefaults?.editionRound,
    fmDefaults?.coverYear,
    fmDefaults?.compilationDate,
  ]);

  const selectedPreset = useMemo(
    () =>
      presetChoice === 'family_default'
        ? null
        : (BOOK_STYLE_PRESETS.find((p) => p.id === presetChoice) ?? null),
    [presetChoice],
  );

  const previewPublishingMeta = useMemo<BookPublishingMeta>(() => {
    const meta: BookPublishingMeta = {
      ...(project?.junwang ? { junwang: project.junwang } : {}),
      ...(volumeTitle.trim() ? { volumeTitle: volumeTitle.trim() } : {}),
      ...(editionRound.trim() ? { editionRound: editionRound.trim() } : {}),
      ...(coverYear.trim() ? { coverYear: coverYear.trim() } : {}),
      ...(archiveCode.trim() ? { archiveCode: archiveCode.trim() } : {}),
      ...(printSheets.trim() ? { printSheets: printSheets.trim() } : {}),
      ...(printRun.trim() ? { printRun: printRun.trim() } : {}),
    };
    if (selectedPreset) {
      meta.layoutOverride = selectedPreset.layoutPatch as BookLayoutOverride;
    }
    return meta;
  }, [
    project?.junwang,
    volumeTitle,
    editionRound,
    coverYear,
    archiveCode,
    printSheets,
    printRun,
    selectedPreset,
  ]);

  const composedLayout = useMemo<BookLayoutConfig>(
    () =>
      composeBookLayoutConfig(
        familyLayout,
        previewPublishingMeta,
        normalizeStartPageNo(startPageNo),
      ),
    [familyLayout, previewPublishingMeta, startPageNo],
  );

  const resolvedOptions = useMemo(
    () => resolveBookLayoutOptions(composedLayout),
    [composedLayout],
  );

  const previewBook = useMemo<BookRecord>(
    () => ({
      id: 'new-book-preview',
      bookName: bookName.trim() || (project?.name ? `${project.name}家谱` : '新建谱书'),
      headerName: bookName.trim() || (project?.name ? `${project.name}家谱` : '新建谱书'),
      hallName: project?.hallName || '',
      volumeNo: volumeNo.trim() || '卷一',
      editor: editor.trim(),
      compilationDate: compilationDate.trim(),
      sections: createEmptyBookSections(),
      publishingMeta: previewPublishingMeta,
      startPageNo: normalizeStartPageNo(startPageNo),
      layoutConfig: composedLayout,
      updatedAt: '',
    }),
    [
      bookName,
      project?.name,
      project?.hallName,
      volumeNo,
      editor,
      compilationDate,
      previewPublishingMeta,
      startPageNo,
      composedLayout,
    ],
  );

  const coverPage = useMemo(() => {
    const fm = buildFrontMatterPages(previewBook, {
      resolvedHall: project?.hallName || '',
    });
    return fm.coverSpread[0] ?? fm.coverSpread[1] ?? null;
  }, [previewBook, project?.hallName]);

  const paperDims = useMemo(
    () => resolvePaperDimensionsMm(composedLayout.paperSize),
    [composedLayout.paperSize],
  );
  const coverHeightPx = Math.round(
    (PREVIEW_BASE_WIDTH * paperDims.heightMm) / paperDims.widthMm,
  );

  const filledMoreCount = useMemo(() => {
    let count = 0;
    if (editionRound.trim()) count += 1;
    if (coverYear.trim()) count += 1;
    if (compilationDate.trim()) count += 1;
    if (normalizeStartPageNo(startPageNo) > 1) count += 1;
    if (archiveCode.trim()) count += 1;
    if (printSheets.trim()) count += 1;
    if (printRun.trim()) count += 1;
    return count;
  }, [
    editionRound,
    coverYear,
    compilationDate,
    startPageNo,
    archiveCode,
    printSheets,
    printRun,
  ]);

  const handleBack = () => {
    if (!projectId) return;
    void navigate({
      to: '/projects/$projectId/books',
      params: { projectId },
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId || submitting || !canWrite) return;
    const trimmedName = bookName.trim();
    if (!trimmedName) {
      setBookNameError('请输入谱书名称');
      return;
    }
    setBookNameError('');
    setSubmitting(true);
    try {
      const createdId = await createBook({
        bookName: trimmedName,
        headerName: trimmedName,
        hallName: project?.hallName || '',
        volumeNo: volumeNo.trim() || '卷一',
        editor: editor.trim(),
        compilationDate: compilationDate.trim(),
        startPageNo: normalizeStartPageNo(startPageNo),
        publishingMeta: previewPublishingMeta,
      });
      if (createdId) {
        selectBook(projectId, createdId);
        toast.success(`已新建谱书「${trimmedName}」`);
        void navigate({
          to: '/projects/$projectId/books',
          params: { projectId },
          search: { step: 'catalog', book: createdId },
          replace: true,
        });
      }
    } catch (err) {
      toast.error(`新建谱书失败：${errorMessage(err)}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!canWrite) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 bg-background">
        <div className="max-w-sm text-center space-y-3">
          <h1 className="text-[16px] font-semibold text-foreground">
            无新建谱书权限
          </h1>
          <Button
            type="button"
            variant="outline"
            onClick={handleBack}
            className="yp-touch-target"
          >
            返回谱书列表
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="book-create-page"
      className="flex-1 h-full min-w-0 flex flex-col bg-background overflow-hidden"
    >
      {/* 顶部栏 */}
      <header className="h-12 md:h-14 px-4 md:px-6 border-b border-border bg-card flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleBack}
            data-testid="book-create-back"
            className="yp-touch-target h-8 px-2.5 rounded-md border border-border/80 bg-background hover:bg-accent text-[13px] text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>返回</span>
          </button>
          <h1 className="text-[15px] font-semibold text-foreground truncate">
            新建谱书
          </h1>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleBack}
            disabled={submitting}
            className="yp-touch-target h-8 text-[13px]"
          >
            取消
          </Button>
          <Button
            type="submit"
            form="book-create-form"
            size="sm"
            disabled={submitting}
            data-testid="book-create-submit-top"
            className="yp-touch-target h-8 gap-1.5 text-[13px]"
          >
            {submitting ? (
              <Loader2 size={14} className="animate-spin" aria-hidden="true" />
            ) : (
              <BookPlus size={14} aria-hidden="true" />
            )}
            <span>创建谱书</span>
          </Button>
        </div>
      </header>

      {/* 主内容双栏 */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <form
          id="book-create-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="max-w-6xl mx-auto px-4 md:px-6 py-6 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[minmax(0,1fr)_400px] gap-6 items-start"
        >
          {/* 左栏：谱书信息 + 选择谱例 */}
          <div className="space-y-6 min-w-0">
            {/* 区块 1：谱书信息 */}
            <section
              aria-labelledby="book-create-info-heading"
              className="rounded-xl border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="book-create-info-heading"
                  className="text-[15px] font-semibold text-foreground"
                >
                  谱书信息
                </h2>
                <span className="text-[12px] text-muted-foreground">
                  封面样式默认继承家族设置
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2 space-y-1.5">
                  <label
                    htmlFor="book-create-name"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    谱名 <span className="text-destructive">*</span>
                  </label>
                  <input
                    id="book-create-name"
                    type="text"
                    required
                    maxLength={200}
                    value={bookName}
                    onChange={(e) => {
                      setBookName(e.target.value);
                      if (bookNameError) setBookNameError('');
                    }}
                    data-testid="book-create-name-input"
                    className={`w-full h-9 px-3 rounded-md border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring ${
                      bookNameError ? 'border-destructive' : 'border-border'
                    }`}
                  />
                  {bookNameError && (
                    <p role="alert" className="text-[12px] text-destructive">
                      {bookNameError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="book-create-volume-no"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    卷号
                  </label>
                  <input
                    id="book-create-volume-no"
                    type="text"
                    maxLength={60}
                    value={volumeNo}
                    onChange={(e) => setVolumeNo(e.target.value)}
                    data-testid="book-create-volume-no-input"
                    className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="book-create-volume-title"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    卷名
                  </label>
                  <input
                    id="book-create-volume-title"
                    type="text"
                    maxLength={80}
                    value={volumeTitle}
                    onChange={(e) => setVolumeTitle(e.target.value)}
                    data-testid="book-create-volume-title-input"
                    className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label
                    htmlFor="book-create-editor"
                    className="block text-[13px] font-medium text-foreground"
                  >
                    编者
                  </label>
                  <input
                    id="book-create-editor"
                    type="text"
                    maxLength={120}
                    value={editor}
                    onChange={(e) => setEditor(e.target.value)}
                    data-testid="book-create-editor-input"
                    className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
              </div>

              {/* 渐进式披露：更多卷册信息 */}
              <div className="pt-2 border-t border-border/60">
                <button
                  type="button"
                  onClick={() => setShowMoreFields((prev) => !prev)}
                  aria-expanded={showMoreFields}
                  data-testid="book-create-more-toggle"
                  className="yp-touch-target w-full h-8 px-2 -mx-2 rounded-md flex items-center justify-between text-[13px] font-medium text-muted-foreground hover:text-foreground hover:bg-[var(--surface-hover)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="inline-flex items-center gap-2">
                    <span>更多卷册信息</span>
                    {filledMoreCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-primary/10 text-primary text-[12px] leading-none tabular-nums">
                        {filledMoreCount}
                      </span>
                    )}
                  </span>
                  {showMoreFields ? (
                    <ChevronUp size={15} aria-hidden="true" />
                  ) : (
                    <ChevronDown size={15} aria-hidden="true" />
                  )}
                </button>

                {showMoreFields && (
                  <div
                    data-testid="book-create-more-panel"
                    className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-4"
                  >
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-edition-round"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        修次
                      </label>
                      <input
                        id="book-create-edition-round"
                        type="text"
                        maxLength={60}
                        value={editionRound}
                        onChange={(e) => setEditionRound(e.target.value)}
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-cover-year"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        封一年份
                      </label>
                      <input
                        id="book-create-cover-year"
                        type="text"
                        maxLength={40}
                        value={coverYear}
                        onChange={(e) => setCoverYear(e.target.value)}
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-compilation-date"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        编撰日期
                      </label>
                      <input
                        id="book-create-compilation-date"
                        type="text"
                        maxLength={40}
                        value={compilationDate}
                        onChange={(e) => setCompilationDate(e.target.value)}
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-start-page-no"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        起始页码
                      </label>
                      <input
                        id="book-create-start-page-no"
                        type="number"
                        min={1}
                        max={99999}
                        value={startPageNo}
                        onChange={(e) => setStartPageNo(e.target.value)}
                        data-testid="book-create-start-page-no-input"
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-archive-code"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        领谱字号
                      </label>
                      <input
                        id="book-create-archive-code"
                        type="text"
                        maxLength={120}
                        value={archiveCode}
                        onChange={(e) => setArchiveCode(e.target.value)}
                        data-testid="book-create-archive-code-input"
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-print-sheets"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        页码
                      </label>
                      <input
                        id="book-create-print-sheets"
                        type="text"
                        maxLength={40}
                        value={printSheets}
                        onChange={(e) => setPrintSheets(e.target.value)}
                        data-testid="book-create-print-sheets-input"
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label
                        htmlFor="book-create-print-run"
                        className="block text-[13px] font-medium text-foreground"
                      >
                        印数
                      </label>
                      <input
                        id="book-create-print-run"
                        type="text"
                        maxLength={40}
                        value={printRun}
                        onChange={(e) => setPrintRun(e.target.value)}
                        data-testid="book-create-print-run-input"
                        className="w-full h-9 px-3 rounded-md border border-border bg-background text-[13px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </div>
                  </div>
                )}
              </div>
            </section>

            {/* 区块 2：选择谱例 */}
            <section
              aria-labelledby="book-create-preset-heading"
              className="rounded-xl border border-border bg-card p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="book-create-preset-heading"
                  className="text-[15px] font-semibold text-foreground"
                >
                  选择谱例
                </h2>
                <span className="text-[12px] text-muted-foreground">
                  切换谱例时保留家族封面视觉
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="选择谱例"
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                {/* 卡片 1：跟随家族默认 */}
                {(() => {
                  const selected = presetChoice === 'family_default';
                  return (
                    <div
                      role="radio"
                      aria-checked={selected}
                      tabIndex={0}
                      data-testid="book-create-preset-family_default"
                      onClick={() => setPresetChoice('family_default')}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPresetChoice('family_default');
                        }
                      }}
                      className={`yp-touch-target flex flex-col rounded-xl border p-3.5 text-left transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? 'border-primary bg-primary/[0.04] shadow-sm'
                          : 'border-border/75 bg-background hover:border-primary/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`inline-flex items-center gap-1.5 min-w-0 ${
                            selected ? 'text-primary' : 'text-foreground'
                          }`}
                        >
                          {PRESET_ICON.family_default}
                          <span className="text-[14px] font-semibold truncate">
                            跟随家族默认
                          </span>
                        </div>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium leading-tight ${
                            selected
                              ? 'bg-emerald-600 text-white'
                              : 'bg-primary text-primary-foreground'
                          }`}
                        >
                          {selected ? '已选' : '推荐'}
                        </span>
                      </div>

                      <div className="mt-2.5 h-[76px] w-full overflow-hidden rounded-lg border border-border/60 bg-[var(--surface-subtle)] p-1.5">
                        {PRESET_MINI_THUMBNAIL[familyPreset.id] ??
                          PRESET_MINI_THUMBNAIL.euler}
                      </div>

                      <div className="mt-2.5 text-[13px] font-medium text-foreground">
                        当前：{familyPreset.name} ·{' '}
                        {bindingLabel(familyLayout.bindingStyle)}
                        {openDirectionLabel(familyLayout.openDirection)}
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground line-clamp-2">
                        自动同步家族体例与排版规则，适合多卷丛书统一风格。
                      </p>
                    </div>
                  );
                })()}

                {/* 卡片 2-4：欧式 / 苏式 / 现代书籍 */}
                {BOOK_STYLE_PRESETS.map((preset) => {
                  const selected = presetChoice === preset.id;
                  return (
                    <div
                      key={preset.id}
                      role="radio"
                      aria-checked={selected}
                      tabIndex={0}
                      data-testid={`book-create-preset-${preset.id}`}
                      onClick={() => setPresetChoice(preset.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setPresetChoice(preset.id);
                        }
                      }}
                      className={`yp-touch-target flex flex-col rounded-xl border p-3.5 text-left transition-all cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                        selected
                          ? 'border-primary bg-primary/[0.04] shadow-sm'
                          : 'border-border/75 bg-background hover:border-primary/45'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div
                          className={`inline-flex items-center gap-1.5 min-w-0 ${
                            selected ? 'text-primary' : 'text-foreground'
                          }`}
                        >
                          {PRESET_ICON[preset.id] ?? PRESET_ICON.modern_double}
                          <span className="text-[14px] font-semibold truncate">
                            {preset.name}
                          </span>
                        </div>
                        {selected && (
                          <span className="shrink-0 rounded-full px-2 py-0.5 text-[12px] font-medium leading-tight bg-emerald-600 text-white">
                            已选
                          </span>
                        )}
                      </div>

                      <div className="mt-2.5 h-[76px] w-full overflow-hidden rounded-lg border border-border/60 bg-[var(--surface-subtle)] p-1.5">
                        {PRESET_MINI_THUMBNAIL[preset.id] ??
                          PRESET_MINI_THUMBNAIL.modern_double}
                      </div>

                      <div className="mt-2.5 text-[13px] font-medium text-foreground">
                        {preset.subtitle}
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground line-clamp-2">
                        {preset.description}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* 底部操作条（移动端与长表单底部直达） */}
            <div className="flex items-center justify-end gap-2.5 pb-4">
              <Button
                type="button"
                variant="outline"
                onClick={handleBack}
                disabled={submitting}
                className="yp-touch-target"
              >
                取消
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                data-testid="book-create-submit"
                className="yp-touch-target gap-1.5"
              >
                {submitting ? (
                  <Loader2 size={14} className="animate-spin" aria-hidden="true" />
                ) : (
                  <BookPlus size={14} aria-hidden="true" />
                )}
                <span>创建谱书</span>
              </Button>
            </div>
          </div>

          {/* 右栏：实时封面与版式预览 */}
          <aside
            aria-label="实时封面预览"
            className="lg:sticky lg:top-6 rounded-xl border border-border bg-card p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[14px] font-semibold text-foreground">
                封面预览
              </span>
              <span
                data-testid="book-create-preview-mode-badge"
                className="rounded-full bg-[var(--surface-subtle)] px-2.5 py-0.5 text-[12px] font-medium text-muted-foreground"
              >
                {selectedPreset
                  ? `单册谱例 · ${selectedPreset.name}`
                  : `跟随家族 · ${familyPreset.name}`}
              </span>
            </div>

            <div className="flex items-center justify-center rounded-lg border border-border/60 bg-[var(--surface-subtle)] py-6 px-4">
              {coverPage ? (
                <div
                  className="shadow-md overflow-hidden rounded-[2px] bg-white"
                  style={{
                    width: PREVIEW_BASE_WIDTH,
                    height: coverHeightPx,
                  }}
                >
                  <CompiledPageRenderer
                    page={coverPage}
                    book={previewBook}
                    layout={composedLayout}
                    resolvedHall={project?.hallName || ''}
                  />
                </div>
              ) : (
                <div className="text-[13px] text-muted-foreground">
                  暂无封面预览
                </div>
              )}
            </div>

            {/* 版式特征摘要 */}
            <dl className="grid grid-cols-2 gap-2.5 text-[12px]">
              <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
                <dt className="text-muted-foreground">装订方式</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {bindingLabel(composedLayout.bindingStyle)}
                </dd>
              </div>
              <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
                <dt className="text-muted-foreground">翻阅方向</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {openDirectionLabel(resolvedOptions.openDirection)}
                </dd>
              </div>
              <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
                <dt className="text-muted-foreground">纸张规格</dt>
                <dd className="mt-0.5 font-medium text-foreground">
                  {paperSizeLabel(composedLayout.paperSize)}
                </dd>
              </div>
              <div className="rounded-lg bg-[var(--surface-subtle)] px-3 py-2">
                <dt className="text-muted-foreground">起始页码</dt>
                <dd className="mt-0.5 font-medium text-foreground tabular-nums">
                  第 {normalizeStartPageNo(startPageNo)} 页
                </dd>
              </div>
            </dl>
          </aside>
        </form>
      </div>
    </div>
  );
};

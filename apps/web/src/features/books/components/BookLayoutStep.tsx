import { isImeComposingEvent } from '@/lib/ime';
import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookmarkPlus,
  Check,
  ChevronDown,
  ChevronUp,
  FileCheck2,
  LayoutTemplate,
  Pencil,
  Printer,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import {
  BINDING_LABELS,
  LINEAGE_STYLE_LABELS,
  PAPER_SIZE_LABELS,
  formatBanxinText,
} from '../bookFormat';
import { generateProofHtmlDocument } from '../bookProofHtml';
import {
  BOOK_TEMPLATE_GROUP_LABELS,
  BUILTIN_BOOK_TEMPLATES,
  isBookTemplateApplied,
  type BookTemplatePreset,
} from '../domain/bookTemplates';
import type {
  BookEdition,
  BookLayoutConfig,
  BookRecord,
} from '../types';
import { BookPageViewer, clampPageIndex } from './BookPageViewer';
import { BookRightPanel } from './BookRightPanel';

export interface BookLayoutStepProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  customTemplates: BookTemplatePreset[];
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onApplyTemplate: (template: BookTemplatePreset) => void;
  onSaveCurrentAsTemplate: (name: string) => void;
  onRenameCustomTemplate: (id: string, name: string) => void;
  onDeleteCustomTemplate: (id: string) => void;
  onPrintPdf: () => void;
  onPrevStep: () => void;
  onNextStep: () => void;
}

type PreviewDisplayMode = 'pages' | 'cover' | 'proof';

const BUILTIN_GROUPS = ['cover', 'prose', 'lineage'] as const;

/** 封面字段级显示开关（ADR-0100）：key 与 BookLayoutConfig 字段名一致。 */
const COVER_FIELD_SWITCHES = [
  { key: 'showCoverHallName', label: '堂号 / 家族' },
  { key: 'showCoverVolume', label: '卷次' },
  { key: 'showCoverEditor', label: '编修者' },
  { key: 'showCoverCompilationDate', label: '编修年份' },
] as const satisfies ReadonlyArray<{
  key: keyof Pick<
    BookLayoutConfig,
    | 'showCoverHallName'
    | 'showCoverVolume'
    | 'showCoverEditor'
    | 'showCoverCompilationDate'
  >;
  label: string;
}>;

const BORDER_OPTIONS = [
  { value: 'double', label: '双边框（古籍）' },
  { value: 'single', label: '单边框' },
  { value: 'none', label: '无边框' },
] as const;

const DENSITY_OPTIONS = [
  { value: 'loose', label: '疏朗' },
  { value: 'standard', label: '标准' },
  { value: 'compact', label: '紧凑' },
] as const;

const FONT_OPTIONS = [
  { value: 'song', label: '宋体' },
  { value: 'kai', label: '楷体' },
  { value: 'fangsong', label: '仿宋' },
  { value: 'hei', label: '黑体' },
] as const;

const FISHTAIL_OPTIONS = [
  { value: 'black', label: '黑鱼尾' },
  { value: 'white', label: '白鱼尾' },
  { value: 'double', label: '双鱼尾' },
  { value: 'none', label: '无鱼尾' },
] as const;

const PAGE_NUMBER_OPTIONS = [
  { value: 'chinese', label: '汉字〇〇一' },
  { value: 'arabic', label: '阿拉伯数字' },
] as const;

const TemplateMiniature: React.FC<{ template: BookTemplatePreset }> = ({
  template,
}) => {
  const isVertical = template.isVerticalPreview;
  return (
    <div
      aria-hidden="true"
      className="w-11 h-[60px] shrink-0 rounded-[3px] border border-border/80 bg-[#fffdf8] dark:bg-[var(--surface-subtle)] text-[#1f1a14] dark:text-foreground overflow-hidden flex items-center justify-center p-1"
    >
      {isVertical ? (
        <div className="w-full h-full border border-double border-current/40 flex flex-row-reverse justify-between p-1">
          <span
            className="text-[9px] font-bold tracking-[0.15em] truncate"
            style={{ writingMode: 'vertical-rl' }}
          >
            {template.name.slice(0, 4)}
          </span>
          <span
            className="text-[7px] opacity-60 truncate"
            style={{ writingMode: 'vertical-rl' }}
          >
            {template.previewBadge}
          </span>
        </div>
      ) : (
        <div className="w-full h-full border border-current/30 flex flex-col justify-between p-1">
          <span className="text-[8px] font-bold truncate">{template.name.slice(0, 4)}</span>
          <span className="text-[7px] opacity-60 truncate">{template.previewBadge}</span>
        </div>
      )}
    </div>
  );
};

export const BookLayoutStep: React.FC<BookLayoutStepProps> = ({
  book,
  edition,
  resolvedHall,
  customTemplates,
  onLayoutPatch,
  onApplyTemplate,
  onSaveCurrentAsTemplate,
  onRenameCustomTemplate,
  onDeleteCustomTemplate,
  onPrintPdf,
  onPrevStep,
  onNextStep,
}) => {
  const [displayMode, setDisplayMode] = useState<PreviewDisplayMode>('pages');
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [newTemplateName, setNewTemplateName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renamingValue, setRenamingValue] = useState('');
  const isImeComposingRef = useRef(false);

  const pages = edition.pages ?? [];
  const safePageIndex = clampPageIndex(activePageIndex, pages.length);
  const layout = book.layoutConfig;
  const resolvedBookTitle = book.headerName || book.bookName;
  const resolvedVolume = book.volumeNo || '卷一';

  const proofHtml = useMemo(() => {
    if (displayMode !== 'proof') return '';
    return generateProofHtmlDocument(book, edition, 'proof');
  }, [displayMode, book, edition]);

  const groupedBuiltinTemplates = useMemo(
    () =>
      BUILTIN_GROUPS.map((group) => ({
        group,
        label: BOOK_TEMPLATE_GROUP_LABELS[group],
        items: BUILTIN_BOOK_TEMPLATES.filter((tpl) => tpl.group === group),
      })).filter((section) => section.items.length > 0),
    [],
  );

  const proofBanxinText =
    displayMode === 'proof'
      ? formatBanxinText({
          bookName: resolvedBookTitle,
          volumeNo: resolvedVolume,
          pageNo: pages[safePageIndex]?.pageNo ?? 1,
          hallName: resolvedHall,
          showHeaderName: layout.showHeaderName,
          showHallName: layout.showHallName,
          pageNumberStyle: layout.pageNumberStyle,
        })
      : '';

  const handleConfirmSaveTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newTemplateName.trim();
    if (!trimmed) return;
    onSaveCurrentAsTemplate(trimmed);
    setNewTemplateName('');
    setSavingTemplate(false);
  };

  const handleConfirmRename = (id: string) => {
    const trimmed = renamingValue.trim();
    if (trimmed) onRenameCustomTemplate(id, trimmed);
    setRenamingId(null);
    setRenamingValue('');
  };

  const renderTemplateCard = (tpl: BookTemplatePreset) => {
    const applied = isBookTemplateApplied(layout, tpl);
    return (
      <div
        key={tpl.id}
        className={`rounded-lg border transition-colors ${
          applied
            ? 'border-primary bg-primary/[0.04]'
            : 'border-border bg-card hover:border-primary/50'
        }`}
      >
        <button
          type="button"
          onClick={() => onApplyTemplate(tpl)}
          aria-pressed={applied}
          className="yp-touch-target w-full p-2 flex items-start gap-2 text-left cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <TemplateMiniature template={tpl} />
          <div className="min-w-0 flex-1 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1">
              <span className="text-[12px] font-semibold text-foreground">
                {tpl.name}
              </span>
              {tpl.isRecommended && (
                <span className="px-1 py-0.5 rounded bg-primary/10 text-primary text-[12px] font-medium">
                  推荐
                </span>
              )}
              {applied && (
                <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[12px] font-medium">
                  <Check size={10} /> 当前使用
                </span>
              )}
            </div>
            <p className="text-[12px] leading-relaxed text-muted-foreground line-clamp-2">
              {tpl.description}
            </p>
          </div>
        </button>

        {tpl.isCustom && (
          <div className="border-t border-border/70 px-2 py-1 flex items-center justify-end gap-1.5">
            {renamingId === tpl.id ? (
              <>
                <input
                  type="text"
                  value={renamingValue}
                  onChange={(e) => setRenamingValue(e.target.value)}
                  onCompositionStart={() => {
                    isImeComposingRef.current = true;
                  }}
                  onCompositionEnd={() => {
                    isImeComposingRef.current = false;
                  }}
                  onKeyDown={(e) => {
                    if (isImeComposingEvent(e, isImeComposingRef.current)) return;
                    if (e.key === 'Enter') handleConfirmRename(tpl.id);
                    if (e.key === 'Escape') setRenamingId(null);
                  }}
                  autoFocus
                  aria-label={`重命名模板 ${tpl.name}`}
                  className="yp-touch-target flex-1 h-6 px-1.5 text-[12px] rounded border border-primary bg-background focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleConfirmRename(tpl.id)}
                  aria-label="确认重命名"
                  className="yp-touch-target h-6 w-6 rounded bg-primary text-primary-foreground flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Check size={11} />
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setRenamingId(tpl.id);
                    setRenamingValue(tpl.name);
                  }}
                  className="yp-touch-target inline-flex items-center gap-0.5 text-[12px] text-muted-foreground hover:text-primary cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Pencil size={10} /> 重命名
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteCustomTemplate(tpl.id)}
                  className="yp-touch-target inline-flex items-center gap-0.5 text-[12px] text-muted-foreground hover:text-destructive cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <Trash2 size={10} /> 删除
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-background">
      <div className="min-h-11 px-4 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <div className="inline-flex items-center rounded-md border border-border bg-background p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setDisplayMode('pages')}
              aria-pressed={displayMode === 'pages'}
              className={`yp-touch-target h-6 px-2.5 rounded text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                displayMode === 'pages'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <LayoutTemplate size={12} /> 分页浏览
            </button>
            <button
              type="button"
              onClick={() => {
                setActivePageIndex(0);
                setDisplayMode('cover');
              }}
              aria-pressed={displayMode === 'cover'}
              className={`yp-touch-target h-6 px-2.5 rounded text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                displayMode === 'cover'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <BookMarked size={12} /> 封面确认
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('proof')}
              aria-pressed={displayMode === 'proof'}
              className={`yp-touch-target h-6 px-2.5 rounded text-[12px] font-medium flex items-center gap-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                displayMode === 'proof'
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <FileCheck2 size={12} /> 印刷校样
            </button>
          </div>
          <span className="text-[12px] text-muted-foreground hidden md:inline truncate">
            {displayMode === 'cover'
              ? '封面预览与印刷校样、导出 PDF 同源 · 生成谱书版本时随快照固化'
              : `共 ${pages.length} 页 · 实时预览与导出 PDF 同源`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrintPdf}
            className="yp-touch-target h-8 px-2.5 gap-1.5 text-[12px]"
          >
            <Printer size={13} /> 导出 PDF
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onPrevStep}
            className="yp-touch-target h-8 px-2.5 gap-1.5 text-[12px]"
          >
            <ArrowLeft size={13} /> 上一步
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onNextStep}
            className="yp-touch-target h-8 px-3 gap-1.5 text-[12px]"
          >
            下一步：生成谱书 <ArrowRight size={13} />
          </Button>
        </div>
      </div>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <aside
          aria-label="版式预设与高级参数"
          className="w-full lg:w-[296px] shrink-0 border-b lg:border-b-0 lg:border-r border-border bg-card flex flex-col min-h-0 max-h-[42vh] lg:max-h-none"
        >
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-4">
            <section
              aria-label="封面字段显示设置"
              className="space-y-2 rounded-lg border border-primary/25 bg-primary/[0.03] p-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold text-foreground inline-flex items-center gap-1.5">
                  <BookMarked size={13} className="text-primary shrink-0" />
                  封面字段
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setActivePageIndex(0);
                    setDisplayMode('cover');
                  }}
                  className="yp-touch-target text-[12px] font-medium text-primary hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  查看封面大图
                </button>
              </div>
              <p className="text-[12px] text-muted-foreground leading-relaxed">
                勾选的字段将显示在封面；关闭后封面与印刷版同步隐藏。封面随谱书版本快照固化。
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {COVER_FIELD_SWITCHES.map(({ key, label }) => (
                  <label
                    key={key}
                    className="flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={layout[key] !== false}
                      onChange={(e) =>
                        onLayoutPatch({ [key]: e.target.checked })
                      }
                    />
                    {label}
                  </label>
                ))}
              </div>
            </section>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-[12px] font-semibold text-foreground">
                  版式预设
                </h3>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  可用 {BUILTIN_BOOK_TEMPLATES.length} 套
                </span>
              </div>
              {groupedBuiltinTemplates.map((section) => (
                <div key={section.group} className="space-y-1.5">
                  <div className="text-[12px] font-medium text-muted-foreground">
                    {section.label}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                    {section.items.map(renderTemplateCard)}
                  </div>
                </div>
              ))}
            </div>

            <div className="space-y-2 border-t border-border/70 pt-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[12px] font-semibold text-foreground">
                  我的收藏
                </h3>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  {customTemplates.length}
                </span>
              </div>
              {savingTemplate ? (
                <form
                  onSubmit={handleConfirmSaveTemplate}
                  className="flex gap-1.5"
                >
                  <input
                    type="text"
                    value={newTemplateName}
                    onChange={(e) => setNewTemplateName(e.target.value)}
                    placeholder="输入模板名称…"
                    autoFocus
                    maxLength={24}
                    aria-label="新模板名称"
                    className="yp-touch-target flex-1 h-7 px-2 text-[12px] rounded-md border border-border bg-background focus:outline-none focus:border-primary"
                  />
                  <button
                    type="submit"
                    className="yp-touch-target h-7 px-2 rounded-md bg-primary text-primary-foreground text-[12px] font-medium cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    保存
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setNewTemplateName(`${resolvedHall || book.bookName}版式`);
                    setSavingTemplate(true);
                  }}
                  className="yp-touch-target w-full h-8 rounded-md border border-dashed border-primary/50 text-primary hover:bg-primary/[0.05] text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <BookmarkPlus size={13} /> 收藏当前版式为模板
                </button>
              )}
              {customTemplates.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-1.5">
                  {customTemplates.map(renderTemplateCard)}
                </div>
              )}
            </div>

            <div className="border-t border-border/70 pt-3">
              <button
                type="button"
                aria-expanded={advancedOpen}
                onClick={() => setAdvancedOpen((v) => !v)}
                className="yp-touch-target w-full flex items-center justify-between text-[12px] font-semibold text-foreground cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
              >
                <span>高级参数设置</span>
                {advancedOpen ? (
                  <ChevronUp size={14} />
                ) : (
                  <ChevronDown size={14} />
                )}
              </button>
              {advancedOpen && (
                <div className="mt-3 grid grid-cols-2 gap-2.5">
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>装帧方式</span>
                    <FormSelect
                      size="sm"
                      value={layout.bindingStyle}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          bindingStyle: v as BookLayoutConfig['bindingStyle'],
                        })
                      }
                      className="w-full bg-background"
                      options={[
                        { value: 'thread', label: BINDING_LABELS.thread },
                        { value: 'hardcover', label: BINDING_LABELS.hardcover },
                      ]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>谱系排法</span>
                    <FormSelect
                      size="sm"
                      value={layout.lineageStyle}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          lineageStyle: v as BookLayoutConfig['lineageStyle'],
                        })
                      }
                      className="w-full bg-background"
                      options={[
                        { value: 'euler', label: LINEAGE_STYLE_LABELS.euler },
                        { value: 'su', label: LINEAGE_STYLE_LABELS.su },
                        {
                          value: 'modern_double',
                          label: LINEAGE_STYLE_LABELS.modern_double,
                        },
                      ]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>纸张规格</span>
                    <FormSelect
                      size="sm"
                      value={layout.paperSize}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          paperSize: v as BookLayoutConfig['paperSize'],
                        })
                      }
                      className="w-full bg-background"
                      options={[
                        { value: 'thread_185x290', label: '标准线装' },
                        { value: 'a4_210x297', label: 'A4 精装' },
                        { value: 'k16_185x260', label: '传统十六开' },
                      ]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>边框样式</span>
                    <FormSelect
                      size="sm"
                      value={layout.borderStyle}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          borderStyle: v as BookLayoutConfig['borderStyle'],
                        })
                      }
                      className="w-full bg-background"
                      options={[...BORDER_OPTIONS]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>正文字体</span>
                    <FormSelect
                      size="sm"
                      value={layout.fontFamily}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          fontFamily: v as BookLayoutConfig['fontFamily'],
                        })
                      }
                      className="w-full bg-background"
                      options={[...FONT_OPTIONS]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>排版密度</span>
                    <FormSelect
                      size="sm"
                      value={layout.density}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          density: v as BookLayoutConfig['density'],
                        })
                      }
                      className="w-full bg-background"
                      options={[...DENSITY_OPTIONS]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>鱼尾样式</span>
                    <FormSelect
                      size="sm"
                      value={layout.fishtailStyle}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          fishtailStyle:
                            v as BookLayoutConfig['fishtailStyle'],
                        })
                      }
                      className="w-full bg-background"
                      options={[...FISHTAIL_OPTIONS]}
                    />
                  </label>
                  <label className="space-y-1 text-[12px] text-muted-foreground">
                    <span>页码样式</span>
                    <FormSelect
                      size="sm"
                      value={layout.pageNumberStyle}
                      onValueChange={(v) =>
                        onLayoutPatch({
                          pageNumberStyle:
                            v as BookLayoutConfig['pageNumberStyle'],
                        })
                      }
                      className="w-full bg-background"
                      options={[...PAGE_NUMBER_OPTIONS]}
                    />
                  </label>
                  <label className="flex items-center gap-1.5 text-[12px] text-foreground col-span-2">
                    <input
                      type="checkbox"
                      checked={layout.showHeaderName}
                      onChange={(e) =>
                        onLayoutPatch({ showHeaderName: e.target.checked })
                      }
                    />
                    显示谱眉名称
                  </label>
                  <label className="flex items-center gap-1.5 text-[12px] text-foreground col-span-2">
                    <input
                      type="checkbox"
                      checked={layout.showHallName}
                      onChange={(e) =>
                        onLayoutPatch({ showHallName: e.target.checked })
                      }
                    />
                    显示堂号
                  </label>
                </div>
              )}
            </div>
          </div>
          <div className="px-3 py-2 border-t border-border/70 text-[12px] text-muted-foreground shrink-0">
            当前规格：{PAPER_SIZE_LABELS[layout.paperSize]}
          </div>
        </aside>

        <main className="flex-1 min-w-0 min-h-[320px] lg:min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          {displayMode === 'proof' ? (
            <>
              <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
                <span>印刷同源校样（与导出 PDF 完全一致）</span>
                <span className="font-medium text-foreground/80">
                  版心示例：{proofBanxinText}
                </span>
              </div>
              <iframe
                title="印刷预览（与谱书 PDF 同源）"
                srcDoc={proofHtml}
                className="flex-1 w-full border-0 bg-[#f3f1ec]"
              />
            </>
          ) : displayMode === 'cover' ? (
            <>
              <div className="h-8 px-4 border-b border-border bg-background/80 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
                <span>封面确认 · 所见即所得（与导出 PDF 同源）</span>
                <span className="font-medium text-foreground/80">
                  生成谱书版本时固化当前封面
                </span>
              </div>
              <BookPageViewer
                book={book}
                pages={pages}
                layout={layout}
                resolvedHall={resolvedHall}
                activePageIndex={0}
                onPageIndexChange={() => undefined}
                resetKey={`cover-${book.id}`}
                keyboardNavigation={false}
              />
            </>
          ) : (
            <BookPageViewer
              book={book}
              pages={pages}
              layout={layout}
              resolvedHall={resolvedHall}
              activePageIndex={safePageIndex}
              onPageIndexChange={setActivePageIndex}
              resetKey={book.id}
              keyboardNavigation={displayMode === 'pages'}
            />
          )}
        </main>

        <BookRightPanel
          bookName={resolvedBookTitle}
          volumeNo={resolvedVolume}
          hallName={resolvedHall}
          layoutConfig={layout}
          pages={pages}
          activePageIndex={safePageIndex}
          customTemplates={customTemplates}
          hideTemplates
          onSelectPage={(idx) => {
            setActivePageIndex(idx);
            if (displayMode === 'proof') setDisplayMode('pages');
          }}
          onApplyTemplate={onApplyTemplate}
          onSaveCurrentAsTemplate={onSaveCurrentAsTemplate}
          onRenameCustomTemplate={onRenameCustomTemplate}
          onDeleteCustomTemplate={onDeleteCustomTemplate}
          className="hidden xl:flex"
        />
      </div>
    </div>
  );
};

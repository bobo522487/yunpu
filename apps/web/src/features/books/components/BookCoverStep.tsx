import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Check,
  Printer,
  Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { sanitizeVolumeNo } from '../bookFormat';
import {
  buildArchiveCode,
  formatDateWithGanzhi,
  isFieldHidden,
} from '../domain/bookCover';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import type {
  BookEdition,
  BookFrontMatterStyle,
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
  BookRecord,
  CompiledPage,
} from '../types';
import { CompiledPageRenderer, getBookFontStack } from './CompiledPageRenderer';
import {
  FRONT_MATTER_TABS,
  PAIRED_FRONT_MATTER_TEMPLATES,
  toggleHiddenField,
  type FrontMatterTabId,
} from './frontMatterFields';

export interface BookCoverStepProps {
  book: BookRecord;
  edition: BookEdition;
  resolvedHall: string;
  bookSeq?: number;
  onLayoutPatch: (patch: Partial<BookLayoutConfig>) => void;
  onUpdateBookMeta: (patch: Partial<BookMetaInput>) => void;
  onPrintPdf: () => void;
  onNextStep: () => void;
}

const VIRTUAL_PAGE_W = 518;
const VIRTUAL_PAGE_H = 728;
const SPREAD_GAP_PX = 20;

interface FieldRowProps {
  label: string;
  htmlFor: string;
  visibilityKey?: string;
  visible?: boolean;
  onToggleVisible?: (next: boolean) => void;
  action?: React.ReactNode;
  children: React.ReactNode;
}

const FieldRow: React.FC<FieldRowProps> = ({
  label,
  htmlFor,
  visibilityKey,
  visible = true,
  onToggleVisible,
  action,
  children,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between gap-2">
      <label
        htmlFor={htmlFor}
        className="text-[12px] font-medium text-foreground"
      >
        {label}
      </label>
      <div className="flex items-center gap-2 shrink-0">
        {action}
        {visibilityKey && onToggleVisible && (
          <label className="yp-touch-target inline-flex items-center gap-1.5 text-[12px] text-muted-foreground hover:text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={visible}
              onChange={(e) => onToggleVisible(e.target.checked)}
              aria-label={`显示${label}`}
              className="h-3.5 w-3.5 accent-primary cursor-pointer"
            />
            <span>显示</span>
          </label>
        )}
      </div>
    </div>
    {children}
  </div>
);

interface ScaledPageCardProps {
  label: string;
  page: CompiledPage;
  book: BookRecord;
  resolvedHall: string;
  highlightedField: string | null;
  scale: number;
  fontFamilyCss: string;
}

const ScaledPageCard: React.FC<ScaledPageCardProps> = ({
  label,
  page,
  book,
  resolvedHall,
  highlightedField,
  scale,
  fontFamilyCss,
}) => {
  const scaledW = Math.round(VIRTUAL_PAGE_W * scale);
  const scaledH = Math.round(VIRTUAL_PAGE_H * scale);

  return (
    <div className="flex flex-col items-center gap-2 shrink-0">
      <div
        className="relative overflow-hidden rounded-[4px] border border-border/90 shadow-[0_6px_22px_rgba(15,23,42,0.10)] bg-[#fffdf8]"
        style={{ width: scaledW, height: scaledH }}
      >
        <div
          className="origin-top-left flex flex-col"
          style={{
            width: VIRTUAL_PAGE_W,
            height: VIRTUAL_PAGE_H,
            transform: `scale(${scale})`,
            fontFamily: fontFamilyCss,
          }}
        >
          <CompiledPageRenderer
            page={page}
            book={book}
            layout={book.layoutConfig}
            resolvedHall={resolvedHall}
            highlightedField={highlightedField}
          />
        </div>
      </div>
      <span className="text-[12px] text-muted-foreground font-medium">
        {label}
      </span>
    </div>
  );
};

interface PairedTemplateCardsProps {
  activeTab: FrontMatterTabId;
  activeStyle: BookFrontMatterStyle;
  onSelectStyle: (style: BookFrontMatterStyle) => void;
  compact?: boolean;
}

const EMPTY_PUBLISHING_META: BookPublishingMeta = {};

const PairedTemplateCards: React.FC<PairedTemplateCardsProps> = ({
  activeTab,
  activeStyle,
  onSelectStyle,
  compact = false,
}) => {
  const optionRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const handleRadioKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowUp'
    ) {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
      const total = PAIRED_FRONT_MATTER_TEMPLATES.length;
      const nextTpl = PAIRED_FRONT_MATTER_TEMPLATES[(idx + delta + total) % total];
      onSelectStyle(nextTpl.style);
      optionRefs.current[nextTpl.style]?.focus();
    }
  };

  return (
  <div
    className={compact ? 'grid grid-cols-2 gap-2' : 'flex flex-col gap-2.5'}
    role="radiogroup"
    aria-label={activeTab === 'cover' ? '封面组成对模板' : '扉页组成对模板'}
  >
    {PAIRED_FRONT_MATTER_TEMPLATES.map((tpl, idx) => {
      const selected = activeStyle === tpl.style;
      const isTrad = tpl.style === 'traditional';
      return (
        <button
          key={tpl.style}
          ref={(el) => {
            optionRefs.current[tpl.style] = el;
          }}
          type="button"
          role="radio"
          aria-checked={selected}
          tabIndex={selected ? 0 : -1}
          onClick={() => onSelectStyle(tpl.style)}
          onKeyDown={(e) => handleRadioKeyDown(e, idx)}
          className={`yp-touch-target text-left rounded-lg border p-2.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
            selected
              ? 'border-primary bg-primary/[0.05] ring-1 ring-primary/20'
              : 'border-border bg-background hover:border-primary/45'
          }`}
        >
          {/* 成对双页微缩示意 */}
          <div className="flex items-center justify-center gap-1.5 mb-2 py-1.5 px-1 rounded bg-[var(--surface-subtle)] border border-border/60">
            {[0, 1].map((idx) => (
              <div
                key={idx}
                className="w-[38px] h-[52px] rounded-[2px] shadow-xs flex flex-col items-center justify-between p-1.5"
                style={{
                  backgroundColor: tpl.surfaceBg,
                  color: tpl.inkColor,
                  border: isTrad
                    ? '2px double rgba(43,33,24,0.65)'
                    : '1px solid rgba(31,41,51,0.18)',
                }}
              >
                <div
                  className="w-full h-full flex flex-col items-center justify-between py-0.5"
                  style={{
                    borderTop: isTrad ? 'none' : '1px solid rgba(31,41,51,0.55)',
                    borderBottom: isTrad
                      ? 'none'
                      : '1px solid rgba(31,41,51,0.55)',
                  }}
                >
                  <span className="block w-4 h-[2px] bg-current opacity-35 rounded-full" />
                  {isTrad && idx === (activeTab === 'cover' ? 1 : 0) ? (
                    <span className="block w-[4px] h-5 bg-current opacity-75 rounded-full" />
                  ) : (
                    <div className="w-full flex flex-col items-center gap-0.5">
                      <span className="block w-5 h-[2.5px] bg-current opacity-70 rounded-full" />
                      <span className="block w-3.5 h-[1.5px] bg-current opacity-40 rounded-full" />
                    </div>
                  )}
                  <span className="block w-3 h-[1.5px] bg-current opacity-35 rounded-full" />
                </div>
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between gap-1">
            <span className="text-[12px] font-semibold text-foreground">
              {tpl.name}
            </span>
            {selected && (
              <span className="inline-flex items-center gap-0.5 text-[12px] font-medium text-primary">
                <Check size={12} /> 已选
              </span>
            )}
          </div>
          <p className="text-[12px] text-muted-foreground mt-0.5 leading-snug">
            {tpl.subtitle}
          </p>
        </button>
      );
    })}
  </div>
  );
};

/**
 * 谱书生成第一步「封面与扉页」（ADR-0102）：
 * 双标签（封面 · 封底 / 扉页 · 版权）三栏成对配置器，所见即所得且与印刷校样、导出 PDF、小程序阅读同源。
 */
export const BookCoverStep: React.FC<BookCoverStepProps> = ({
  book,
  resolvedHall,
  bookSeq = 1,
  onLayoutPatch,
  onUpdateBookMeta,
  onPrintPdf,
  onNextStep,
}) => {
  const [activeTab, setActiveTab] = useState<FrontMatterTabId>('cover');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<FrontMatterTabId, HTMLButtonElement | null>>({
    cover: null,
    title: null,
  });
  const isVolumeComposingRef = useRef(false);
  const [bookNameDraft, setBookNameDraft] = useState<string | null>(null);
  const [hallNameDraft, setHallNameDraft] = useState<string | null>(null);
  const [volumeNoDraft, setVolumeNoDraft] = useState<string | null>(null);
  const [editorDraft, setEditorDraft] = useState<string | null>(null);
  const [stageSize, setStageSize] = useState({ width: 780, height: 560 });

  useEffect(() => {
    const el = stageRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout = book.layoutConfig;
  const pub: BookPublishingMeta =
    layout.publishingMeta ?? EMPTY_PUBLISHING_META;
  const hiddenFields = pub.hiddenFields;

  const previewBook = useMemo<BookRecord>(() => {
    if (
      bookNameDraft === null &&
      hallNameDraft === null &&
      volumeNoDraft === null &&
      editorDraft === null
    ) {
      return book;
    }
    return {
      ...book,
      bookName: bookNameDraft !== null ? bookNameDraft : book.bookName,
      hallName: hallNameDraft !== null ? hallNameDraft : book.hallName,
      volumeNo: volumeNoDraft !== null ? volumeNoDraft : book.volumeNo,
      editor: editorDraft !== null ? editorDraft : book.editor,
    };
  }, [book, bookNameDraft, hallNameDraft, volumeNoDraft, editorDraft]);

  const frontMatter = useMemo(
    () => buildFrontMatterPages(previewBook, { resolvedHall }),
    [previewBook, resolvedHall],
  );

  const fontFamilyCss = getBookFontStack(layout.fontFamily);

  const spreadScale = useMemo(() => {
    const padX = 40;
    const padY = 60;
    const availW = Math.max(240, stageSize.width - padX);
    const availH = Math.max(240, stageSize.height - padY);
    const twoPageW = VIRTUAL_PAGE_W * 2 + SPREAD_GAP_PX;
    const byWidth = availW / twoPageW;
    const byHeight = availH / VIRTUAL_PAGE_H;
    return Math.max(0.28, Math.min(0.88, byWidth, byHeight));
  }, [stageSize]);

  const patchPublishingMeta = useCallback(
    (patch: Partial<BookPublishingMeta>) => {
      onLayoutPatch({
        publishingMeta: {
          ...pub,
          ...patch,
        },
      });
    },
    [onLayoutPatch, pub],
  );

  const handleToggleField = useCallback(
    (fieldKey: string, visible: boolean) => {
      let baseHidden: readonly string[] | undefined = hiddenFields;
      if (baseHidden === undefined) {
        const seeded: string[] = [];
        if (layout.showCoverHallName === false) {
          seeded.push('cover.hall', 'cover.junwang');
        }
        if (layout.showCoverVolume === false) {
          seeded.push('cover.volume');
        }
        baseHidden = seeded;
      }
      const nextHidden = toggleHiddenField(baseHidden, fieldKey, visible);
      // 同步清理旧封面开关字段，确保新老快照读口径一致
      const layoutPatch: Partial<BookLayoutConfig> = {
        publishingMeta: {
          ...pub,
          hiddenFields: nextHidden,
        },
      };
      if (fieldKey === 'cover.hall') layoutPatch.showCoverHallName = visible;
      if (fieldKey === 'cover.volume') layoutPatch.showCoverVolume = visible;
      onLayoutPatch(layoutPatch);
    },
    [
      hiddenFields,
      layout.showCoverHallName,
      layout.showCoverVolume,
      onLayoutPatch,
      pub,
    ],
  );

  const handleSelectStyle = useCallback(
    (style: BookFrontMatterStyle) => {
      patchPublishingMeta({
        pageTemplates: {
          ...(pub.pageTemplates ?? {}),
          [activeTab]: style,
        },
      });
    },
    [activeTab, patchPublishingMeta, pub.pageTemplates],
  );

  const handleAutoArchiveCode = useCallback(() => {
    const code = buildArchiveCode(book.compilationDate, bookSeq);
    patchPublishingMeta({ archiveCode: code });
  }, [book.compilationDate, bookSeq, patchPublishingMeta]);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const nextTab: FrontMatterTabId =
        activeTab === 'cover' ? 'title' : 'cover';
      setActiveTab(nextTab);
      setFocusedField(null);
      tabRefs.current[nextTab]?.focus();
    }
  };

  const activeStyle =
    activeTab === 'cover' ? frontMatter.coverStyle : frontMatter.titleStyle;
  const activeGroupVisible =
    activeTab === 'cover'
      ? frontMatter.showCoverPage
      : frontMatter.showTitlePage;

  // 封面组：左封底（封四）、右封面（封一）；扉页组：左扉页正面、右扉页背面（版权/牌记）
  const [leftPage, rightPage] =
    activeTab === 'cover'
      ? [frontMatter.coverSpread[1], frontMatter.coverSpread[0]]
      : [frontMatter.titleSpread[0], frontMatter.titleSpread[1]];
  const activeTabDef =
    FRONT_MATTER_TABS.find((t) => t.id === activeTab) ?? FRONT_MATTER_TABS[0];
  const [leftLabel, rightLabel] = [
    activeTabDef.leftPageLabel,
    activeTabDef.rightPageLabel,
  ];

  const derivedSubtitle =
    activeTab === 'cover'
      ? frontMatter.coverSpread[0].frontMatter?.subtitle
      : frontMatter.titleSpread[0].frontMatter?.subtitle;
  const formattedCompDate = formatDateWithGanzhi(book.compilationDate);
  const issueEqualsCompilation =
    Boolean(pub.issueDate?.trim()) &&
    pub.issueDate?.trim() === book.compilationDate?.trim();

  return (
    <div className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden">
      {/* 顶部工具栏：双标签 + 导出 / 下一步 */}
      <div className="min-h-11 px-4 py-1.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-3 min-w-0 flex-wrap">
          <div className="flex items-center gap-1.5 shrink-0">
            <BookMarked size={14} className="text-primary shrink-0" />
            <span className="text-[13px] font-semibold text-foreground">
              封面与扉页
            </span>
          </div>

          <div
            role="tablist"
            aria-label="封面与扉页切换"
            className="inline-flex items-center rounded-lg border border-border bg-[var(--surface-subtle)] p-0.5 gap-0.5"
          >
            {FRONT_MATTER_TABS.map((tab) => {
              const isSelected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFocusedField(null);
                  }}
                  onKeyDown={handleTabKeyDown}
                  className={`yp-touch-target px-3 h-7 rounded-md text-[12px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    isSelected
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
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
            size="sm"
            onClick={onNextStep}
            className="yp-touch-target h-8 px-3 gap-1.5 text-[12px]"
          >
            下一步：目录编排 <ArrowRight size={13} />
          </Button>
        </div>
      </div>

      {/* 主体：小屏预览在上表单在下；>=1024 左表单+中预览；>=1280 左表单+中预览+右模板 */}
      <div className="flex-1 min-h-0 flex flex-col-reverse lg:flex-row overflow-y-auto lg:overflow-hidden">
        {/* 左栏：字段表单 */}
        <aside
          id={`panel-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-${activeTab}`}
          className="w-full lg:w-[300px] xl:w-[280px] shrink-0 border-t lg:border-t-0 lg:border-r border-border bg-card flex flex-col min-h-0"
        >
          <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-4">
            {/* <1280px 时，成对模板折叠到左栏顶部横向 2 张 */}
            <div className="xl:hidden space-y-2 pb-3 border-b border-border/70">
              <div className="text-[12px] font-semibold text-foreground">
                {activeTab === 'cover' ? '封面组成对模板' : '扉页组成对模板'}
              </div>
              <PairedTemplateCards
                activeTab={activeTab}
                activeStyle={activeStyle}
                onSelectStyle={handleSelectStyle}
                compact
              />
            </div>

            {/* 组级开关 */}
            <label className="yp-touch-target flex items-center justify-between gap-2 rounded-lg border border-primary/25 bg-primary/[0.04] px-3 py-2 cursor-pointer select-none">
              <span className="text-[12px] font-semibold text-foreground">
                {activeTab === 'cover'
                  ? '在书中显示封面与封底'
                  : '在书中显示扉页与版权页'}
              </span>
              <input
                type="checkbox"
                checked={activeGroupVisible}
                onChange={(e) =>
                  patchPublishingMeta(
                    activeTab === 'cover'
                      ? { showCoverPage: e.target.checked }
                      : { showTitlePage: e.target.checked },
                  )
                }
                className="h-4 w-4 accent-primary cursor-pointer"
              />
            </label>

            {activeTab === 'cover' ? (
              <div className="space-y-3.5">
                <FieldRow label="谱书名称" htmlFor="fm-book-name">
                  <Input
                    id="fm-book-name"
                    type="text"
                    maxLength={40}
                    value={bookNameDraft ?? book.bookName}
                    onFocus={() => {
                      setFocusedField('bookName');
                      setBookNameDraft(book.bookName);
                    }}
                    onBlur={() => {
                      setFocusedField(null);
                      if (bookNameDraft !== null) {
                        const trimmed = bookNameDraft.trim();
                        if (trimmed && trimmed !== book.bookName) {
                          onUpdateBookMeta({ bookName: trimmed });
                        }
                        setBookNameDraft(null);
                      }
                    }}
                    onChange={(e) => setBookNameDraft(e.target.value)}
                    placeholder="请输入谱书名称"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="郡望"
                  htmlFor="fm-junwang"
                  visibilityKey="cover.junwang"
                  visible={!isFieldHidden(hiddenFields, 'cover.junwang', layout)}
                  onToggleVisible={(v) => handleToggleField('cover.junwang', v)}
                >
                  <Input
                    id="fm-junwang"
                    type="text"
                    maxLength={20}
                    value={pub.junwang ?? ''}
                    onFocus={() => setFocusedField('cover.junwang')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ junwang: e.target.value })
                    }
                    placeholder="如：颍川郡 / 清河郡"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="堂号"
                  htmlFor="fm-hall-name"
                  visibilityKey="cover.hall"
                  visible={!isFieldHidden(hiddenFields, 'cover.hall', layout)}
                  onToggleVisible={(v) => handleToggleField('cover.hall', v)}
                >
                  <Input
                    id="fm-hall-name"
                    type="text"
                    maxLength={20}
                    value={hallNameDraft ?? book.hallName}
                    onFocus={() => {
                      setFocusedField('cover.hall');
                      setHallNameDraft(book.hallName);
                    }}
                    onBlur={() => {
                      setFocusedField(null);
                      if (hallNameDraft !== null) {
                        const trimmed = hallNameDraft.trim();
                        if (trimmed !== book.hallName) {
                          onUpdateBookMeta({ hallName: trimmed });
                        }
                        setHallNameDraft(null);
                      }
                    }}
                    onChange={(e) => setHallNameDraft(e.target.value)}
                    placeholder={
                      resolvedHall ? `默认继承家族堂号：${resolvedHall}` : '如：聚兴堂 / 百忍堂'
                    }
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="支系题"
                  htmlFor="fm-cover-ancestor"
                  visibilityKey="cover.ancestorLine"
                  visible={!isFieldHidden(hiddenFields, 'cover.ancestorLine')}
                  onToggleVisible={(v) =>
                    handleToggleField('cover.ancestorLine', v)
                  }
                >
                  <Input
                    id="fm-cover-ancestor"
                    type="text"
                    maxLength={30}
                    value={pub.ancestorLine ?? ''}
                    onFocus={() => setFocusedField('cover.ancestorLine')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ ancestorLine: e.target.value })
                    }
                    placeholder="如：文祥房支系 / 箕公支脉"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="修次"
                  htmlFor="fm-cover-edition-no"
                  visibilityKey="cover.editionNo"
                  visible={!isFieldHidden(hiddenFields, 'cover.editionNo')}
                  onToggleVisible={(v) =>
                    handleToggleField('cover.editionNo', v)
                  }
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id="fm-cover-edition-no"
                      type="number"
                      min={1}
                      max={99}
                      value={pub.editionNo ?? ''}
                      onFocus={() => setFocusedField('cover.editionNo')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          patchPublishingMeta({ editionNo: undefined });
                          return;
                        }
                        const n = Number(raw);
                        if (Number.isInteger(n) && n >= 1 && n <= 99) {
                          patchPublishingMeta({ editionNo: n });
                        }
                      }}
                      placeholder="1–99"
                      className="yp-touch-target h-8 w-24 text-[12px] tabular-nums"
                    />
                    {derivedSubtitle && (
                      <span className="text-[12px] text-muted-foreground truncate">
                        副题：{derivedSubtitle}
                      </span>
                    )}
                  </div>
                </FieldRow>

                <FieldRow
                  label="卷号"
                  htmlFor="fm-volume-no"
                  visibilityKey="cover.volume"
                  visible={!isFieldHidden(hiddenFields, 'cover.volume', layout)}
                  onToggleVisible={(v) => handleToggleField('cover.volume', v)}
                >
                  <Input
                    id="fm-volume-no"
                    type="text"
                    maxLength={12}
                    value={volumeNoDraft ?? book.volumeNo}
                    onFocus={() => {
                      setFocusedField('cover.volume');
                      setVolumeNoDraft(book.volumeNo);
                    }}
                    onCompositionStart={() => {
                      isVolumeComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isVolumeComposingRef.current = false;
                      const sanitized = sanitizeVolumeNo(e.currentTarget.value);
                      setVolumeNoDraft(sanitized);
                      if (sanitized !== book.volumeNo) {
                        onUpdateBookMeta({ volumeNo: sanitized });
                      }
                    }}
                    onBlur={() => {
                      setFocusedField(null);
                      if (volumeNoDraft !== null) {
                        const sanitized = sanitizeVolumeNo(volumeNoDraft);
                        if (sanitized !== book.volumeNo) {
                          onUpdateBookMeta({ volumeNo: sanitized });
                        }
                        setVolumeNoDraft(null);
                      }
                    }}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (isVolumeComposingRef.current) {
                        setVolumeNoDraft(raw);
                        return;
                      }
                      const sanitized = sanitizeVolumeNo(raw);
                      setVolumeNoDraft(sanitized);
                    }}
                    placeholder="如：卷一 / 上册"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <div className="pt-2 border-t border-border/70 space-y-3.5">
                  <div className="text-[12px] font-semibold text-muted-foreground">
                    封底（封四）
                  </div>

                  <FieldRow
                    label="内容提要"
                    htmlFor="fm-back-summary"
                    visibilityKey="back.summary"
                    visible={!isFieldHidden(hiddenFields, 'back.summary')}
                    onToggleVisible={(v) =>
                      handleToggleField('back.summary', v)
                    }
                  >
                    <Textarea
                      id="fm-back-summary"
                      rows={3}
                      maxLength={300}
                      value={pub.summary ?? ''}
                      onFocus={() => setFocusedField('back.summary')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({ summary: e.target.value })
                      }
                      placeholder="选填，简述本谱收录范围与修纂缘起（留空不显示）"
                      className="text-[12px] leading-relaxed"
                    />
                  </FieldRow>

                  <FieldRow
                    label="存档编号"
                    htmlFor="fm-back-archive"
                    visibilityKey="back.archiveCode"
                    visible={!isFieldHidden(hiddenFields, 'back.archiveCode')}
                    onToggleVisible={(v) =>
                      handleToggleField('back.archiveCode', v)
                    }
                    action={
                      <button
                        type="button"
                        onClick={handleAutoArchiveCode}
                        className="yp-touch-target inline-flex items-center gap-1 text-[12px] text-primary hover:underline cursor-pointer"
                      >
                        <Sparkles size={12} /> 自动生成
                      </button>
                    }
                  >
                    <Input
                      id="fm-back-archive"
                      type="text"
                      maxLength={40}
                      value={pub.archiveCode ?? ''}
                      onFocus={() => setFocusedField('back.archiveCode')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({ archiveCode: e.target.value })
                      }
                      placeholder="留空不显示，如 YP-2026-001"
                      className="yp-touch-target h-8 text-[12px] font-mono"
                    />
                  </FieldRow>
                </div>
              </div>
            ) : (
              <div className="space-y-3.5">
                <div className="text-[12px] font-semibold text-muted-foreground">
                  扉页正面
                </div>

                <FieldRow
                  label="支系题"
                  htmlFor="fm-title-ancestor"
                  visibilityKey="title.ancestorLine"
                  visible={!isFieldHidden(hiddenFields, 'title.ancestorLine')}
                  onToggleVisible={(v) =>
                    handleToggleField('title.ancestorLine', v)
                  }
                >
                  <Input
                    id="fm-title-ancestor"
                    type="text"
                    maxLength={30}
                    value={pub.ancestorLine ?? ''}
                    onFocus={() => setFocusedField('title.ancestorLine')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ ancestorLine: e.target.value })
                    }
                    placeholder="如：文祥房支系 / 箕公支脉"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="修次"
                  htmlFor="fm-title-edition-no"
                  visibilityKey="title.editionNo"
                  visible={!isFieldHidden(hiddenFields, 'title.editionNo')}
                  onToggleVisible={(v) =>
                    handleToggleField('title.editionNo', v)
                  }
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id="fm-title-edition-no"
                      type="number"
                      min={1}
                      max={99}
                      value={pub.editionNo ?? ''}
                      onFocus={() => setFocusedField('title.editionNo')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) => {
                        const raw = e.target.value.trim();
                        if (!raw) {
                          patchPublishingMeta({ editionNo: undefined });
                          return;
                        }
                        const n = Number(raw);
                        if (Number.isInteger(n) && n >= 1 && n <= 99) {
                          patchPublishingMeta({ editionNo: n });
                        }
                      }}
                      placeholder="1–99"
                      className="yp-touch-target h-8 w-24 text-[12px] tabular-nums"
                    />
                    {derivedSubtitle && (
                      <span className="text-[12px] text-muted-foreground truncate">
                        副题：{derivedSubtitle}
                      </span>
                    )}
                  </div>
                </FieldRow>

                <FieldRow
                  label="编纂单位"
                  htmlFor="fm-publisher"
                  visibilityKey="title.publisher"
                  visible={!isFieldHidden(hiddenFields, 'title.publisher')}
                  onToggleVisible={(v) =>
                    handleToggleField('title.publisher', v)
                  }
                >
                  <Input
                    id="fm-publisher"
                    type="text"
                    maxLength={60}
                    value={pub.publisher ?? ''}
                    onFocus={() => setFocusedField('title.publisher')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ publisher: e.target.value })
                    }
                    placeholder="如：文祥房宗谱编纂委员会"
                    className="yp-touch-target h-8 text-[12px]"
                  />
                </FieldRow>

                <FieldRow
                  label="成谱日期"
                  htmlFor="fm-compilation-date"
                  visibilityKey="title.compilationDate"
                  visible={!isFieldHidden(hiddenFields, 'title.compilationDate')}
                  onToggleVisible={(v) =>
                    handleToggleField('title.compilationDate', v)
                  }
                >
                  <Input
                    id="fm-compilation-date"
                    type="date"
                    value={book.compilationDate}
                    onFocus={() => setFocusedField('title.compilationDate')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      onUpdateBookMeta({ compilationDate: e.target.value })
                    }
                    className="yp-touch-target h-8 text-[12px] tabular-nums"
                  />
                  {formattedCompDate && (
                    <p className="text-[12px] text-muted-foreground">
                      自动干支：{formattedCompDate}
                    </p>
                  )}
                </FieldRow>

                <div className="pt-2 border-t border-border/70 space-y-3.5">
                  <div className="text-[12px] font-semibold text-muted-foreground">
                    扉页背面（版权 / 牌记）
                  </div>

                  <FieldRow
                    label="主编"
                    htmlFor="fm-editor"
                    visibilityKey="copyright.editor"
                    visible={!isFieldHidden(hiddenFields, 'copyright.editor')}
                    onToggleVisible={(v) =>
                      handleToggleField('copyright.editor', v)
                    }
                  >
                    <Input
                      id="fm-editor"
                      type="text"
                      maxLength={40}
                      value={editorDraft ?? book.editor}
                      onFocus={() => {
                        setFocusedField('copyright.editor');
                        setEditorDraft(book.editor);
                      }}
                      onBlur={() => {
                        setFocusedField(null);
                        if (editorDraft !== null) {
                          const trimmed = editorDraft.trim();
                          if (trimmed !== book.editor) {
                            onUpdateBookMeta({ editor: trimmed });
                          }
                          setEditorDraft(null);
                        }
                      }}
                      onChange={(e) => setEditorDraft(e.target.value)}
                      placeholder="请输入主编姓名"
                      className="yp-touch-target h-8 text-[12px]"
                    />
                  </FieldRow>

                  <FieldRow
                    label="责任编辑"
                    htmlFor="fm-resp-editor"
                    visibilityKey="copyright.responsibleEditor"
                    visible={
                      !isFieldHidden(hiddenFields, 'copyright.responsibleEditor')
                    }
                    onToggleVisible={(v) =>
                      handleToggleField('copyright.responsibleEditor', v)
                    }
                  >
                    <Input
                      id="fm-resp-editor"
                      type="text"
                      maxLength={40}
                      value={pub.responsibleEditor ?? ''}
                      onFocus={() =>
                        setFocusedField('copyright.responsibleEditor')
                      }
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({
                          responsibleEditor: e.target.value,
                        })
                      }
                      placeholder="选填"
                      className="yp-touch-target h-8 text-[12px]"
                    />
                  </FieldRow>

                  <FieldRow
                    label="编委会名单"
                    htmlFor="fm-board"
                    visibilityKey="copyright.editorialBoard"
                    visible={
                      !isFieldHidden(hiddenFields, 'copyright.editorialBoard')
                    }
                    onToggleVisible={(v) =>
                      handleToggleField('copyright.editorialBoard', v)
                    }
                  >
                    <Textarea
                      id="fm-board"
                      rows={3}
                      maxLength={800}
                      value={pub.editorialBoard ?? ''}
                      onFocus={() => setFocusedField('copyright.editorialBoard')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({ editorialBoard: e.target.value })
                      }
                      placeholder={'每行一位，例如：\n主任：陈某某\n委员：陈某某'}
                      className="text-[12px] leading-relaxed"
                    />
                  </FieldRow>

                  <FieldRow
                    label="颁谱日期"
                    htmlFor="fm-issue-date"
                    visibilityKey="copyright.issueDate"
                    visible={!isFieldHidden(hiddenFields, 'copyright.issueDate')}
                    onToggleVisible={(v) =>
                      handleToggleField('copyright.issueDate', v)
                    }
                  >
                    <Input
                      id="fm-issue-date"
                      type="date"
                      value={pub.issueDate ?? ''}
                      onFocus={() => setFocusedField('copyright.issueDate')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({ issueDate: e.target.value })
                      }
                      className="yp-touch-target h-8 text-[12px] tabular-nums"
                    />
                    {issueEqualsCompilation && (
                      <p className="text-[12px] text-muted-foreground">
                        与成谱日期相同，版权页仅印一次。
                      </p>
                    )}
                  </FieldRow>

                  <label className="yp-touch-target flex items-center justify-between gap-2 text-[12px] text-muted-foreground cursor-pointer select-none">
                    <span>版权页显示成谱日期</span>
                    <input
                      type="checkbox"
                      checked={
                        !isFieldHidden(hiddenFields, 'copyright.compilationDate')
                      }
                      onChange={(e) =>
                        handleToggleField(
                          'copyright.compilationDate',
                          e.target.checked,
                        )
                      }
                      className="h-3.5 w-3.5 accent-primary cursor-pointer"
                    />
                  </label>

                  <FieldRow
                    label="存档编号"
                    htmlFor="fm-copyright-archive"
                    visibilityKey="copyright.archiveCode"
                    visible={
                      !isFieldHidden(hiddenFields, 'copyright.archiveCode')
                    }
                    onToggleVisible={(v) =>
                      handleToggleField('copyright.archiveCode', v)
                    }
                    action={
                      <button
                        type="button"
                        onClick={handleAutoArchiveCode}
                        className="yp-touch-target inline-flex items-center gap-1 text-[12px] text-primary hover:underline cursor-pointer"
                      >
                        <Sparkles size={12} /> 自动生成
                      </button>
                    }
                  >
                    <Input
                      id="fm-copyright-archive"
                      type="text"
                      maxLength={40}
                      value={pub.archiveCode ?? ''}
                      onFocus={() => setFocusedField('copyright.archiveCode')}
                      onBlur={() => setFocusedField(null)}
                      onChange={(e) =>
                        patchPublishingMeta({ archiveCode: e.target.value })
                      }
                      placeholder="留空不显示，如 YP-2026-001"
                      className="yp-touch-target h-8 text-[12px] font-mono"
                    />
                  </FieldRow>
                </div>
              </div>
            )}
          </div>
        </aside>

        {/* 中栏：成对双页实时预览舞台 */}
        <main className="flex-1 min-w-0 min-h-[360px] lg:min-h-0 flex flex-col bg-[var(--surface-subtle)] overflow-hidden">
          <div className="yp-touch-target h-8 px-4 border-b border-border bg-background/85 flex items-center justify-between text-[12px] text-muted-foreground shrink-0">
            <span>
              {activeTab === 'cover'
                ? '封面与封底成对预览 · 所见即所得'
                : '扉页与版权页成对预览 · 所见即所得'}
            </span>
            <span className="font-medium text-foreground/80 hidden sm:inline">
              与印刷校样、导出 PDF、手机阅读同源
            </span>
          </div>

          <div
            ref={stageRef}
            className="relative flex-1 min-h-0 flex items-center justify-center p-5 overflow-hidden"
          >
            <div
              className={`flex items-start justify-center transition-opacity duration-200 motion-reduce:transition-none ${
                activeGroupVisible ? 'opacity-100' : 'opacity-45'
              }`}
              style={{ gap: SPREAD_GAP_PX }}
            >
              <ScaledPageCard
                label={leftLabel}
                page={leftPage}
                book={book}
                resolvedHall={resolvedHall}
                highlightedField={focusedField}
                scale={spreadScale}
                fontFamilyCss={fontFamilyCss}
              />
              <ScaledPageCard
                label={rightLabel}
                page={rightPage}
                book={book}
                resolvedHall={resolvedHall}
                highlightedField={focusedField}
                scale={spreadScale}
                fontFamilyCss={fontFamilyCss}
              />
            </div>

            {!activeGroupVisible && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="px-4 py-2 rounded-full bg-background/95 border border-border shadow-sm text-[12px] font-medium text-foreground">
                  已隐藏 · 导出与成书时不包含本组页面
                </div>
              </div>
            )}
          </div>
        </main>

        {/* 右栏（>=1280px）：成对模板卡片 */}
        <aside
          aria-label="成对模板选择"
          className="hidden xl:flex w-[196px] shrink-0 border-l border-border bg-card flex-col min-h-0"
        >
          <div className="px-3.5 py-2.5 border-b border-border text-[12px] font-semibold text-foreground shrink-0">
            {activeTab === 'cover' ? '封面组模板' : '扉页组模板'}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
            <PairedTemplateCards
              activeTab={activeTab}
              activeStyle={activeStyle}
              onSelectStyle={handleSelectStyle}
            />
            <p className="text-[12px] text-muted-foreground leading-relaxed pt-2 border-t border-border/70">
              内页版式请在第三步「设置版式」调整。
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
};

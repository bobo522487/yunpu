import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookMarked, BookOpen, Check, Download, Eye, Loader2, RotateCcw, X } from 'lucide-react';
import {
  clearBookFrontMatterOverrides,
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_BOOK_LAYOUT,
  hasBookFrontMatterOverride,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Switch } from '@/components/ui/switch';
import { ModalShell } from '@/components/ui/modal';
import { PAPER_SIZE_SHORT_LABELS, sanitizeVolumeNo } from '../bookFormat';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  resolveCoverSubtitle,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../domain/bookCover';
import { normalizeStartPageNo } from '../domain/bookLayoutPresets';
import {
  buildInitialFrontMatterDraft as buildInitialDraft,
  type FrontMatterDraftState as DraftState,
} from '../domain/frontMatterDraft';
import { toast } from 'sonner';
import {
  buildFrontMatterPages,
  TITLE_PAGE_VISIBILITY_OPTIONS,
} from '../domain/bookFrontMatter';
import {
  compileTypesetSlice,
  downloadTypesetSlicePdf,
} from '../domain/typesetSliceCompiler';
import { openTypesetSliceInNewTab } from '../../../store/useTypesetSlicePreviewStore';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from '../domain/bookMiniProgramQr';
import type {
  BookFrontMatterStyle,
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
  BookRecord,
  FrontMatterFieldTypography,
} from '../types';
import { BookMetaFieldsSection } from './BookMetaFieldsSection';
import { getBookFontStack } from './CompiledPageRenderer';
import {
  COVER_TEMPLATE_CARDS,
  FRONT_MATTER_TABS,
  TITLE_TEMPLATE_CARDS,
  type FrontMatterTabId,
} from './frontMatterFields';
import {
  resolveFrontMatterPreviewGeometry,
  ScaledPageCard,
  SPREAD_GAP_PX,
} from './FrontMatterTemplateSelectors';

export interface BookMetaModalProps {
  open: boolean;
  mode?: 'create' | 'edit';
  initialValue?: Partial<BookMetaInput>;
  layoutConfig?: BookLayoutConfig;
  rawPublishingMeta?: BookPublishingMeta;
  familyLayout?: FamilyLayoutConfigInput;
  resolvedHall?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void | Promise<void>;
}

export interface BookFrontMatterEditorProps {
  mode: 'create' | 'edit';
  titleId: string;
  initialValue?: Partial<BookMetaInput>;
  layoutConfig?: BookLayoutConfig;
  rawPublishingMeta?: BookPublishingMeta;
  familyLayout?: FamilyLayoutConfigInput;
  resolvedHall?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void | Promise<void>;
}

/**
 * 封面与扉页配置器主体（ADR-0103 / ADR-0107）：
 * - 新建与编辑谱书统一采用草稿态 + 双页实时预览 + 显式「确定」提交；
 * - 封面 · 封底：标题、副标题、郡望、堂号、卷号、起始页 + 4 套封面模板；
 * - 扉页 · 版权：共享字段 + 主编、责任编辑、编修日期 + 3 套扉页模板，预览自带小程序太阳码。
 */
export const BookFrontMatterEditor: React.FC<BookFrontMatterEditorProps> = ({
  mode,
  titleId,
  initialValue,
  layoutConfig,
  rawPublishingMeta,
  familyLayout,
  resolvedHall = '',
  qrImageDataUrl,
  qrUrl,
  onClose,
  onSubmit,
}) => {
  const [draft, setDraft] = useState<DraftState>(() =>
    buildInitialDraft(
      mode,
      rawPublishingMeta !== undefined
        ? { ...initialValue, publishingMeta: rawPublishingMeta }
        : initialValue,
      layoutConfig,
    ),
  );
  const [didResetOverrides, setDidResetOverrides] = useState(false);
  const [activeTab, setActiveTab] = useState<FrontMatterTabId>('cover');
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [pdfExporting, setPdfExporting] = useState(false);
  const [expandedTypographyField, setExpandedTypographyField] = useState<
    string | null
  >(null);
  const [titleError, setTitleError] = useState<string | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);
  const [stageSize, setStageSize] = useState({ width: 620, height: 500 });

  const stageRef = useRef<HTMLDivElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const tabRefs = useRef<Record<FrontMatterTabId, HTMLButtonElement | null>>({
    cover: null,
    title: null,
  });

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

  const baseLayout = layoutConfig ?? DEFAULT_BOOK_LAYOUT;
  const pub = draft.publishingMeta;
  const effectiveQrImageDataUrl =
    pub?.showCopyrightQr === false
      ? undefined
      : (pub?.copyrightQrImageUrl?.trim() ||
        qrImageDataUrl ||
        BOOK_MINIPROGRAM_QR_DATA_URL);

  const previewLayout: BookLayoutConfig = useMemo(() => {
    if (familyLayout) {
      return composeBookLayoutConfig(
        familyLayout,
        pub,
        normalizeStartPageNo(draft.startPageNo),
      );
    }
    return {
      ...baseLayout,
      bindingStyle: draft.bindingStyle,
      openDirection: draft.openDirection,
      paperSize: draft.paperSize,
      startPageNo: draft.startPageNo,
      publishingMeta: pub,
    };
  }, [familyLayout, baseLayout, draft.bindingStyle, draft.openDirection, draft.paperSize, draft.startPageNo, pub]);

  const previewBook = useMemo<BookRecord>(() => {
    return {
      id: '__draft__',
      bookName: draft.bookName || '家族谱书',
      headerName: draft.headerName || draft.bookName || '谱书',
      hallName: draft.hallName,
      volumeNo: draft.volumeNo,
      editor: draft.editor,
      compilationDate: draft.compilationDate,
      sections: createEmptyBookSections(),
      publishingMeta: pub,
      startPageNo: normalizeStartPageNo(draft.startPageNo),
      layoutConfig: previewLayout,
      updatedAt: '',
    };
  }, [draft, pub, previewLayout]);

  const frontMatter = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall,
        qrImageDataUrl: effectiveQrImageDataUrl,
        qrUrl,
      }),
    [previewBook, resolvedHall, effectiveQrImageDataUrl, qrUrl],
  );

  const coverSlice = useMemo(
    () =>
      compileTypesetSlice({
        kind: 'cover',
        book: previewBook,
        resolvedHall,
        qrImageDataUrl: effectiveQrImageDataUrl,
        qrUrl,
      }),
    [previewBook, resolvedHall, effectiveQrImageDataUrl, qrUrl],
  );

  const handleDownloadCoverPdf = async () => {
    if (pdfExporting) return;
    setPdfExporting(true);
    try {
      const result = await downloadTypesetSlicePdf(coverSlice, {
        mode: 'proof',
      });
      toast.success(`已导出封面扉页 PDF（共 ${result.pageCount} 页）`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        toast.error(
          `PDF 导出失败：${err instanceof Error ? err.message : '未知错误'}`,
        );
      }
    } finally {
      setPdfExporting(false);
    }
  };

  const fontFamilyCss = getBookFontStack(baseLayout.fontFamily);

  const previewGeometry = useMemo(
    () => resolveFrontMatterPreviewGeometry(draft.paperSize, stageSize),
    [draft.paperSize, stageSize],
  );

  const patchPublishingMeta = useCallback(
    (patch: Partial<BookPublishingMeta>) => {
      setDraft((prev) => ({
        ...prev,
        publishingMeta: {
          ...prev.publishingMeta,
          ...patch,
        },
      }));
    },
    [],
  );

  const handleFieldTypographyPatch = useCallback(
    (fieldKey: string, patch: Partial<FrontMatterFieldTypography>) => {
      setDraft((prev) => {
        const currentStyles = prev.publishingMeta.fieldStyles ?? {};
        const nextField: FrontMatterFieldTypography = {
          ...currentStyles[fieldKey],
          ...patch,
        };
        return {
          ...prev,
          publishingMeta: {
            ...prev.publishingMeta,
            fieldStyles: {
              ...currentStyles,
              [fieldKey]: nextField,
            },
          },
        };
      });
    },
    [],
  );

  const handleResetTypography = useCallback(() => {
    patchPublishingMeta({ fieldStyles: undefined });
    setExpandedTypographyField(null);
  }, [patchPublishingMeta]);

  const hasCustomTypography = Boolean(
    pub.fieldStyles && Object.keys(pub.fieldStyles).length > 0,
  );
  const hasVisualOverride = useMemo(
    () => hasBookFrontMatterOverride(pub),
    [pub],
  );
  const handleResetFamilyDefaults = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      publishingMeta: clearBookFrontMatterOverrides(prev.publishingMeta),
    }));
    setDidResetOverrides(true);
    setExpandedTypographyField(null);
  }, []);

  const currentTabDef =
    FRONT_MATTER_TABS.find((t) => t.id === activeTab) ?? FRONT_MATTER_TABS[0];
  const activeStyle: BookFrontMatterStyle =
    activeTab === 'cover' ? frontMatter.coverStyle : frontMatter.titleStyle;

  const leftPage =
    activeTab === 'cover'
      ? frontMatter.coverSpread[0]
      : frontMatter.titleSpread[0];
  const rightPage =
    activeTab === 'cover'
      ? frontMatter.coverSpread[1]
      : frontMatter.titleSpread[1];

  const subtitleValue = resolveCoverSubtitle(pub, draft.compilationDate);

  const patchDraft = useCallback((patch: Partial<DraftState>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleNormalizeStartPageNo = useCallback(() => {
    setDraft((prev) => ({
      ...prev,
      startPageNo: normalizeStartPageNo(prev.startPageNo),
    }));
  }, []);

  const toggleExpandTypography = useCallback((fieldKey: string) => {
    setExpandedTypographyField((cur) => (cur === fieldKey ? null : fieldKey));
  }, []);

  const clearTitleError = useCallback(() => {
    setTitleError(undefined);
  }, []);

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number,
  ) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const nextTab =
        FRONT_MATTER_TABS[
          (idx + delta + FRONT_MATTER_TABS.length) % FRONT_MATTER_TABS.length
        ];
      setActiveTab(nextTab.id);
      setFocusedField(null);
      setExpandedTypographyField(null);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const trimmedName = draft.bookName.trim();
    if (!trimmedName) {
      setTitleError('请输入谱书名称');
      titleInputRef.current?.focus();
      return;
    }

    const payload: BookMetaInput = {
      bookName: trimmedName,
      headerName:
        mode === 'create'
          ? trimmedName
          : draft.headerName.trim() || trimmedName,
      hallName: draft.hallName.trim(),
      volumeNo: sanitizeVolumeNo(draft.volumeNo),
      editor: draft.editor.trim(),
      compilationDate: draft.compilationDate.trim(),
      bindingStyle: draft.bindingStyle,
      openDirection: draft.openDirection,
      paperSize: draft.paperSize,
      startPageNo: normalizeStartPageNo(draft.startPageNo),
      publishingMeta: {
        ...draft.publishingMeta,
        ...(draft.publishingMeta.fieldStyles === undefined
          ? { fieldStyles: undefined }
          : {}),
      },
      replacePublishingMeta: didResetOverrides || rawPublishingMeta !== undefined,
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleFormSubmit(e)}
      noValidate
      className="flex flex-col flex-1 min-h-0 bg-background overflow-hidden"
    >
      {/* 顶栏：标题 + 双标签切换 + 关闭 */}
      <div className="shrink-0 min-h-[54px] px-5 py-2.5 border-b border-border bg-card flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            {mode === 'create' ? (
              <BookOpen className="w-4 h-4" />
            ) : (
              <BookMarked className="w-4 h-4" />
            )}
          </span>
          <h2
            id={titleId}
            className="text-[15px] font-semibold text-foreground truncate"
          >
            {mode === 'create' ? '新建谱书' : '谱书设置'}
          </h2>
        </div>

        <div
          className="inline-flex items-center gap-1 rounded-lg bg-[var(--surface-subtle)] p-1 border border-border/70"
          role="tablist"
          aria-label="谱书设置分组"
        >
          {FRONT_MATTER_TABS.map((tab, idx) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`tab-fm-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls={`panel-fm-${tab.id}`}
                tabIndex={active ? 0 : -1}
                onClick={() => {
                  setActiveTab(tab.id);
                  setFocusedField(null);
                  setExpandedTypographyField(null);
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`yp-touch-target inline-flex items-center gap-1.5 rounded-md px-3.5 py-1 text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  active
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <BookMarked size={13} className={active ? 'text-primary' : ''} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting}
            className="h-8 gap-1.5 text-xs"
            onClick={() => {
              openTypesetSliceInNewTab({
                slice: coverSlice,
              });
            }}
            data-testid="cover-slice-preview-btn"
          >
            <Eye size={14} />
            <span>预览</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={submitting || pdfExporting}
            className="h-8 gap-1.5 text-xs"
            onClick={handleDownloadCoverPdf}
            data-testid="cover-slice-pdf-btn"
          >
            {pdfExporting ? (
              <Loader2 size={14} className="animate-spin" />
            ) : (
              <Download size={14} />
            )}
            <span>{pdfExporting ? '导出中…' : '下载 PDF'}</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            disabled={submitting}
            className="yp-touch-target h-8 w-8 rounded-md shrink-0 text-muted-foreground hover:text-foreground"
            onClick={onClose}
            aria-label="关闭弹窗"
          >
            <X size={16} />
          </Button>
        </div>
      </div>

      {/* 主体三栏：左 300px 表单 | 中 flex-1 双页实时舞台 | 右 196px 模板选择器 */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <aside
          id={`panel-fm-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-fm-${activeTab}`}
          className="w-full lg:w-[300px] shrink-0 lg:border-r border-b lg:border-b-0 border-border bg-background lg:overflow-y-auto p-4 space-y-4"
        >
          {/* ADR-0171：默认继承家族母版，支持单册独立覆写与一键恢复 */}
          <div
            data-testid="book-meta-family-inherited-notice"
            className={`rounded-lg px-3 py-2 text-[12px] flex items-center justify-between gap-2 ${
              hasVisualOverride
                ? 'bg-primary/[0.06] border border-primary/25 text-foreground'
                : 'bg-muted/60 text-muted-foreground'
            }`}
          >
            <span>
              {hasVisualOverride
                ? '已单册自定义封面扉页'
                : '跟随家族默认母版，调整样式即存为本册覆写'}
            </span>
            {hasVisualOverride && (
              <button
                type="button"
                onClick={handleResetFamilyDefaults}
                data-testid="book-fm-reset-family-defaults"
                className="yp-touch-target shrink-0 inline-flex items-center gap-1 h-7 px-2 rounded-md border border-primary/35 bg-background text-[12px] font-medium text-primary hover:bg-primary/10 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>恢复默认</span>
              </button>
            )}
          </div>

          <BookMetaFieldsSection
            mode={mode}
            activeTab={activeTab}
            activeStyle={activeStyle}
            draft={draft}
            subtitleValue={subtitleValue}
            titleError={titleError}
            titleInputRef={titleInputRef}
            expandedTypographyField={expandedTypographyField}
            onToggleExpand={toggleExpandTypography}
            onUpdateTypography={handleFieldTypographyPatch}
            onFocusField={setFocusedField}
            onPatchDraft={patchDraft}
            onNormalizeStartPageNo={handleNormalizeStartPageNo}
            onPatchPublishingMeta={patchPublishingMeta}
            onClearTitleError={clearTitleError}
          />

          {mode === 'edit' && activeTab === 'cover' && (() => {
            const effectiveCoverStyle = normalizeCoverStyle(
              previewLayout.publishingMeta?.pageTemplates?.cover,
            );
            const effectivePattern = (previewLayout.coverPattern ??
              previewLayout.publishingMeta?.coverPattern ??
              'none') as CoverPatternId;
            const effectiveSlip = (previewLayout.coverTitleSlipStyle ??
              previewLayout.publishingMeta?.coverTitleSlipStyle ??
              'white') as CoverTitleSlipStyle;
            return (
              <div
                data-testid="book-cover-override-panel"
                className="pt-3 border-t border-border/70 space-y-3"
              >
                <div className="text-[12px] font-semibold text-foreground">
                  本册封面样式（单册覆写）
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[12px] text-muted-foreground">
                    封面底色
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="本册封面底色"
                    className="flex flex-wrap gap-1.5"
                  >
                    {COVER_TEMPLATE_CARDS.map((card) => {
                      const active = effectiveCoverStyle === card.style;
                      return (
                        <button
                          key={card.style}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`book-cover-tpl-${card.style}`}
                          onClick={() =>
                            patchPublishingMeta({
                              pageTemplates: {
                                ...(pub.pageTemplates ?? {}),
                                cover: card.style as BookFrontMatterStyle,
                              },
                            })
                          }
                          className={`yp-touch-target inline-flex items-center gap-1 h-7 pl-1.5 pr-2 rounded-md border text-[12px] transition-colors cursor-pointer ${
                            active
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0 inline-flex items-center justify-center"
                            style={{ backgroundColor: card.clothBg }}
                          >
                            {active && (
                              <Check size={8} style={{ color: card.slipBg }} />
                            )}
                          </span>
                          <span>{card.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-muted-foreground">暗纹</span>
                  <div className="w-[140px]">
                    <FormSelect
                      size="sm"
                      aria-label="本册封面暗纹"
                      value={effectivePattern}
                      onValueChange={(v) =>
                        patchPublishingMeta({ coverPattern: v as CoverPatternId })
                      }
                      options={COVER_PATTERN_OPTIONS.map((opt) => ({
                        value: opt.id,
                        label: opt.label,
                      }))}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] text-muted-foreground">题签框</span>
                  <div
                    role="radiogroup"
                    aria-label="本册题签框"
                    className="flex items-center gap-1.5"
                  >
                    {COVER_TITLE_SLIP_OPTIONS.map((opt) => {
                      const active = effectiveSlip === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            patchPublishingMeta({
                              coverTitleSlipStyle: opt.id as CoverTitleSlipStyle,
                            })
                          }
                          className={`yp-touch-target inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[12px] transition-colors cursor-pointer ${
                            active
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  {(
                    [
                      {
                        key: 'showCoverJunwang',
                        label: '封一郡望',
                        checked: previewLayout.showCoverJunwang !== false,
                      },
                      {
                        key: 'showCoverHallName',
                        label: '封一堂号',
                        checked: previewLayout.showCoverHallName !== false,
                      },
                      ...TITLE_PAGE_VISIBILITY_OPTIONS.map((opt) => ({
                        key: opt.key,
                        label: `扉页${opt.label}`,
                        checked: previewLayout[opt.key] !== false,
                      })),
                      {
                        key: 'showBackCoverJunwang',
                        label: '封底郡望',
                        checked: previewLayout.showBackCoverJunwang === true,
                      },
                      {
                        key: 'showBackCoverHallName',
                        label: '封底堂号',
                        checked: previewLayout.showBackCoverHallName === true,
                      },
                      {
                        key: 'showBackCoverSeal',
                        label: '封底堂号印章',
                        checked: previewLayout.showBackCoverSeal === true,
                      },
                      {
                        key: 'showBackCoverCustodyNote',
                        label: '封底保管语',
                        checked: previewLayout.showBackCoverCustodyNote === true,
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="flex items-center justify-between gap-2"
                    >
                      <label
                        htmlFor={`book-fm-${item.key}`}
                        className="text-[12px] text-foreground cursor-pointer select-none"
                      >
                        {item.label}
                      </label>
                      <Switch
                        id={`book-fm-${item.key}`}
                        checked={item.checked}
                        onCheckedChange={(checked) =>
                          patchPublishingMeta({ [item.key]: checked })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {mode === 'edit' && activeTab === 'title' && (() => {
            const effectiveTitleStyle = normalizeTitleStyle(
              previewLayout.publishingMeta?.pageTemplates?.title,
            );
            return (
              <div
                data-testid="book-title-override-panel"
                className="pt-3 border-t border-border/70 space-y-3"
              >
                <div className="text-[12px] font-semibold text-foreground">
                  本册扉页与牌记信息
                </div>

                <div className="space-y-1.5">
                  <span className="block text-[12px] text-muted-foreground">
                    扉页模板
                  </span>
                  <div
                    role="radiogroup"
                    aria-label="本册扉页模板"
                    className="flex flex-wrap gap-1.5"
                  >
                    {TITLE_TEMPLATE_CARDS.map((card) => {
                      const active = effectiveTitleStyle === card.style;
                      return (
                        <button
                          key={card.style}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          data-testid={`book-title-tpl-${card.style}`}
                          onClick={() =>
                            patchPublishingMeta({
                              pageTemplates: {
                                ...(pub.pageTemplates ?? {}),
                                title: card.style as BookFrontMatterStyle,
                              },
                            })
                          }
                          className={`yp-touch-target inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[12px] transition-colors cursor-pointer ${
                            active
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0"
                            style={{ backgroundColor: card.surfaceBg }}
                          />
                          <span>{card.name}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label
                      htmlFor="book-fm-print-sheets"
                      className="block text-[12px] text-muted-foreground"
                    >
                      页码
                    </label>
                    <input
                      id="book-fm-print-sheets"
                      type="text"
                      maxLength={40}
                      placeholder="如：162页"
                      value={pub.printSheets ?? ''}
                      onChange={(e) =>
                        patchPublishingMeta({ printSheets: e.target.value })
                      }
                      className="w-full h-8 px-2.5 rounded-md border border-border bg-background text-[12px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="book-fm-print-run"
                      className="block text-[12px] text-muted-foreground"
                    >
                      印数
                    </label>
                    <input
                      id="book-fm-print-run"
                      type="text"
                      maxLength={40}
                      placeholder="如：100本"
                      value={pub.printRun ?? ''}
                      onChange={(e) =>
                        patchPublishingMeta({ printRun: e.target.value })
                      }
                      className="w-full h-8 px-2.5 rounded-md border border-border bg-background text-[12px] text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                    />
                  </div>
                </div>
              </div>
            );
          })()}


        </aside>

        {/* 中栏：双页并排实时舞台（按统一物理比例尺实时呈现真实开本大小） */}
        <section
          ref={stageRef}
          aria-label="双页实时预览舞台"
          className="flex-1 min-w-0 min-h-[380px] bg-[var(--surface-canvas)] flex flex-col items-center justify-center gap-3 p-5 overflow-auto relative"
        >
          <div
            data-testid="front-matter-paper-size-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-background/90 px-3 py-0.5 text-xs font-medium text-muted-foreground shadow-2xs tabular-nums"
          >
            <span className="text-foreground">
              {PAPER_SIZE_SHORT_LABELS[draft.paperSize]}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {previewGeometry.widthMm} × {previewGeometry.heightMm} mm
            </span>
          </div>
          <div
            className="flex items-center justify-center"
            style={{ gap: SPREAD_GAP_PX }}
          >
            {(draft.openDirection === 'right'
              ? [
                  { label: currentTabDef.rightPageLabel, page: rightPage },
                  { label: currentTabDef.leftPageLabel, page: leftPage },
                ]
              : [
                  { label: currentTabDef.leftPageLabel, page: leftPage },
                  { label: currentTabDef.rightPageLabel, page: rightPage },
                ]
            ).map((slot) => (
              <ScaledPageCard
                key={slot.page.type}
                label={slot.label}
                page={slot.page}
                book={previewBook}
                resolvedHall={resolvedHall}
                highlightedField={focusedField}
                qrImageDataUrl={effectiveQrImageDataUrl}
                scale={previewGeometry.scale}
                pageWidth={previewGeometry.virtualWidth}
                pageHeight={previewGeometry.virtualHeight}
                fontFamilyCss={fontFamilyCss}
              />
            ))}
          </div>
        </section>


      </div>

      {/* 底栏：恢复默认排版（按需） + 取消 / 确定 */}
      <div className="px-5 py-3 border-t border-border bg-[var(--surface-subtle)] flex items-center justify-between gap-3 shrink-0">
        <div>
          {hasCustomTypography && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleResetTypography}
              className="yp-touch-target gap-1.5 text-[12px] text-muted-foreground hover:text-foreground"
            >
              <RotateCcw size={13} />
              恢复默认排版
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          <Button
            type="button"
            variant="outline"
            disabled={submitting}
            onClick={onClose}
            className="yp-touch-target h-9 px-5 font-medium"
          >
            取消
          </Button>
          <Button
            type="submit"
            disabled={submitting}
            className="yp-touch-target h-9 px-6 font-medium"
          >
            {submitting
              ? mode === 'create'
                ? '创建中…'
                : '保存中…'
              : '确定'}
          </Button>
        </div>
      </div>


    </form>
  );
};

/**
 * 谱书新建与封面扉页配置弹窗（ADR-0107）：
 * 复用完整的封面 · 封底与扉页 · 版权双页配置与实时预览，
 * 点击「确定」一次性创建谱书或保存修改，点击「取消」放弃草稿。
 */
export const BookMetaModal: React.FC<BookMetaModalProps> = ({
  open,
  mode = 'create',
  initialValue,
  layoutConfig,
  rawPublishingMeta,
  familyLayout,
  resolvedHall = '',
  qrImageDataUrl,
  qrUrl,
  onClose,
  onSubmit,
}) => {
  const titleId = useId();

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="3xl"
      zIndexClass="z-[95]"
      ariaLabelledBy={titleId}
      className="w-[94vw] h-[88vh] max-h-[840px]"
    >
      {open && (
        <BookFrontMatterEditor
          mode={mode}
          titleId={titleId}
          initialValue={initialValue}
          layoutConfig={layoutConfig}
          rawPublishingMeta={rawPublishingMeta}
          familyLayout={familyLayout}
          resolvedHall={resolvedHall}
          qrImageDataUrl={qrImageDataUrl}
          qrUrl={qrUrl}
          onClose={onClose}
          onSubmit={onSubmit}
        />
      )}
    </ModalShell>
  );
};

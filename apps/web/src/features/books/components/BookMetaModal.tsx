import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { BookMarked, BookOpen, RotateCcw, X } from 'lucide-react';
import { createEmptyBookSections, DEFAULT_BOOK_LAYOUT } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ModalShell } from '@/components/ui/modal';
import { sanitizeVolumeNo } from '../bookFormat';
import { resolveCoverSubtitle } from '../domain/bookCover';
import { buildFrontMatterPages } from '../domain/bookFrontMatter';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from '../domain/bookMiniProgramQr';
import type {
  BookFrontMatterStyle,
  BookLayoutConfig,
  BookMetaInput,
  BookPublishingMeta,
  BookRecord,
  FrontMatterFieldTypography,
} from '../types';
import { getBookFontStack } from './CompiledPageRenderer';
import {
  FRONT_MATTER_TABS,
  type FrontMatterTabId,
} from './frontMatterFields';
import {
  CoverTemplateSelector,
  ScaledPageCard,
  SPREAD_GAP_PX,
  TitleTemplateSelector,
  TypographyFieldRow,
  VIRTUAL_PAGE_H,
  VIRTUAL_PAGE_W,
} from './FrontMatterTemplateSelectors';

export interface BookMetaModalProps {
  open: boolean;
  mode?: 'create' | 'edit';
  initialValue?: Partial<BookMetaInput>;
  layoutConfig?: BookLayoutConfig;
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
  resolvedHall?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void | Promise<void>;
}

interface DraftState {
  bookName: string;
  headerName: string;
  hallName: string;
  volumeNo: string;
  editor: string;
  compilationDate: string;
  bindingStyle: BookLayoutConfig['bindingStyle'];
  openDirection: 'right' | 'left';
  paperSize: BookLayoutConfig['paperSize'];
  publishingMeta: BookPublishingMeta;
}

function buildInitialDraft(
  mode: 'create' | 'edit',
  initialValue?: Partial<BookMetaInput>,
  layoutConfig?: BookLayoutConfig,
): DraftState {
  const today = new Date().toISOString().slice(0, 10);
  const basePub =
    initialValue?.publishingMeta ??
    layoutConfig?.publishingMeta ??
    DEFAULT_BOOK_LAYOUT.publishingMeta ??
    {};

  const baseBinding =
    initialValue?.bindingStyle ??
    layoutConfig?.bindingStyle ??
    DEFAULT_BOOK_LAYOUT.bindingStyle;
  const baseDirection =
    initialValue?.openDirection ??
    layoutConfig?.openDirection ??
    (baseBinding === 'thread' ? 'right' : 'left');
  const rawPaperSize =
    initialValue?.paperSize ??
    layoutConfig?.paperSize ??
    (baseBinding === 'thread' ? 'thread_185x290' : 'a4_210x297');
  const basePaperSize: BookLayoutConfig['paperSize'] =
    rawPaperSize === 'thread_185x290' ||
    rawPaperSize === 'a4_210x297' ||
    rawPaperSize === 'k16_185x260'
      ? rawPaperSize
      : baseBinding === 'thread'
        ? 'thread_185x290'
        : 'a4_210x297';

  return {
    bookName: initialValue?.bookName ?? '',
    headerName: initialValue?.headerName ?? '',
    hallName: initialValue?.hallName ?? '',
    volumeNo:
      initialValue?.volumeNo !== undefined
        ? sanitizeVolumeNo(initialValue.volumeNo)
        : mode === 'create'
          ? '卷一'
          : '',
    editor: initialValue?.editor ?? '',
    compilationDate: initialValue?.compilationDate ?? (mode === 'create' ? today : ''),
    bindingStyle: baseBinding,
    openDirection: baseDirection,
    paperSize: basePaperSize,
    publishingMeta: {
      ...basePub,
      ...(basePub.pageTemplates
        ? { pageTemplates: { ...basePub.pageTemplates } }
        : {}),
      ...(basePub.fieldStyles
        ? { fieldStyles: { ...basePub.fieldStyles } }
        : {}),
    },
  };
}

/**
 * 封面与扉页配置器主体（ADR-0103 / ADR-0107）：
 * - 新建与编辑谱书统一采用草稿态 + 双页实时预览 + 显式「确定」提交；
 * - 封面 · 封底：标题、副标题、郡望、堂号、卷号 + 5 套封面模板；
 * - 扉页 · 版权：共享 5 项 + 主编、责任编辑、编修日期 + 2 套扉页模板，预览自带小程序太阳码。
 */
export const BookFrontMatterEditor: React.FC<BookFrontMatterEditorProps> = ({
  mode,
  titleId,
  initialValue,
  layoutConfig,
  resolvedHall = '',
  qrImageDataUrl,
  qrUrl,
  onClose,
  onSubmit,
}) => {
  const [draft, setDraft] = useState<DraftState>(() =>
    buildInitialDraft(mode, initialValue, layoutConfig),
  );
  const [activeTab, setActiveTab] = useState<FrontMatterTabId>('cover');
  const [focusedField, setFocusedField] = useState<string | null>(null);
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
    qrImageDataUrl || BOOK_MINIPROGRAM_QR_DATA_URL;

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
      layoutConfig: {
        ...baseLayout,
        bindingStyle: draft.bindingStyle,
        openDirection: draft.openDirection,
        paperSize: draft.paperSize,
        publishingMeta: pub,
      },
      updatedAt: '',
    };
  }, [baseLayout, draft, pub]);

  const frontMatter = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall,
        qrImageDataUrl: effectiveQrImageDataUrl,
        qrUrl,
      }),
    [previewBook, resolvedHall, effectiveQrImageDataUrl, qrUrl],
  );

  const fontFamilyCss = getBookFontStack(baseLayout.fontFamily);

  const spreadScale = useMemo(() => {
    const padX = 36;
    const padY = 56;
    const availW = Math.max(240, stageSize.width - padX);
    const availH = Math.max(240, stageSize.height - padY);
    const twoPageW = VIRTUAL_PAGE_W * 2 + SPREAD_GAP_PX;
    const byWidth = availW / twoPageW;
    const byHeight = availH / VIRTUAL_PAGE_H;
    return Math.max(0.3, Math.min(0.72, byWidth, byHeight));
  }, [stageSize]);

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

  const handleSelectStyle = useCallback(
    (style: BookFrontMatterStyle) => {
      setDraft((prev) => ({
        ...prev,
        publishingMeta: {
          ...prev.publishingMeta,
          pageTemplates: {
            ...prev.publishingMeta.pageTemplates,
            [activeTab]: style,
          },
        },
      }));
    },
    [activeTab],
  );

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
  const fieldPrefix = activeTab === 'cover' ? 'cover' : 'title';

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
      publishingMeta: {
        ...draft.publishingMeta,
        ...(draft.publishingMeta.fieldStyles === undefined
          ? { fieldStyles: undefined }
          : {}),
      },
    };

    setSubmitting(true);
    try {
      await onSubmit(payload);
    } finally {
      setSubmitting(false);
    }
  };

  const sharedFiveFields = (
    <>
      <TypographyFieldRow
        label="标题"
        required
        htmlFor={`fm-${fieldPrefix}-title`}
        fieldKey={`${fieldPrefix}.title`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.title`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.title` ? null : `${fieldPrefix}.title`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.title`, patch)
        }
        error={titleError}
      >
        <Input
          ref={titleInputRef}
          id={`fm-${fieldPrefix}-title`}
          data-modal-autofocus={mode === 'create' ? 'true' : undefined}
          value={draft.bookName}
          maxLength={40}
          onFocus={() => setFocusedField(`${fieldPrefix}.title`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) => {
            setDraft((prev) => ({ ...prev, bookName: e.target.value }));
            if (titleError) setTitleError(undefined);
          }}
          className={`h-8 text-[13px] ${
            titleError
              ? 'border-destructive focus-visible:border-destructive'
              : ''
          }`}
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="副标题"
        htmlFor={`fm-${fieldPrefix}-subtitle`}
        fieldKey={`${fieldPrefix}.subtitle`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.subtitle`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.subtitle`
              ? null
              : `${fieldPrefix}.subtitle`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.subtitle`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-subtitle`}
          value={subtitleValue}
          maxLength={80}
          onFocus={() => setFocusedField(`${fieldPrefix}.subtitle`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) =>
            patchPublishingMeta({ coverSubtitle: e.target.value })
          }
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="郡望"
        htmlFor={`fm-${fieldPrefix}-junwang`}
        fieldKey={`${fieldPrefix}.junwang`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.junwang`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.junwang` ? null : `${fieldPrefix}.junwang`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.junwang`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-junwang`}
          value={pub.junwang ?? ''}
          maxLength={60}
          onFocus={() => setFocusedField(`${fieldPrefix}.junwang`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) => patchPublishingMeta({ junwang: e.target.value })}
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="堂号"
        htmlFor={`fm-${fieldPrefix}-hall`}
        fieldKey={`${fieldPrefix}.hall`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.hall`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.hall` ? null : `${fieldPrefix}.hall`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.hall`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-hall`}
          value={draft.hallName}
          maxLength={40}
          onFocus={() => setFocusedField(`${fieldPrefix}.hall`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) =>
            setDraft((prev) => ({ ...prev, hallName: e.target.value }))
          }
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>

      <TypographyFieldRow
        label="卷号"
        htmlFor={`fm-${fieldPrefix}-volume`}
        fieldKey={`${fieldPrefix}.volume`}
        style={activeStyle}
        fieldStyles={pub.fieldStyles}
        expanded={expandedTypographyField === `${fieldPrefix}.volume`}
        onToggleExpand={() =>
          setExpandedTypographyField((cur) =>
            cur === `${fieldPrefix}.volume` ? null : `${fieldPrefix}.volume`,
          )
        }
        onUpdateTypography={(patch) =>
          handleFieldTypographyPatch(`${fieldPrefix}.volume`, patch)
        }
      >
        <Input
          id={`fm-${fieldPrefix}-volume`}
          value={draft.volumeNo}
          maxLength={20}
          onFocus={() => setFocusedField(`${fieldPrefix}.volume`)}
          onBlur={() => setFocusedField(null)}
          onChange={(e) =>
            setDraft((prev) => ({
              ...prev,
              volumeNo: sanitizeVolumeNo(e.target.value),
            }))
          }
          className="h-8 text-[13px]"
        />
      </TypographyFieldRow>
    </>
  );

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

      {/* 主体三栏：左 300px 表单 | 中 flex-1 双页实时舞台 | 右 196px 模板选择器 */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden">
        <aside
          id={`panel-fm-${activeTab}`}
          role="tabpanel"
          aria-labelledby={`tab-fm-${activeTab}`}
          className="w-full lg:w-[300px] shrink-0 lg:border-r border-b lg:border-b-0 border-border bg-background lg:overflow-y-auto p-4 space-y-4"
        >
          {/* 全局装订与开本（单一真相源，影响预览顺序与 PDF/翻书生成） */}
          <div
            data-testid="book-settings-binding-card"
            className="rounded-lg border border-border/80 bg-[var(--surface-subtle)]/40 p-3 space-y-2.5"
          >
            <div className="text-[12px] font-semibold text-foreground">
              装订与开本
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted-foreground">装订方式</span>
                <div
                  role="radiogroup"
                  aria-label="装订方式"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-background"
                >
                  {(
                    [
                      { value: 'thread', label: '仿古线装' },
                      { value: 'hardcover', label: '硬壳精装' },
                    ] as const
                  ).map((opt) => {
                    const active = draft.bindingStyle === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            bindingStyle: opt.value,
                            openDirection: opt.value === 'thread' ? 'right' : 'left',
                            paperSize:
                              opt.value === 'thread'
                                ? 'thread_185x290'
                                : 'a4_210x297',
                          }))
                        }
                        className={`h-6 px-2 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary/10 text-primary'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted-foreground">开本方向</span>
                <div
                  role="radiogroup"
                  aria-label="开本方向"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-background"
                >
                  {(
                    [
                      { value: 'right', label: '右开' },
                      { value: 'left', label: '左开' },
                    ] as const
                  ).map((opt) => {
                    const active = draft.openDirection === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            openDirection: opt.value,
                          }))
                        }
                        className={`h-6 px-2 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary/10 text-primary'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-muted-foreground">装订尺寸</span>
                <div
                  role="radiogroup"
                  aria-label="装订尺寸"
                  className="inline-flex items-center gap-0.5 p-0.5 rounded-md border border-border bg-background"
                >
                  {(
                    [
                      {
                        value: 'thread_185x290',
                        label: '标准线装',
                        title: '18.5 × 29.0 cm',
                      },
                      {
                        value: 'k16_185x260',
                        label: '正度16开',
                        title: '18.5 × 26.0 cm',
                      },
                      {
                        value: 'a4_210x297',
                        label: '大度16开',
                        title: '21.0 × 29.7 cm',
                      },
                    ] as const
                  ).map((opt) => {
                    const active = draft.paperSize === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={opt.title}
                        onClick={() =>
                          setDraft((prev) => ({
                            ...prev,
                            paperSize: opt.value,
                          }))
                        }
                        className={`h-6 px-2 rounded text-[12px] font-medium transition-colors cursor-pointer ${
                          active
                            ? 'bg-primary/10 text-primary'
                            : 'text-muted-foreground hover:text-foreground'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {activeTab === 'cover' ? (
            <div className="space-y-3">{sharedFiveFields}</div>
          ) : (
            <div className="space-y-3">
              {sharedFiveFields}

              <div className="pt-3 border-t border-border/70 space-y-3">
                <TypographyFieldRow
                  label="主编"
                  htmlFor="fm-title-editor"
                  fieldKey="title.editor"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={expandedTypographyField === 'title.editor'}
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.editor' ? null : 'title.editor',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch('title.editor', patch)
                  }
                >
                  <Input
                    id="fm-title-editor"
                    value={draft.editor}
                    maxLength={60}
                    onFocus={() => setFocusedField('title.editor')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      setDraft((prev) => ({ ...prev, editor: e.target.value }))
                    }
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>

                <TypographyFieldRow
                  label="责任编辑"
                  htmlFor="fm-title-responsible-editor"
                  fieldKey="title.responsibleEditor"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={
                    expandedTypographyField === 'title.responsibleEditor'
                  }
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.responsibleEditor'
                        ? null
                        : 'title.responsibleEditor',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch(
                      'title.responsibleEditor',
                      patch,
                    )
                  }
                >
                  <Input
                    id="fm-title-responsible-editor"
                    value={pub.responsibleEditor ?? ''}
                    maxLength={60}
                    onFocus={() => setFocusedField('title.responsibleEditor')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      patchPublishingMeta({ responsibleEditor: e.target.value })
                    }
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>

                <TypographyFieldRow
                  label="编修日期"
                  htmlFor="fm-title-date"
                  fieldKey="title.compilationDate"
                  style={activeStyle}
                  fieldStyles={pub.fieldStyles}
                  expanded={expandedTypographyField === 'title.compilationDate'}
                  onToggleExpand={() =>
                    setExpandedTypographyField((cur) =>
                      cur === 'title.compilationDate'
                        ? null
                        : 'title.compilationDate',
                    )
                  }
                  onUpdateTypography={(patch) =>
                    handleFieldTypographyPatch('title.compilationDate', patch)
                  }
                >
                  <Input
                    id="fm-title-date"
                    value={draft.compilationDate}
                    maxLength={40}
                    onFocus={() => setFocusedField('title.compilationDate')}
                    onBlur={() => setFocusedField(null)}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        compilationDate: e.target.value,
                      }))
                    }
                    className="h-8 text-[13px]"
                  />
                </TypographyFieldRow>
              </div>
            </div>
          )}

          {/* 窄屏内联模板选择 */}
          <div className="lg:hidden pt-3 border-t border-border/70 space-y-2">
            <div className="text-[12px] font-semibold tracking-wider text-muted-foreground">
              {activeTab === 'cover' ? '封面 · 封底模板' : '扉页 · 版权模板'}
            </div>
            {activeTab === 'cover' ? (
              <CoverTemplateSelector
                activeStyle={activeStyle}
                onSelectStyle={handleSelectStyle}
                compact
              />
            ) : (
              <TitleTemplateSelector
                activeStyle={activeStyle}
                onSelectStyle={handleSelectStyle}
                compact
              />
            )}
          </div>
        </aside>

        {/* 中栏：双页并排实时舞台 */}
        <section
          ref={stageRef}
          aria-label="双页实时预览舞台"
          className="flex-1 min-w-0 min-h-[380px] bg-[var(--surface-canvas)] flex flex-col items-center justify-center p-5 overflow-auto relative"
        >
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
                scale={spreadScale}
                fontFamilyCss={fontFamilyCss}
              />
            ))}
          </div>
        </section>

        {/* 右栏：桌面端模板选择器 */}
        <aside className="hidden lg:flex lg:w-[196px] shrink-0 border-l border-border bg-background overflow-y-auto flex-col p-3.5 space-y-2.5">
          <div className="text-[12px] font-semibold text-foreground">
            {activeTab === 'cover' ? '封面 · 封底模板' : '扉页 · 版权模板'}
          </div>
          {activeTab === 'cover' ? (
            <CoverTemplateSelector
              activeStyle={activeStyle}
              onSelectStyle={handleSelectStyle}
            />
          ) : (
            <TitleTemplateSelector
              activeStyle={activeStyle}
              onSelectStyle={handleSelectStyle}
            />
          )}
        </aside>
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

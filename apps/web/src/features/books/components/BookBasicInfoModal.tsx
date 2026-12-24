import React, { useEffect, useMemo, useState } from 'react';
import {
  BadgeCheck,
  BookOpen,
  ChevronDown,
  ChevronUp,
  GitFork,
  LayoutGrid,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_FAMILY_LAYOUT,
  type BookLayoutOverride,
  type BookPublishingMeta,
  type FamilyLayoutConfigInput,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { sanitizeVolumeNo } from '../bookFormat';
import {
  BOOK_STYLE_PRESETS,
  normalizeStartPageNo,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import type { BookMetaInput, BookRecord } from '../types';

export type BookPresetChoice = 'family_default' | BookStylePreset['id'];

export interface BookBasicInfoModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  /** 编辑模式传入当前谱书；新建模式不传 */
  book?: BookRecord | null;
  /** 家族名称（用于新建模式默认谱名与编者） */
  familyName?: string;
  /** 家族堂号（用于填充 hallName） */
  familyHallName?: string;
  /** 家族郡望（新建模式写入默认 junwang） */
  familyJunwang?: string;
  /** 家族默认版式配置（用于继承默认值与显示家族默认谱例） */
  familyLayout?: FamilyLayoutConfigInput | null;
  /** 当前家族已有谱书数量（新建模式自动建议卷号） */
  existingBookCount?: number;
  submitting?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: BookMetaInput) => void | Promise<void>;
}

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

export function suggestNextVolumeNo(
  existingCount: number,
  familyDefaultVolumeNo?: string,
): string {
  if (existingCount <= 0) {
    return familyDefaultVolumeNo?.trim() || '卷一';
  }
  if (existingCount < CHINESE_VOLUME_NUMS.length) {
    return `卷${CHINESE_VOLUME_NUMS[existingCount]}`;
  }
  return `卷${existingCount + 1}`;
}

const PRESET_ICON: Record<BookPresetChoice, React.ReactNode> = {
  family_default: <Sparkles className="h-3.5 w-3.5 shrink-0" />,
  euler: <BadgeCheck className="h-3.5 w-3.5 shrink-0" />,
  su: <GitFork className="h-3.5 w-3.5 shrink-0" />,
  modern_double: <LayoutGrid className="h-3.5 w-3.5 shrink-0" />,
};

/**
 * 轻量谱书基本信息弹窗（ADR-0172）：
 * - 与家族侧 AssetEditorModal 逻辑完全对称：仅承担谱书新建与基本信息修改；
 * - 封面扉页与体例设置统一收口至独立「谱书设置」页（/projects/$projectId/books/$bookId/settings）。
 */
export const BookBasicInfoModal: React.FC<BookBasicInfoModalProps> = ({
  open,
  mode,
  book,
  familyName = '',
  familyHallName = '',
  familyJunwang = '',
  familyLayout,
  existingBookCount = 0,
  submitting = false,
  error = null,
  onClose,
  onSubmit,
}) => {
  const effectiveFamilyLayout = familyLayout ?? DEFAULT_FAMILY_LAYOUT;
  const fmDefaults = effectiveFamilyLayout.frontMatterDefaults;
  const familyPreset = useMemo(
    () =>
      BOOK_STYLE_PRESETS.find(
        (p) => p.id === effectiveFamilyLayout.lineageStyle,
      ) ?? BOOK_STYLE_PRESETS[0]!,
    [effectiveFamilyLayout.lineageStyle],
  );

  const [bookName, setBookName] = useState('');
  const [volumeNo, setVolumeNo] = useState('');
  const [volumeTitle, setVolumeTitle] = useState('');
  const [coverYear, setCoverYear] = useState('');
  const [editionRound, setEditionRound] = useState('');
  const [editor, setEditor] = useState('');
  const [compilationDate, setCompilationDate] = useState('');
  const [archiveCode, setArchiveCode] = useState('');
  const [startPageNo, setStartPageNo] = useState('1');
  const [printSheets, setPrintSheets] = useState('');
  const [printRun, setPrintRun] = useState('');
  const [presetChoice, setPresetChoice] =
    useState<BookPresetChoice>('family_default');
  const [showMore, setShowMore] = useState(false);
  const [autoAssemble, setAutoAssemble] = useState(true);
  const [bookNameError, setBookNameError] = useState('');

  useEffect(() => {
    if (!open) return;
    setBookNameError('');
    setShowMore(false);
    setAutoAssemble(true);

    if (mode === 'edit' && book) {
      const meta = book.publishingMeta ?? book.layoutConfig?.publishingMeta ?? {};
      setBookName(book.bookName ?? '');
      setVolumeNo(book.volumeNo ?? '');
      setVolumeTitle(meta.volumeTitle ?? '');
      setCoverYear(meta.coverYear ?? '');
      setEditionRound(meta.editionRound ?? '');
      setEditor(book.editor ?? '');
      setCompilationDate(book.compilationDate ?? '');
      setArchiveCode(meta.archiveCode ?? '');
      setStartPageNo(String(book.startPageNo ?? book.layoutConfig?.startPageNo ?? 1));
      setPrintSheets(meta.printSheets ?? '');
      setPrintRun(meta.printRun ?? '');
      setPresetChoice('family_default');
      return;
    }

    const defaultName =
      fmDefaults?.bookName?.trim() ||
      (familyName ? `${familyName}家谱` : '家族谱书');
    const defaultEditor =
      fmDefaults?.editor?.trim() ||
      fmDefaults?.publisher?.trim() ||
      (familyName ? `${familyName}编纂委员会` : '');

    setBookName(defaultName);
    setVolumeNo(
      suggestNextVolumeNo(
        existingBookCount,
        effectiveFamilyLayout.defaultVolumeNo,
      ),
    );
    setVolumeTitle(fmDefaults?.volumeTitle ?? '');
    setCoverYear(fmDefaults?.coverYear ?? '');
    setEditionRound(fmDefaults?.editionRound ?? '');
    setEditor(defaultEditor);
    setCompilationDate(fmDefaults?.compilationDate ?? '');
    setArchiveCode('');
    setStartPageNo('1');
    setPrintSheets(fmDefaults?.printSheets ?? '');
    setPrintRun(fmDefaults?.printRun ?? '');
    setPresetChoice('family_default');
  }, [
    open,
    mode,
    book,
    familyName,
    existingBookCount,
    effectiveFamilyLayout.defaultVolumeNo,
    fmDefaults?.bookName,
    fmDefaults?.editor,
    fmDefaults?.publisher,
    fmDefaults?.volumeTitle,
    fmDefaults?.coverYear,
    fmDefaults?.editionRound,
    fmDefaults?.compilationDate,
    fmDefaults?.printSheets,
    fmDefaults?.printRun,
  ]);

  const filledMoreCount = useMemo(() => {
    let count = 0;
    if (compilationDate.trim()) count += 1;
    if (archiveCode.trim()) count += 1;
    if (normalizeStartPageNo(startPageNo) !== 1) count += 1;
    if (printSheets.trim()) count += 1;
    if (printRun.trim()) count += 1;
    return count;
  }, [compilationDate, archiveCode, startPageNo, printSheets, printRun]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = bookName.trim();
    if (!trimmedName) {
      setBookNameError('请输入谱书名称');
      return;
    }
    setBookNameError('');

    const normalizedStart = normalizeStartPageNo(startPageNo);
    const trimmedVolTitle = volumeTitle.trim();
    const trimmedCoverYear = coverYear.trim();
    const trimmedEditionRound = editionRound.trim();
    const trimmedArchiveCode = archiveCode.trim();
    const trimmedPrintSheets = printSheets.trim();
    const trimmedPrintRun = printRun.trim();

    if (mode === 'edit' && book) {
      // 保留该册已有的封面扉页覆写与 layoutOverride，仅更新基本信息字段
      const nextPublishingMeta: BookPublishingMeta = {
        ...(book.publishingMeta ?? {}),
        volumeTitle: trimmedVolTitle,
        coverYear: trimmedCoverYear,
        editionRound: trimmedEditionRound,
        archiveCode: trimmedArchiveCode,
        printSheets: trimmedPrintSheets,
        printRun: trimmedPrintRun,
      };
      void onSubmit({
        bookName: trimmedName,
        headerName: book.headerName?.trim() || trimmedName,
        hallName: book.hallName ?? familyHallName,
        volumeNo: sanitizeVolumeNo(volumeNo),
        editor: editor.trim(),
        compilationDate: compilationDate.trim(),
        publishingMeta: nextPublishingMeta,
        startPageNo: normalizedStart,
      });
      return;
    }

    const selectedPreset =
      presetChoice === 'family_default'
        ? null
        : (BOOK_STYLE_PRESETS.find((p) => p.id === presetChoice) ?? null);

    const createPublishingMeta: BookPublishingMeta = {
      ...(familyJunwang ? { junwang: familyJunwang } : {}),
      ...(trimmedVolTitle ? { volumeTitle: trimmedVolTitle } : {}),
      ...(trimmedCoverYear ? { coverYear: trimmedCoverYear } : {}),
      ...(trimmedEditionRound ? { editionRound: trimmedEditionRound } : {}),
      ...(trimmedArchiveCode ? { archiveCode: trimmedArchiveCode } : {}),
      ...(trimmedPrintSheets ? { printSheets: trimmedPrintSheets } : {}),
      ...(trimmedPrintRun ? { printRun: trimmedPrintRun } : {}),
      ...(selectedPreset
        ? { layoutOverride: selectedPreset.layoutPatch as BookLayoutOverride }
        : {}),
    };

    void onSubmit({
      bookName: trimmedName,
      headerName: trimmedName,
      hallName: familyHallName,
      volumeNo: sanitizeVolumeNo(volumeNo),
      editor: editor.trim(),
      compilationDate: compilationDate.trim(),
      publishingMeta: createPublishingMeta,
      startPageNo: normalizedStart,
      autoAssemble,
    });
  };

  const isCreate = mode === 'create';
  const modalTitle = isCreate ? '新建谱书' : '编辑谱书信息';

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="md"
      zIndexClass="z-[95]"
      closeOnBackdrop={!submitting}
      closeOnEsc={!submitting}
      ariaLabelledBy="book-basic-info-modal-title"
    >
      <ModalHeader
        title={modalTitle}
        titleId="book-basic-info-modal-title"
        icon={
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </span>
        }
        onClose={() => {
          if (!submitting) onClose();
        }}
        closeDisabled={submitting}
      />

      <form
        id="bookBasicInfoForm"
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-4">
          {/* 谱名（必填） */}
          <div className="space-y-1.5">
            <Label htmlFor="book-basic-name" className="flex items-center gap-0.5">
              <span>谱名</span>
              <span className="text-destructive">*</span>
            </Label>
            <Input
              id="book-basic-name"
              data-testid="book-basic-name-input"
              value={bookName}
              maxLength={200}
              disabled={submitting}
              autoFocus
              placeholder="如：桐梓毛台陈氏宗谱"
              onChange={(e) => {
                setBookName(e.target.value);
                if (bookNameError) setBookNameError('');
              }}
            />
            {bookNameError && (
              <p role="alert" className="text-[12px] text-destructive">
                {bookNameError}
              </p>
            )}
          </div>

          {/* 卷号 + 卷名 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="book-basic-volume-no">卷号</Label>
              <Input
                id="book-basic-volume-no"
                data-testid="book-basic-volume-no-input"
                value={volumeNo}
                maxLength={40}
                disabled={submitting}
                placeholder="如：卷一"
                onChange={(e) => setVolumeNo(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-basic-volume-title">卷名</Label>
              <Input
                id="book-basic-volume-title"
                value={volumeTitle}
                maxLength={80}
                disabled={submitting}
                placeholder="如：总谱 / 世系卷"
                onChange={(e) => setVolumeTitle(e.target.value)}
              />
            </div>
          </div>

          {/* 年份 + 修次（严格按「年份在前、修次在后」） */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="book-basic-cover-year">年份</Label>
              <Input
                id="book-basic-cover-year"
                data-testid="book-basic-cover-year-input"
                value={coverYear}
                maxLength={40}
                disabled={submitting}
                placeholder="如：2026年 / 丙午年"
                onChange={(e) => setCoverYear(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="book-basic-edition-round">修次</Label>
              <Input
                id="book-basic-edition-round"
                data-testid="book-basic-edition-round-input"
                value={editionRound}
                maxLength={60}
                disabled={submitting}
                placeholder="如：初修 / 重修 / 续修"
                onChange={(e) => setEditionRound(e.target.value)}
              />
            </div>
          </div>

          {/* 编者 */}
          <div className="space-y-1.5">
            <Label htmlFor="book-basic-editor">编者</Label>
            <Input
              id="book-basic-editor"
              value={editor}
              maxLength={120}
              disabled={submitting}
              placeholder="如：陈氏宗谱编纂委员会"
              onChange={(e) => setEditor(e.target.value)}
            />
          </div>

          {/* 谱例选择（仅新建模式：轻量 4 选 1，默认跟随家族默认） */}
          {isCreate && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <Label>初始谱例</Label>
                <span className="text-[11px] text-muted-foreground">
                  创建后可在「谱书设置」中精细调整封面扉页与体例
                </span>
              </div>
              <div
                role="radiogroup"
                aria-label="初始谱例"
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    {
                      id: 'family_default' as BookPresetChoice,
                      name: '跟随家族默认',
                      desc: `当前：${familyPreset.name}`,
                    },
                    ...BOOK_STYLE_PRESETS.map((p) => ({
                      id: p.id as BookPresetChoice,
                      name: p.name,
                      desc: p.subtitle,
                    })),
                  ] as const
                ).map((item) => {
                  const active = presetChoice === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={submitting}
                      data-testid={`book-basic-preset-${item.id}`}
                      onClick={() => setPresetChoice(item.id)}
                      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-left transition-all cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'border-primary bg-primary/[0.08] text-primary shadow-2xs'
                          : 'border-border/80 bg-background text-foreground hover:border-primary/40 hover:bg-muted/40'
                      }`}
                    >
                      <span className="mt-0.5">{PRESET_ICON[item.id]}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium">
                          {item.name}
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {item.desc}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* 折叠区：更多卷册信息 */}
          <div className="rounded-lg border border-border/75 bg-muted/20">
            <button
              type="button"
              onClick={() => setShowMore((v) => !v)}
              aria-expanded={showMore}
              data-testid="book-basic-more-toggle"
              className="flex w-full items-center justify-between px-3 py-2 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
            >
              <span>
                更多卷册信息
                {filledMoreCount > 0 ? `（已填 ${filledMoreCount} 项）` : '（可选）'}
              </span>
              {showMore ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            {showMore && (
              <div className="grid grid-cols-1 gap-3 border-t border-border/60 px-3 py-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="book-basic-compilation-date">编撰日期</Label>
                  <Input
                    id="book-basic-compilation-date"
                    value={compilationDate}
                    maxLength={40}
                    disabled={submitting}
                    placeholder="如：公元2026年岁次丙午"
                    onChange={(e) => setCompilationDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="book-basic-archive-code">领谱字号</Label>
                  <Input
                    id="book-basic-archive-code"
                    value={archiveCode}
                    maxLength={120}
                    disabled={submitting}
                    placeholder="如：第 001 号"
                    onChange={(e) => setArchiveCode(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="book-basic-start-page">起始页码</Label>
                  <Input
                    id="book-basic-start-page"
                    type="number"
                    min={1}
                    max={99999}
                    value={startPageNo}
                    disabled={submitting}
                    onChange={(e) => setStartPageNo(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="book-basic-print-sheets">页码</Label>
                  <Input
                    id="book-basic-print-sheets"
                    value={printSheets}
                    maxLength={40}
                    disabled={submitting}
                    placeholder="如：162页"
                    onChange={(e) => setPrintSheets(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="book-basic-print-run">印数</Label>
                  <Input
                    id="book-basic-print-run"
                    value={printRun}
                    maxLength={40}
                    disabled={submitting}
                    placeholder="如：100本"
                    onChange={(e) => setPrintRun(e.target.value)}
                  />
                </div>
              </div>
            )}
          </div>

          {isCreate && (
            <label
              htmlFor="book-basic-auto-assemble"
              className="flex items-start gap-2.5 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 cursor-pointer select-none"
            >
              <input
                id="book-basic-auto-assemble"
                type="checkbox"
                data-testid="book-basic-auto-assemble-checkbox"
                checked={autoAssemble}
                disabled={submitting}
                onChange={(e) => setAutoAssemble(e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-border accent-primary cursor-pointer"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium text-foreground">
                  自动收入当前家族的全部世系与谱文
                </span>
                <span className="block text-[12px] text-muted-foreground mt-0.5">
                  创建后立刻生成可翻阅的谱书草稿，随时可以增删或调整顺序
                </span>
              </span>
            </label>
          )}

          {error && (
            <p
              role="alert"
              className="text-[13px] text-destructive bg-destructive/5 border border-destructive/30 rounded-md px-3 py-2"
            >
              {error}
            </p>
          )}
        </ModalBody>

        <ModalFooter className="justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={submitting}
            className="yp-touch-target"
          >
            取消
          </Button>
          <Button
            type="submit"
            size="sm"
            disabled={submitting}
            data-testid={
              isCreate ? 'create-book-submit-btn' : 'edit-book-submit-btn'
            }
            className="yp-touch-target"
          >
            {submitting
              ? isCreate
                ? '创建中…'
                : '保存中…'
              : isCreate
                ? '立即创建'
                : '保存'}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};

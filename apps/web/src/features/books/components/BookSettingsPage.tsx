import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  ChevronRight,
  ImagePlus,
  Info,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  clearBookFrontMatterOverrides,
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  hasBookFrontMatterOverride,
  type BookFrontMatterStyle,
  type BookLayoutOverride,
  type BookPublishingMeta,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Switch } from '@/components/ui/switch';
import { useActiveProject } from '../../../hooks/useActiveProject';
import { errorMessage } from '../../../lib/api';
import { useBookStore } from '../../../store/useBookStore';
import { uploadArticleAssetRequest } from '../../articles/api';
import { useFamilyLayoutConfigQuery } from '../../dashboard/queries';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../domain/bookCover';
import {
  buildFrontMatterPages,
  FRONT_MATTER_CUSTODY_NOTE,
} from '../domain/bookFrontMatter';
import { resolveDirectionStep } from '../domain/bookFlipReaderModel';
import {
  BOOK_STYLE_PRESETS,
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../domain/bookLayoutPresets';
import { buildLiveLayoutPreviewPages } from '../domain/bookLayoutPreviewData';
import { resolvePaperDimensionsMm } from '../domain/bookTypesettingSpec';
import {
  useBookActions,
  useBookQrCodeQuery,
  useBookSaveState,
  useBooksQuery,
} from '../queries';
import type {
  BookLayoutConfig,
  BookMetaInput,
  BookRecord,
  CompiledPage,
} from '../types';
import { BookBasicInfoModal } from './BookBasicInfoModal';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsTab,
} from './BookLayoutSettingsPanel';
import { BASE_PAGE_WIDTH, DualPageBookSpread } from './BookLayoutStep';
import { CompiledPageRenderer, getBookFontStack } from './CompiledPageRenderer';
import {
  COVER_TEMPLATE_CARDS,
  TITLE_TEMPLATE_CARDS,
} from './frontMatterFields';
import {
  ScaledBookSpreadFrame,
  useMeasuredStageSize,
} from './ScaledBookSpreadFrame';

type SpreadId =
  | 'cover'
  | 'cover_inside_title'
  | 'copyright_toc'
  | 'lineage_tree'
  | 'lineage_table'
  | 'back_cover_inside'
  | 'back_cover';

const PREVIEW_SPREAD_IDS: readonly SpreadId[] = [
  'cover',
  'cover_inside_title',
  'copyright_toc',
  'lineage_tree',
  'lineage_table',
  'back_cover_inside',
  'back_cover',
];

interface OneClickBookTheme {
  id: string;
  name: string;
  subtitle: string;
  swatchHex: string;
  accentHex: string;
  coverStyle: BookFrontMatterStyle;
  coverPattern: CoverPatternId;
  presetId: BookStylePreset['id'];
}

const ONE_CLICK_BOOK_THEMES: readonly OneClickBookTheme[] = [
  {
    id: 'classic_indigo_thread',
    name: '经典藏青线装',
    subtitle: '藏青回纹 · 欧式古籍',
    swatchHex: '#0F213A',
    accentHex: '#F3EDE0',
    coverStyle: 'indigo_gold',
    coverPattern: 'pattern_1',
    presetId: 'euler',
  },
  {
    id: 'cinnabar_heritage',
    name: '朱砂古籍典藏',
    subtitle: '朱砂回纹 · 苏式垂丝',
    swatchHex: '#8E2925',
    accentHex: '#F6EEDF',
    coverStyle: 'cinnabar_gold',
    coverPattern: 'pattern_1',
    presetId: 'su',
  },
  {
    id: 'modern_clean_hardcover',
    name: '现代简约精装',
    subtitle: '素面精装 · 横排易读',
    swatchHex: '#1F3A5F',
    accentHex: '#FFFFFF',
    coverStyle: 'indigo_gold',
    coverPattern: 'none',
    presetId: 'modern_double',
  },
];

const SPLIT_RATIO_STORAGE_KEY = 'yunpu:book-settings-split-ratio';
const DEFAULT_SPLIT_PERCENT = 50;
const MIN_SPLIT_PERCENT = 30;
const MAX_SPLIT_PERCENT = 70;

function clampSplitPercent(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SPLIT_PERCENT;
  return Math.min(MAX_SPLIT_PERCENT, Math.max(MIN_SPLIT_PERCENT, value));
}

function readSavedSplitPercent(): number {
  if (typeof window === 'undefined') return DEFAULT_SPLIT_PERCENT;
  try {
    const raw = window.localStorage.getItem(SPLIT_RATIO_STORAGE_KEY);
    if (!raw) return DEFAULT_SPLIT_PERCENT;
    return clampSplitPercent(Number.parseFloat(raw));
  } catch {
    return DEFAULT_SPLIT_PERCENT;
  }
}

function writeSavedSplitPercent(percent: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      SPLIT_RATIO_STORAGE_KEY,
      String(Math.round(percent * 10) / 10),
    );
  } catch {
    // ignore storage errors
  }
}

function formatPaperSizeBookFormat(paperSize: string | undefined): string {
  if (paperSize === 'd16_210x285') return '大度16开 210×285mm';
  if (paperSize === 'k16_185x260') return '正度16开 185×260mm';
  return '标准线装 170×260mm';
}

const MiniInputRow: React.FC<{
  id: string;
  label: string;
  value: string;
  disabled?: boolean;
  maxLength?: number;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
}> = ({
  id,
  label,
  value,
  disabled = false,
  maxLength,
  onChange,
  onBlur,
  onFocus,
}) => (
  <div className="px-3.5 py-1.5">
    <div className="min-h-[30px] flex items-center justify-between gap-3">
      <label
        htmlFor={id}
        className="w-[76px] shrink-0 text-[13px] text-foreground select-none"
      >
        {label}
      </label>
      <input
        id={id}
        type="text"
        autoComplete="off"
        disabled={disabled}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        onFocus={onFocus}
        className="flex-1 min-w-0 h-8 rounded-md bg-transparent px-2 text-right text-[13px] text-foreground placeholder:text-muted-foreground/65 transition-colors focus:bg-[var(--surface-subtle)] focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
      />
    </div>
  </div>
);

const CustomBgUploadRow: React.FC<{
  projectId: string;
  pageKey: FrontMatterBgPageKey;
  imageUrl?: string;
  disabled?: boolean;
  onImageChange: (url: string | undefined) => void;
  onFocus?: () => void;
}> = ({ projectId, pageKey, imageUrl, disabled, onImageChange, onFocus }) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadArticleAssetRequest(projectId, file);
      onImageChange(res.url);
    } catch (err) {
      toast.error(`上传背景图失败：${errorMessage(err)}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="px-3.5 py-2 flex items-center justify-between gap-3"
      onPointerDown={onFocus}
    >
      <span className="text-[12px] text-muted-foreground">背景图片</span>
      <div className="flex items-center gap-2">
        {imageUrl && (
          <img
            src={imageUrl}
            alt="自定义背景"
            className="h-7 w-7 rounded border border-border object-cover"
          />
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleFileChange(e)}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || uploading}
          data-testid={`book-fm-bg-upload-${pageKey}`}
          onClick={() => inputRef.current?.click()}
          className="h-7 px-2.5 text-[12px] gap-1"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ImagePlus className="h-3.5 w-3.5" />
          )}
          <span>{imageUrl ? '更换图片' : '上传图片'}</span>
        </Button>
        {imageUrl && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onImageChange(undefined)}
            className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
            title="清除自定义背景"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    </div>
  );
};

export interface BookSettingsPageProps {
  bookId: string;
}

/**
 * 独立「谱书设置」页（ADR-0172）：
 * - 与「家族设置」（ProjectUnifiedSettingsSection）100% 同构；
 * - 左栏 50%：封面扉页 / 体例设置 双 Tab，自动保存至单册 publishingMeta 与 layoutOverride；
 * - 右栏 50%：古籍双页实时预览（支持 ←/→ 翻页快捷键与可拖拽分割线）；
 * - 顶栏支持「返回编排」「编辑谱书信息（轻量弹窗）」「恢复家族默认」。
 */
export const BookSettingsPage: React.FC<BookSettingsPageProps> = ({
  bookId,
}) => {
  const { projectId, project, canWrite } = useActiveProject();
  const navigate = useNavigate();
  const selectBook = useBookStore((s) => s.selectBook);

  const booksQuery = useBooksQuery(projectId);
  const books = booksQuery.data ?? [];
  const book = useMemo(
    () => books.find((b) => b.id === bookId) ?? null,
    [books, bookId],
  );

  const { data: familyLayoutRecord } = useFamilyLayoutConfigQuery(projectId);
  const familyLayout =
    familyLayoutRecord?.layoutConfig ?? DEFAULT_FAMILY_LAYOUT;
  const { data: bookQrCode } = useBookQrCodeQuery(projectId, bookId);
  const { updateBookMeta } = useBookActions(projectId);
  const saveState = useBookSaveState(projectId, bookId);

  // 同步当前选中谱书到侧栏
  useEffect(() => {
    if (projectId && bookId) {
      selectBook(projectId, bookId);
    }
  }, [projectId, bookId, selectBook]);

  // 本地草稿（0ms 驱动预览，防抖写回单册）
  const [localMeta, setLocalMeta] = useState<BookPublishingMeta>({});
  const [localBookName, setLocalBookName] = useState('');
  const [localVolumeNo, setLocalVolumeNo] = useState('');
  const [localEditor, setLocalEditor] = useState('');
  const [localCompilationDate, setLocalCompilationDate] = useState('');
  const [localStartPageNo, setLocalStartPageNo] = useState<number>(1);
  const hydratedBookIdRef = useRef<string>('');
  const saveTimerRef = useRef<number | null>(null);
  const latestDraftRef = useRef<{
    bookName: string;
    volumeNo: string;
    editor: string;
    compilationDate: string;
    startPageNo: number;
    publishingMeta: BookPublishingMeta;
  }>({
    bookName: '',
    volumeNo: '',
    editor: '',
    compilationDate: '',
    startPageNo: 1,
    publishingMeta: {},
  });

  useEffect(() => {
    if (!book) return;
    if (hydratedBookIdRef.current === book.id) return;
    hydratedBookIdRef.current = book.id;
    const meta = book.publishingMeta ?? {};
    setLocalMeta(meta);
    setLocalBookName(book.bookName);
    setLocalVolumeNo(book.volumeNo);
    setLocalEditor(book.editor);
    setLocalCompilationDate(book.compilationDate);
    setLocalStartPageNo(book.startPageNo ?? book.layoutConfig?.startPageNo ?? 1);
    latestDraftRef.current = {
      bookName: book.bookName,
      volumeNo: book.volumeNo,
      editor: book.editor,
      compilationDate: book.compilationDate,
      startPageNo: book.startPageNo ?? book.layoutConfig?.startPageNo ?? 1,
      publishingMeta: meta,
    };
  }, [book]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
    };
  }, []);

  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [activeTopTab, setActiveTopTab] = useState<'front_matter' | 'layout'>(
    'front_matter',
  );
  const [activeSpreadId, setActiveSpreadId] = useState<SpreadId>('cover');
  const [editInfoOpen, setEditInfoOpen] = useState(false);
  const [savingBasicInfo, setSavingBasicInfo] = useState(false);
  const [basicInfoError, setBasicInfoError] = useState<string | null>(null);
  const [uploadingQr, setUploadingQr] = useState(false);
  const qrInputRef = useRef<HTMLInputElement | null>(null);

  // 左右分割比例
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [splitPercent, setSplitPercent] = useState<number>(() =>
    readSavedSplitPercent(),
  );
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);
  const splitPercentRef = useRef(splitPercent);
  splitPercentRef.current = splitPercent;

  const commitBookPatch = useCallback(
    (
      nextDraft: typeof latestDraftRef.current,
      options?: { immediate?: boolean; replacePublishingMeta?: boolean },
    ) => {
      latestDraftRef.current = nextDraft;
      if (!book || !canWrite) return;
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      const run = () => {
        void updateBookMeta(book.id, {
          bookName: nextDraft.bookName,
          volumeNo: nextDraft.volumeNo,
          editor: nextDraft.editor,
          compilationDate: nextDraft.compilationDate,
          startPageNo: nextDraft.startPageNo,
          publishingMeta: nextDraft.publishingMeta,
          replacePublishingMeta: options?.replacePublishingMeta,
        });
      };
      if (options?.immediate) {
        run();
      } else {
        saveTimerRef.current = window.setTimeout(run, 360);
      }
    },
    [book, canWrite, updateBookMeta],
  );

  const flushPendingSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      commitBookPatch(latestDraftRef.current, { immediate: true });
    }
  }, [commitBookPatch]);

  const patchMeta = useCallback(
    (patch: Partial<BookPublishingMeta>, immediate = false) => {
      setLocalMeta((prev) => {
        const nextMeta: BookPublishingMeta = { ...prev, ...patch };
        commitBookPatch(
          { ...latestDraftRef.current, publishingMeta: nextMeta },
          { immediate },
        );
        return nextMeta;
      });
    },
    [commitBookPatch],
  );

  const patchLayoutOverride = useCallback(
    (patch: Partial<BookLayoutConfig>) => {
      const { startPageNo, ...rest } = patch;
      if (startPageNo !== undefined) {
        setLocalStartPageNo(startPageNo);
      }
      setLocalMeta((prev) => {
        const nextOverride: BookLayoutOverride = {
          ...(prev.layoutOverride ?? {}),
          ...(rest as Partial<BookLayoutOverride>),
        };
        const nextMeta: BookPublishingMeta = {
          ...prev,
          layoutOverride: nextOverride,
        };
        commitBookPatch(
          {
            ...latestDraftRef.current,
            startPageNo: startPageNo ?? latestDraftRef.current.startPageNo,
            publishingMeta: nextMeta,
          },
          { immediate: true },
        );
        return nextMeta;
      });
    },
    [commitBookPatch],
  );

  const handleSelectPreset = useCallback(
    (preset: BookStylePreset) => {
      patchLayoutOverride(preset.layoutPatch);
    },
    [patchLayoutOverride],
  );

  const handleResetToFamilyDefaults = useCallback(() => {
    if (!book || !canWrite) return;
    const cleared = clearBookFrontMatterOverrides(localMeta);
    delete cleared.layoutOverride;
    setLocalMeta(cleared);
    commitBookPatch(
      { ...latestDraftRef.current, publishingMeta: cleared },
      { immediate: true, replacePublishingMeta: true },
    );
    toast.success('已恢复跟随家族默认设置');
  }, [book, canWrite, localMeta, commitBookPatch]);

  const handleBasicInfoSubmit = async (values: BookMetaInput) => {
    if (!book) return;
    setSavingBasicInfo(true);
    setBasicInfoError(null);
    try {
      await updateBookMeta(book.id, values);
      const nextMeta = {
        ...localMeta,
        ...(values.publishingMeta ?? {}),
      };
      setLocalBookName(values.bookName);
      setLocalVolumeNo(values.volumeNo);
      setLocalEditor(values.editor);
      setLocalCompilationDate(values.compilationDate);
      setLocalStartPageNo(values.startPageNo ?? localStartPageNo);
      setLocalMeta(nextMeta);
      latestDraftRef.current = {
        bookName: values.bookName,
        volumeNo: values.volumeNo,
        editor: values.editor,
        compilationDate: values.compilationDate,
        startPageNo: values.startPageNo ?? localStartPageNo,
        publishingMeta: nextMeta,
      };
      setEditInfoOpen(false);
      toast.success('已更新谱书基本信息');
    } catch (err) {
      setBasicInfoError(errorMessage(err));
    } finally {
      setSavingBasicInfo(false);
    }
  };

  // 合成运行时完整版式（家族默认 + 单册覆写）
  const composedLayout = useMemo<BookLayoutConfig>(
    () => composeBookLayoutConfig(familyLayout, localMeta, localStartPageNo),
    [familyLayout, localMeta, localStartPageNo],
  );
  const resolvedLayout = useMemo(
    () => resolveBookLayoutOptions(composedLayout),
    [composedLayout],
  );
  const liveHallName = (book?.hallName || project?.hallName || '').trim();
  const hasOverrides = useMemo(
    () =>
      hasBookFrontMatterOverride(localMeta) ||
      Boolean(
        localMeta.layoutOverride &&
          Object.keys(localMeta.layoutOverride).length > 0,
      ),
    [localMeta],
  );

  const previewBook = useMemo<BookRecord>(() => {
    const fallbackName = project?.name ? `${project.name}家谱` : '家族谱书';
    return {
      id: book?.id ?? bookId,
      bookName: localBookName.trim() || fallbackName,
      headerName: book?.headerName?.trim() || localBookName.trim() || fallbackName,
      hallName: liveHallName,
      volumeNo: localVolumeNo.trim() || '卷一',
      editor: localEditor.trim(),
      compilationDate: localCompilationDate.trim(),
      sections: book?.sections ?? createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: localStartPageNo,
      layoutConfig: composedLayout,
      updatedAt: book?.updatedAt ?? '',
    };
  }, [
    book,
    bookId,
    project?.name,
    localBookName,
    localVolumeNo,
    localEditor,
    localCompilationDate,
    localStartPageNo,
    liveHallName,
    composedLayout,
  ]);

  // 预览对页计算（与 ProjectUnifiedSettingsSection 完全一致）
  const frontMatterPages = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall: liveHallName,
        qrImageDataUrl:
          composedLayout.publishingMeta?.copyrightQrImageUrl ||
          bookQrCode?.resolvedDataUrl,
        qrUrl: bookQrCode?.qrUrl,
      }),
    [
      previewBook,
      liveHallName,
      composedLayout.publishingMeta?.copyrightQrImageUrl,
      bookQrCode?.resolvedDataUrl,
      bookQrCode?.qrUrl,
    ],
  );
  const interiorBundle = useMemo(
    () => buildLiveLayoutPreviewPages(previewBook, composedLayout),
    [previewBook, composedLayout],
  );

  const spreadIndex = PREVIEW_SPREAD_IDS.indexOf(activeSpreadId);
  const leftDelta = resolveDirectionStep('left', resolvedLayout.openDirection);
  const rightDelta = resolveDirectionStep('right', resolvedLayout.openDirection);
  const canGoLeft =
    spreadIndex + leftDelta >= 0 &&
    spreadIndex + leftDelta < PREVIEW_SPREAD_IDS.length;
  const canGoRight =
    spreadIndex + rightDelta >= 0 &&
    spreadIndex + rightDelta < PREVIEW_SPREAD_IDS.length;

  const stepSpread = useCallback((delta: number) => {
    setActiveSpreadId((prev) => {
      const idx = PREVIEW_SPREAD_IDS.indexOf(prev);
      const nextIdx = idx + delta;
      if (nextIdx < 0 || nextIdx >= PREVIEW_SPREAD_IDS.length) return prev;
      return PREVIEW_SPREAD_IDS[nextIdx]!;
    });
  }, []);

  // 左右方向键翻页快捷键（与家族设置一致，输入控件聚焦时不拦截）
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable ||
          target.getAttribute('role') === 'separator'
        ) {
          return;
        }
      }
      if (e.key === 'ArrowLeft' && canGoLeft) {
        e.preventDefault();
        stepSpread(leftDelta);
      } else if (e.key === 'ArrowRight' && canGoRight) {
        e.preventDefault();
        stepSpread(rightDelta);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [canGoLeft, canGoRight, leftDelta, rightDelta, stepSpread]);

  // 单页/双页预览尺寸自适应
  const { stageRef, stageSize } = useMeasuredStageSize();
  const paperDims = useMemo(
    () => resolvePaperDimensionsMm(composedLayout.paperSize),
    [composedLayout.paperSize],
  );
  const basePageH = Math.round(
    (BASE_PAGE_WIDTH * paperDims.heightMm) / paperDims.widthMm,
  );
  const fontFamilyCss = useMemo(
    () => getBookFontStack(composedLayout.fontFamily),
    [composedLayout.fontFamily],
  );

  const singleCoverPage: CompiledPage | null = useMemo(() => {
    if (activeSpreadId === 'cover') {
      return frontMatterPages.coverSpread[0] ?? null;
    }
    if (activeSpreadId === 'back_cover') {
      return frontMatterPages.coverSpread[1] ?? null;
    }
    return null;
  }, [activeSpreadId, frontMatterPages]);

  const bookSpread = useMemo(() => {
    if (singleCoverPage) return null;
    if (activeSpreadId === 'cover_inside_title') {
      return {
        id: 'toc_index' as const,
        label: '封二 · 扉页',
        pages: [
          frontMatterPages.insideSpread[0],
          frontMatterPages.titleSpread[0],
        ] as [CompiledPage, CompiledPage],
      };
    }
    if (activeSpreadId === 'copyright_toc') {
      return {
        id: 'toc_index' as const,
        label: '牌记 · 目录',
        pages: [
          frontMatterPages.titleSpread[1],
          interiorBundle.tocPage,
        ] as [CompiledPage, CompiledPage],
      };
    }
    if (activeSpreadId === 'lineage_tree') {
      return interiorBundle.spreads[1] ?? null;
    }
    if (activeSpreadId === 'lineage_table') {
      return interiorBundle.spreads[2] ?? null;
    }
    if (activeSpreadId === 'back_cover_inside') {
      return {
        id: 'lineage_table' as const,
        label: '正文末页 · 封三',
        pages: [
          interiorBundle.tablePage2,
          frontMatterPages.insideSpread[1],
        ] as [CompiledPage, CompiledPage],
      };
    }
    return null;
  }, [activeSpreadId, singleCoverPage, frontMatterPages, interiorBundle]);

  const interiorFitScale = useMemo(() => {
    const availW = Math.max(200, stageSize.width - 72);
    const availH = Math.max(200, stageSize.height - 28);
    const targetW = singleCoverPage ? BASE_PAGE_WIDTH : BASE_PAGE_WIDTH * 2 + 12;
    return Math.min(availW / targetW, availH / basePageH, 1.35);
  }, [stageSize.width, stageSize.height, singleCoverPage, basePageH]);

  // 拖拽分割线
  const handleSplitterPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);
  };
  const handleSplitterPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingSplit || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.width <= 0) return;
    const next = clampSplitPercent(((e.clientX - rect.left) / rect.width) * 100);
    setSplitPercent(next);
  };
  const handleSplitterPointerEnd = () => {
    if (!isDraggingSplit) return;
    setIsDraggingSplit(false);
    writeSavedSplitPercent(splitPercentRef.current);
  };
  const handleSplitterReset = () => {
    setSplitPercent(DEFAULT_SPLIT_PERCENT);
    writeSavedSplitPercent(DEFAULT_SPLIT_PERCENT);
  };
  const handleSplitterKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = clampSplitPercent(splitPercent - 2);
      setSplitPercent(next);
      writeSavedSplitPercent(next);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = clampSplitPercent(splitPercent + 2);
      setSplitPercent(next);
      writeSavedSplitPercent(next);
    }
  };

  const handleLayoutSectionInteract = (section: LayoutSettingsTab) => {
    if (section === 'lineage') {
      setActiveSpreadId('lineage_tree');
    } else if (section === 'biography') {
      setActiveSpreadId('lineage_table');
    } else if (section === 'header' || section === 'style') {
      setActiveSpreadId('lineage_table');
    }
  };

  if (booksQuery.isPending && !book) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-[13px] text-muted-foreground">
        正在加载谱书设置…
      </div>
    );
  }

  if (!book) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-[14px] font-medium text-foreground">
          未找到该谱书，可能已被删除
        </p>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            void navigate({
              to: '/projects/$projectId/books',
              params: { projectId },
            })
          }
        >
          返回谱书编排
        </Button>
      </div>
    );
  }

  const effectiveMeta = composedLayout.publishingMeta ?? {};
  const coverStyle = normalizeCoverStyle(effectiveMeta.pageTemplates?.cover);
  const titleStyle = normalizeTitleStyle(effectiveMeta.pageTemplates?.title);
  const coverPattern: CoverPatternId =
    (composedLayout.coverPattern as CoverPatternId | undefined) ?? 'none';
  const coverTitleSlipStyle: CoverTitleSlipStyle =
    (composedLayout.coverTitleSlipStyle as CoverTitleSlipStyle | undefined) ??
    'white';

  const coverBgCustom = effectiveMeta.customPageBgModes?.cover === 'custom';
  const coverInsideBgCustom =
    effectiveMeta.customPageBgModes?.cover_inside === 'custom';
  const titleBgCustom =
    effectiveMeta.customPageBgModes?.title_page === 'custom';
  const copyrightBgCustom =
    effectiveMeta.customPageBgModes?.copyright === 'custom';
  const backCoverInsideBgCustom =
    effectiveMeta.customPageBgModes?.back_cover_inside === 'custom';
  const backCoverBgCustom =
    effectiveMeta.customPageBgModes?.back_cover === 'custom';

  const showCoverJunwang = composedLayout.showCoverJunwang !== false;
  const showBackJunwang = composedLayout.showBackCoverJunwang !== false;
  const showBackHallName = composedLayout.showBackCoverHallName !== false;
  const showBackSeal = composedLayout.showBackCoverSeal === true;
  const showBackCustody = composedLayout.showBackCoverCustodyNote !== false;
  const showCopyrightQr = effectiveMeta.showCopyrightQr !== false;
  const uploadedCopyrightQrUrl =
    effectiveMeta.copyrightQrImageUrl || bookQrCode?.resolvedDataUrl;

  const patchPageBgMode = (
    pageKey: FrontMatterBgPageKey,
    mode: 'default' | 'custom',
  ) => {
    patchMeta(
      {
        customPageBgModes: {
          ...(localMeta.customPageBgModes ?? {}),
          [pageKey]: mode,
        },
      },
      true,
    );
  };

  const patchPageBgImage = (
    pageKey: FrontMatterBgPageKey,
    url: string | undefined,
  ) => {
    const nextImages = { ...(localMeta.customPageImages ?? {}) };
    if (url) {
      nextImages[pageKey] = url;
    } else {
      delete nextImages[pageKey];
    }
    patchMeta({ customPageImages: nextImages }, true);
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingQr(true);
    try {
      const res = await uploadArticleAssetRequest(projectId, file);
      patchMeta({ copyrightQrImageUrl: res.url, showCopyrightQr: true }, true);
    } catch (err) {
      toast.error(`上传二维码失败：${errorMessage(err)}`);
    } finally {
      setUploadingQr(false);
    }
  };

  const defaultIssueDate = `${new Date().getFullYear()}年`;
  const applyOneClickTheme = (theme: OneClickBookTheme) => {
    if (!canWrite) return;
    const preset = BOOK_STYLE_PRESETS.find((item) => item.id === theme.presetId);
    setActiveSpreadId('cover');
    const nextMeta: BookPublishingMeta = {
      ...latestDraftRef.current.publishingMeta,
      pageTemplates: {
        ...(latestDraftRef.current.publishingMeta.pageTemplates ?? {}),
        cover: theme.coverStyle,
      },
      customPageBgModes: {
        ...(latestDraftRef.current.publishingMeta.customPageBgModes ?? {}),
        cover: 'default',
      },
      coverPattern: theme.coverPattern,
      ...(preset
        ? {
            layoutOverride: {
              ...(latestDraftRef.current.publishingMeta.layoutOverride ?? {}),
              ...(preset.layoutPatch as BookLayoutOverride),
            },
          }
        : {}),
    };
    setLocalMeta(nextMeta);
    commitBookPatch(
      {
        ...latestDraftRef.current,
        publishingMeta: nextMeta,
      },
      { immediate: true },
    );
    toast.success(`已切换为「${theme.name}」风格`);
  };

  const displayBookFormat =
    effectiveMeta.bookFormat ?? formatPaperSizeBookFormat(composedLayout.paperSize);

  return (
    <div className="flex-1 h-full overflow-y-auto lg:overflow-hidden bg-background">
      <div className="h-full px-3 py-3 md:px-5 md:py-4">
        <div
          ref={containerRef}
          data-testid="book-settings-page"
          className="h-full flex flex-col lg:flex-row gap-4 lg:gap-0 min-h-0"
        >
          {/* 左栏 50%：谱书设置（封面扉页 / 体例设置） */}
          <div
            style={{ ['--left-w' as string]: `${splitPercent}%` }}
            className="w-full lg:w-[var(--left-w)] lg:shrink-0 lg:h-full lg:overflow-y-auto lg:pr-3 space-y-4 min-h-0"
          >
            {/* 粘性顶栏：返回编排 + 谱书名 + 编辑基本信息 + 2 Tab + 自动保存 / 恢复家族默认 */}
            <div className="sticky top-0 z-10 -mx-3 px-3 pt-0.5 pb-2 bg-background/95 backdrop-blur-xs border-b border-border/60 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Link
                    to="/projects/$projectId/books"
                    params={{ projectId }}
                    search={{ book: book.id }}
                    data-testid="book-settings-back-link"
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>返回编排</span>
                  </Link>
                  <h1 className="truncate text-[14px] font-semibold text-foreground">
                    {localBookName || book.bookName}
                  </h1>
                  {localVolumeNo && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground shrink-0">
                      {localVolumeNo}
                    </span>
                  )}
                </div>
                {canWrite && (
                  <button
                    type="button"
                    data-testid="book-settings-edit-info-btn"
                    onClick={() => {
                      setBasicInfoError(null);
                      setEditInfoOpen(true);
                    }}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border/80 bg-background px-2 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer shrink-0"
                  >
                    <Info className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>编辑谱书信息</span>
                  </button>
                )}
              </div>



              <div className="px-1 flex items-center justify-between gap-2">
                <div
                  role="status"
                  aria-live="polite"
                  data-testid="book-settings-autosave-status"
                  className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground"
                >
                  {!canWrite ? (
                    <span>只读预览</span>
                  ) : saveState.status === 'saving' ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                      <span>保存中…</span>
                    </>
                  ) : saveState.status === 'saved' ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span>已自动保存</span>
                    </>
                  ) : (
                    <span>修改即时生效</span>
                  )}
                </div>

                {canWrite && (
                  <button
                    type="button"
                    disabled={!hasOverrides}
                    data-testid="book-settings-reset-family-defaults-btn"
                    onClick={handleResetToFamilyDefaults}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground disabled:opacity-45 disabled:pointer-events-none transition-colors cursor-pointer"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    <span>恢复家族默认</span>
                  </button>
                )}
              </div>
            </div>

            {/* Tier 1: 一键风格精选预设（ADR-0173） */}
            <section
              aria-label="一键风格"
              data-testid="book-settings-quick-themes"
              className="space-y-2"
            >
              <div className="px-1 flex items-center gap-1.5 text-[12px] font-medium text-muted-foreground">
                <Sparkles className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                <span>一键风格（点一下整体生效）</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {ONE_CLICK_BOOK_THEMES.map((theme) => {
                  const active =
                    !coverBgCustom &&
                    coverStyle === theme.coverStyle &&
                    coverPattern === theme.coverPattern &&
                    composedLayout.lineageStyle === theme.presetId;
                  return (
                    <button
                      key={theme.id}
                      type="button"
                      disabled={!canWrite}
                      data-testid={`book-quick-theme-${theme.id}`}
                      onClick={() => applyOneClickTheme(theme)}
                      className={`rounded-xl border p-2.5 text-left transition-all cursor-pointer disabled:opacity-60 ${
                        active
                          ? 'border-primary bg-primary/[0.06] ring-1 ring-primary/30'
                          : 'border-border/75 bg-card hover:border-primary/40'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          aria-hidden="true"
                          className="h-5 w-4 rounded-[3px] border border-black/15 inline-flex items-center justify-center shrink-0"
                          style={{ backgroundColor: theme.swatchHex }}
                        >
                          <span
                            className="h-2.5 w-1.5 rounded-[1px]"
                            style={{ backgroundColor: theme.accentHex }}
                          />
                        </span>
                        {active && (
                          <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                        )}
                      </div>
                      <div className="mt-2 text-[13px] font-semibold text-foreground leading-tight">
                        {theme.name}
                      </div>
                      <div className="mt-0.5 text-[11px] text-muted-foreground leading-snug">
                        {theme.subtitle}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Tier 2: 高频常用设置（封面外观 + 核心版式 + 牌记核心项） */}
            <section
              aria-label="常用外观与版式"
              data-testid="book-settings-quick-controls"
              className="space-y-1.5"
            >
              <div className="px-1 text-[12px] font-medium text-muted-foreground">
                常用设置
              </div>
              <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                {/* 封面颜色 */}
                <div
                  className="min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2"
                  onPointerDown={() => setActiveSpreadId('cover')}
                >
                  <span className="w-[64px] shrink-0 text-[13px] text-foreground select-none">
                    封面颜色
                  </span>
                  <div className="flex flex-1 flex-wrap items-center justify-end gap-1">
                    {COVER_TEMPLATE_CARDS.map((card) => {
                      const active = !coverBgCustom && coverStyle === card.style;
                      return (
                        <button
                          key={card.style}
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            setActiveSpreadId('cover');
                            patchMeta(
                              {
                                pageTemplates: {
                                  ...(localMeta.pageTemplates ?? {}),
                                  cover: card.style as BookFrontMatterStyle,
                                },
                                customPageBgModes: {
                                  ...(localMeta.customPageBgModes ?? {}),
                                  cover: 'default',
                                },
                              },
                              true,
                            );
                          }}
                          className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:opacity-60 ${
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

                {/* 封面暗纹 */}
                <div
                  className="min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-2"
                  onPointerDown={() => setActiveSpreadId('cover')}
                >
                  <span className="w-[64px] shrink-0 text-[13px] text-foreground select-none">
                    封面暗纹
                  </span>
                  <div className="flex flex-1 flex-wrap items-center justify-end gap-1">
                    {COVER_PATTERN_OPTIONS.map((opt) => {
                      const active = coverPattern === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            setActiveSpreadId('cover');
                            patchMeta({ coverPattern: opt.id }, true);
                          }}
                          className={`h-7 px-2 rounded-md border text-[12px] transition-all cursor-pointer disabled:opacity-60 ${
                            active
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 装帧与阅读方向 */}
                <div
                  className="min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-3"
                  onPointerDown={() => setActiveSpreadId('cover')}
                >
                  <label
                    htmlFor="book-quick-binding"
                    className="w-[64px] shrink-0 text-[13px] text-foreground select-none"
                  >
                    装帧方式
                  </label>
                  <FormSelect
                    id="book-quick-binding"
                    size="sm"
                    disabled={!canWrite}
                    value={composedLayout.bindingStyle}
                    onValueChange={(value) => {
                      const nextBinding =
                        value as BookLayoutConfig['bindingStyle'];
                      patchLayoutOverride({
                        bindingStyle: nextBinding,
                        openDirection: nextBinding === 'thread' ? 'right' : 'left',
                      });
                    }}
                    options={[
                      { value: 'thread', label: '古籍线装（右开）' },
                      { value: 'hardcover', label: '现代精装（左开）' },
                    ]}
                    className="w-[180px]"
                  />
                </div>

                {/* 纸张大小 */}
                <div
                  className="min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-3"
                  onPointerDown={() => setActiveSpreadId('lineage_tree')}
                >
                  <label
                    htmlFor="book-quick-paper"
                    className="w-[64px] shrink-0 text-[13px] text-foreground select-none"
                  >
                    纸张尺寸
                  </label>
                  <FormSelect
                    id="book-quick-paper"
                    size="sm"
                    disabled={!canWrite}
                    value={composedLayout.paperSize}
                    onValueChange={(value) =>
                      patchLayoutOverride({
                        paperSize: value as BookLayoutConfig['paperSize'],
                      })
                    }
                    options={[
                      { value: 'thread_185x290', label: '标准线装 185×290mm' },
                      { value: 'k16_185x260', label: '正度16开 185×260mm' },
                      { value: 'd16_210x285', label: '大度16开 210×285mm' },
                    ]}
                    className="w-[180px]"
                  />
                </div>

                {/* 简繁体 */}
                <div
                  className="min-h-[42px] px-3.5 py-2 flex items-center justify-between gap-3"
                  onPointerDown={() => setActiveSpreadId('lineage_tree')}
                >
                  <label
                    htmlFor="book-quick-script"
                    className="w-[64px] shrink-0 text-[13px] text-foreground select-none"
                  >
                    繁简文字
                  </label>
                  <FormSelect
                    id="book-quick-script"
                    size="sm"
                    disabled={!canWrite}
                    value={composedLayout.scriptConversion ?? 'none'}
                    onValueChange={(value) =>
                      patchLayoutOverride({
                        scriptConversion:
                          value as BookLayoutConfig['scriptConversion'],
                      })
                    }
                    options={[
                      { value: 'none', label: '保持原文（默认简体）' },
                      { value: 'traditional', label: '全文转为繁体' },
                      { value: 'simplified', label: '全文转为简体' },
                    ]}
                    className="w-[180px]"
                  />
                </div>

                {/* 牌记核心项：出版时间 + 印数 */}
                <MiniInputRow
                  id="book-quick-issue-date"
                  label="出版时间"
                  disabled={!canWrite}
                  maxLength={40}
                  value={effectiveMeta.issueDate ?? defaultIssueDate}
                  onChange={(v) => patchMeta({ issueDate: v })}
                  onFocus={() => setActiveSpreadId('copyright_toc')}
                  onBlur={flushPendingSave}
                />
                <MiniInputRow
                  id="book-quick-print-run"
                  label="印数"
                  disabled={!canWrite}
                  maxLength={40}
                  value={effectiveMeta.printRun ?? ''}
                  onChange={(v) => patchMeta({ printRun: v })}
                  onFocus={() => setActiveSpreadId('copyright_toc')}
                  onBlur={flushPendingSave}
                />
              </div>
            </section>

            {/* Tier 3: 折叠高级排版与封扉精调（默认收起，保留 100% 专业参数） */}
            <div className="rounded-xl border border-border/80 bg-card/60 overflow-hidden mb-6">
              <button
                type="button"
                data-testid="book-settings-advanced-toggle"
                aria-expanded={showAdvancedSettings}
                onClick={() => setShowAdvancedSettings((v) => !v)}
                className="yp-touch-target w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-muted/40 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <SlidersHorizontal
                    className="h-3.5 w-3.5 text-muted-foreground shrink-0"
                    aria-hidden="true"
                  />
                  <span className="text-[13px] font-medium text-foreground truncate">
                    高级排版与封扉精调
                  </span>
                  <span className="text-[11px] text-muted-foreground hidden sm:inline">
                    （封扉背景图 / 鱼尾边栏 / 吊线图与传记细项）
                  </span>
                </div>
                {showAdvancedSettings ? (
                  <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                )}
              </button>

              {showAdvancedSettings && (
                <div className="border-t border-border/60 p-3 space-y-4">
                  <div
                    role="tablist"
                    aria-label="谱书设置分类"
                    data-testid="book-settings-top-tabs"
                    className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--surface-subtle)] border border-border/60"
                  >
                    {(
                      [
                        { id: 'front_matter', label: '封面扉页精调' },
                        { id: 'layout', label: '体例与排版精调' },
                      ] as const
                    ).map((tab) => {
                      const active = activeTopTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          data-testid={`book-settings-tab-${tab.id}`}
                          onClick={() => {
                            setActiveTopTab(tab.id);
                            if (tab.id === 'front_matter') {
                              setActiveSpreadId('cover');
                            } else {
                              setActiveSpreadId('lineage_tree');
                            }
                          }}
                          className={`yp-touch-target h-8 px-2 rounded-md text-[13px] font-medium transition-all cursor-pointer inline-flex items-center justify-center whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                            active
                              ? 'bg-card text-primary shadow-2xs border border-primary/25 font-semibold'
                              : 'text-muted-foreground hover:text-foreground border border-transparent'
                          }`}
                        >
                          {tab.label}
                        </button>
                      );
                    })}
                  </div>

            {/* Tab 1: 封面扉页 */}
            {activeTopTab === 'front_matter' && (
              <section
                role="tabpanel"
                aria-label="封面扉页"
                data-testid="book-settings-section-front-matter"
                className="space-y-4 pb-6"
              >
                {/* 封一 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('cover')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    封一
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <MiniInputRow
                      id="book-fm-book-name"
                      label="谱名"
                      disabled={!canWrite}
                      maxLength={200}
                      value={localBookName}
                      onChange={(v) => {
                        setLocalBookName(v);
                        commitBookPatch({
                          ...latestDraftRef.current,
                          bookName: v,
                        });
                      }}
                      onFocus={() => setActiveSpreadId('cover')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-volume-no"
                      label="卷号"
                      disabled={!canWrite}
                      maxLength={40}
                      value={localVolumeNo}
                      onChange={(v) => {
                        setLocalVolumeNo(v);
                        commitBookPatch({
                          ...latestDraftRef.current,
                          volumeNo: v,
                        });
                      }}
                      onFocus={() => setActiveSpreadId('cover')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-volume-title"
                      label="卷名"
                      disabled={!canWrite}
                      maxLength={80}
                      value={effectiveMeta.volumeTitle ?? ''}
                      onChange={(v) => patchMeta({ volumeTitle: v })}
                      onFocus={() => setActiveSpreadId('cover')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-cover-year"
                      label="年份"
                      disabled={!canWrite}
                      maxLength={40}
                      value={effectiveMeta.coverYear ?? ''}
                      onChange={(v) => patchMeta({ coverYear: v })}
                      onFocus={() => setActiveSpreadId('cover')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-edition-round"
                      label="修次"
                      disabled={!canWrite}
                      maxLength={60}
                      value={effectiveMeta.editionRound ?? ''}
                      onChange={(v) => patchMeta({ editionRound: v })}
                      onFocus={() => setActiveSpreadId('cover')}
                      onBlur={flushPendingSave}
                    />

                    {/* 颜色 / 自定义背景 */}
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
                        颜色
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="封一颜色"
                        className="flex flex-1 flex-wrap items-center justify-end gap-1"
                      >
                        {COVER_TEMPLATE_CARDS.map((card) => {
                          const active = !coverBgCustom && coverStyle === card.style;
                          return (
                            <button
                              key={card.style}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              disabled={!canWrite}
                              data-testid={`book-cover-tpl-${card.style}`}
                              onClick={() => {
                                setActiveSpreadId('cover');
                                patchMeta(
                                  {
                                    pageTemplates: {
                                      ...(localMeta.pageTemplates ?? {}),
                                      cover: card.style as BookFrontMatterStyle,
                                    },
                                    customPageBgModes: {
                                      ...(localMeta.customPageBgModes ?? {}),
                                      cover: 'default',
                                    },
                                  },
                                  true,
                                );
                              }}
                              className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:opacity-60 ${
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
                        <button
                          type="button"
                          role="radio"
                          aria-checked={coverBgCustom}
                          disabled={!canWrite}
                          onClick={() => {
                            setActiveSpreadId('cover');
                            patchPageBgMode('cover', 'custom');
                          }}
                          className={`shrink-0 inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                            coverBgCustom
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          自定义
                        </button>
                      </div>
                    </div>
                    {coverBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="cover"
                        imageUrl={effectiveMeta.customPageImages?.cover}
                        disabled={!canWrite}
                        onImageChange={(u) => patchPageBgImage('cover', u)}
                        onFocus={() => setActiveSpreadId('cover')}
                      />
                    )}

                    {/* 暗纹 */}
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
                        暗纹
                      </span>
                      <div className="w-[120px]">
                        <FormSelect
                          size="sm"
                          aria-label="封一暗纹"
                          disabled={!canWrite}
                          value={coverPattern}
                          onValueChange={(v) => {
                            setActiveSpreadId('cover');
                            patchMeta(
                              { coverPattern: v as CoverPatternId },
                              true,
                            );
                          }}
                          className="w-full bg-background"
                          options={COVER_PATTERN_OPTIONS.map((opt) => ({
                            value: opt.id,
                            label: opt.label,
                          }))}
                        />
                      </div>
                    </div>

                    {/* 签条样式 */}
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
                        签条
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="封一签条样式"
                        className="flex items-center gap-1.5"
                      >
                        {COVER_TITLE_SLIP_OPTIONS.map((opt) => {
                          const active = coverTitleSlipStyle === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              role="radio"
                              aria-checked={active}
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('cover');
                                patchMeta(
                                  { coverTitleSlipStyle: opt.id },
                                  true,
                                );
                              }}
                              className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                                active
                                  ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                  : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* 封一郡望开关 */}
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showCoverJunwang"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        郡望
                      </label>
                      <Switch
                        id="book-fm-showCoverJunwang"
                        disabled={!canWrite}
                        checked={showCoverJunwang}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('cover');
                          patchMeta({ showCoverJunwang: checked }, true);
                        }}
                      />
                    </div>
                  </div>
                </div>

                {/* 封二 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('cover_inside_title')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    封二
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                        背景
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'default', label: '白色' },
                            { id: 'custom', label: '自定义' },
                          ] as const
                        ).map((opt) => {
                          const active =
                            (coverInsideBgCustom ? 'custom' : 'default') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('cover_inside_title');
                                patchPageBgMode('cover_inside', opt.id);
                              }}
                              className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                                active
                                  ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                  : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {coverInsideBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="cover_inside"
                        imageUrl={effectiveMeta.customPageImages?.cover_inside}
                        disabled={!canWrite}
                        onImageChange={(u) => patchPageBgImage('cover_inside', u)}
                        onFocus={() => setActiveSpreadId('cover_inside_title')}
                      />
                    )}
                  </div>
                </div>

                {/* 扉页 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('cover_inside_title')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    扉页
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
                      <span className="w-[62px] shrink-0 text-[13px] text-foreground select-none">
                        扉页内容
                      </span>
                      <div className="flex flex-1 flex-wrap items-center justify-end gap-1 min-w-0">
                        {TITLE_TEMPLATE_CARDS.map((card) => {
                          const active = !titleBgCustom && titleStyle === card.style;
                          return (
                            <button
                              key={card.style}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('cover_inside_title');
                                patchMeta(
                                  {
                                    pageTemplates: {
                                      ...(localMeta.pageTemplates ?? {}),
                                      title: card.style as BookFrontMatterStyle,
                                    },
                                    customPageBgModes: {
                                      ...(localMeta.customPageBgModes ?? {}),
                                      title_page: 'default',
                                    },
                                  },
                                  true,
                                );
                              }}
                              className={`inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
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
                        <button
                          type="button"
                          disabled={!canWrite}
                          onClick={() => {
                            setActiveSpreadId('cover_inside_title');
                            patchPageBgMode('title_page', 'custom');
                          }}
                          className={`inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                            titleBgCustom
                              ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                              : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                          }`}
                        >
                          自定义
                        </button>
                      </div>
                    </div>
                    {titleBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="title_page"
                        imageUrl={effectiveMeta.customPageImages?.title_page}
                        disabled={!canWrite}
                        onImageChange={(u) => patchPageBgImage('title_page', u)}
                        onFocus={() => setActiveSpreadId('cover_inside_title')}
                      />
                    )}
                    <MiniInputRow
                      id="book-fm-compilation-date"
                      label="编撰日期"
                      disabled={!canWrite}
                      maxLength={40}
                      value={localCompilationDate}
                      onChange={(v) => {
                        setLocalCompilationDate(v);
                        commitBookPatch({
                          ...latestDraftRef.current,
                          compilationDate: v,
                        });
                      }}
                      onFocus={() => setActiveSpreadId('cover_inside_title')}
                      onBlur={flushPendingSave}
                    />
                  </div>
                </div>

                {/* 牌记 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('copyright_toc')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    牌记
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                        背景
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'default', label: '白色' },
                            { id: 'custom', label: '自定义' },
                          ] as const
                        ).map((opt) => {
                          const active =
                            (copyrightBgCustom ? 'custom' : 'default') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('copyright_toc');
                                patchPageBgMode('copyright', opt.id);
                              }}
                              className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                                active
                                  ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                  : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {copyrightBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="copyright"
                        imageUrl={effectiveMeta.customPageImages?.copyright}
                        disabled={!canWrite}
                        onImageChange={(u) => patchPageBgImage('copyright', u)}
                        onFocus={() => setActiveSpreadId('copyright_toc')}
                      />
                    )}
                    <MiniInputRow
                      id="book-fm-editor"
                      label="编者"
                      disabled={!canWrite}
                      maxLength={120}
                      value={localEditor}
                      onChange={(v) => {
                        setLocalEditor(v);
                        commitBookPatch({
                          ...latestDraftRef.current,
                          editor: v,
                        });
                      }}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-issue-date"
                      label="出版时间"
                      disabled={!canWrite}
                      maxLength={60}
                      value={effectiveMeta.issueDate ?? defaultIssueDate}
                      onChange={(v) => patchMeta({ issueDate: v })}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-book-format"
                      label="开本"
                      disabled={!canWrite}
                      maxLength={60}
                      value={displayBookFormat}
                      onChange={(v) => patchMeta({ bookFormat: v })}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-print-sheets"
                      label="页码"
                      disabled={!canWrite}
                      maxLength={40}
                      value={effectiveMeta.printSheets ?? '162页'}
                      onChange={(v) => patchMeta({ printSheets: v })}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                      onBlur={flushPendingSave}
                    />
                    <MiniInputRow
                      id="book-fm-print-run"
                      label="印数"
                      disabled={!canWrite}
                      maxLength={40}
                      value={effectiveMeta.printRun ?? '100本'}
                      onChange={(v) => patchMeta({ printRun: v })}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                      onBlur={flushPendingSave}
                    />
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showCopyrightQr"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        电子谱二维码
                      </label>
                      <div className="flex items-center gap-2">
                        {showCopyrightQr && canWrite && (
                          <>
                            <input
                              ref={qrInputRef}
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => void handleUploadQr(e)}
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={uploadingQr}
                              onClick={() => qrInputRef.current?.click()}
                              className="h-7 px-2 text-[12px]"
                            >
                              {uploadingQr ? '上传中…' : '上传自定义码'}
                            </Button>
                          </>
                        )}
                        <Switch
                          id="book-fm-showCopyrightQr"
                          disabled={!canWrite}
                          checked={showCopyrightQr}
                          onCheckedChange={(checked) => {
                            setActiveSpreadId('copyright_toc');
                            patchMeta({ showCopyrightQr: checked }, true);
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* 封三 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('back_cover_inside')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    封三
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                        背景
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'default', label: '白色' },
                            { id: 'custom', label: '自定义' },
                          ] as const
                        ).map((opt) => {
                          const active =
                            (backCoverInsideBgCustom ? 'custom' : 'default') ===
                            opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('back_cover_inside');
                                patchPageBgMode('back_cover_inside', opt.id);
                              }}
                              className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                                active
                                  ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                  : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {backCoverInsideBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="back_cover_inside"
                        imageUrl={
                          effectiveMeta.customPageImages?.back_cover_inside
                        }
                        disabled={!canWrite}
                        onImageChange={(u) =>
                          patchPageBgImage('back_cover_inside', u)
                        }
                        onFocus={() => setActiveSpreadId('back_cover_inside')}
                      />
                    )}
                  </div>
                </div>

                {/* 封底 */}
                <div
                  className="space-y-1.5"
                  onPointerDown={() => setActiveSpreadId('back_cover')}
                >
                  <div className="px-1 text-[12px] font-medium text-muted-foreground">
                    封底
                  </div>
                  <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                        背景
                      </span>
                      <div className="flex items-center gap-1.5">
                        {(
                          [
                            { id: 'default', label: '同封一' },
                            { id: 'custom', label: '自定义' },
                          ] as const
                        ).map((opt) => {
                          const active =
                            (backCoverBgCustom ? 'custom' : 'default') === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              disabled={!canWrite}
                              onClick={() => {
                                setActiveSpreadId('back_cover');
                                patchPageBgMode('back_cover', opt.id);
                              }}
                              className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:opacity-60 ${
                                active
                                  ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                  : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                    {backCoverBgCustom && (
                      <CustomBgUploadRow
                        projectId={projectId}
                        pageKey="back_cover"
                        imageUrl={effectiveMeta.customPageImages?.back_cover}
                        disabled={!canWrite}
                        onImageChange={(u) => patchPageBgImage('back_cover', u)}
                        onFocus={() => setActiveSpreadId('back_cover')}
                      />
                    )}
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showBackCoverJunwang"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        郡望
                      </label>
                      <Switch
                        id="book-fm-showBackCoverJunwang"
                        disabled={!canWrite}
                        checked={showBackJunwang}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('back_cover');
                          patchMeta({ showBackCoverJunwang: checked }, true);
                        }}
                      />
                    </div>
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showBackCoverHallName"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        堂号
                      </label>
                      <Switch
                        id="book-fm-showBackCoverHallName"
                        disabled={!canWrite}
                        checked={showBackHallName}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('back_cover');
                          patchMeta({ showBackCoverHallName: checked }, true);
                        }}
                      />
                    </div>
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showBackCoverSeal"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        堂号印章
                      </label>
                      <Switch
                        id="book-fm-showBackCoverSeal"
                        disabled={!canWrite}
                        checked={showBackSeal}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('back_cover');
                          patchMeta({ showBackCoverSeal: checked }, true);
                        }}
                      />
                    </div>
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <label
                        htmlFor="book-fm-showBackCoverCustodyNote"
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        保管语
                      </label>
                      <Switch
                        id="book-fm-showBackCoverCustodyNote"
                        disabled={!canWrite}
                        checked={showBackCustody}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('back_cover');
                          patchMeta(
                            {
                              showBackCoverCustodyNote: checked,
                              ...(checked && !effectiveMeta.summary
                                ? { summary: FRONT_MATTER_CUSTODY_NOTE }
                                : {}),
                            },
                            true,
                          );
                        }}
                      />
                    </div>
                    {showBackCustody && (
                      <MiniInputRow
                        id="book-fm-summary"
                        label="保管语"
                        disabled={!canWrite}
                        maxLength={120}
                        value={
                          effectiveMeta.summary ?? FRONT_MATTER_CUSTODY_NOTE
                        }
                        onChange={(v) => patchMeta({ summary: v })}
                        onFocus={() => setActiveSpreadId('back_cover')}
                        onBlur={flushPendingSave}
                      />
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Tab 2: 体例设置 */}
            {activeTopTab === 'layout' && (
              <section
                role="tabpanel"
                aria-label="体例设置"
                data-testid="book-settings-section-layout"
                className="pb-6"
              >
                <BookLayoutSettingsPanel
                  embedded
                  book={previewBook}
                  onSelectPreset={handleSelectPreset}
                  volumeNo={localVolumeNo}
                  onVolumeNoChange={(nextVol) => {
                    setLocalVolumeNo(nextVol);
                    commitBookPatch(
                      { ...latestDraftRef.current, volumeNo: nextVol },
                      { immediate: true },
                    );
                  }}
                  onSectionInteract={handleLayoutSectionInteract}
                  onLayoutPatch={patchLayoutOverride}
                  onIndexInteract={() => setActiveSpreadId('copyright_toc')}
                  disabled={!canWrite}
                />
              </section>
            )}
                </div>
              )}
            </div>
          </div>

          {/* 中间可拖动分隔条 */}
          <div
            role="separator"
            aria-orientation="vertical"
            aria-label="拖动调整设置与范例宽度比例"
            aria-valuenow={Math.round(splitPercent)}
            aria-valuemin={MIN_SPLIT_PERCENT}
            aria-valuemax={MAX_SPLIT_PERCENT}
            tabIndex={0}
            title="拖动调整宽度，双击恢复五五开"
            onPointerDown={handleSplitterPointerDown}
            onPointerMove={handleSplitterPointerMove}
            onPointerUp={handleSplitterPointerEnd}
            onPointerCancel={handleSplitterPointerEnd}
            onDoubleClick={handleSplitterReset}
            onKeyDown={handleSplitterKeyDown}
            className="hidden lg:flex w-3 shrink-0 cursor-col-resize items-center justify-center group select-none touch-none focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className={`w-[3px] h-10 rounded-full transition-colors ${
                isDraggingSplit
                  ? 'bg-primary'
                  : 'bg-border/80 group-hover:bg-primary/60 group-focus-visible:bg-primary'
              }`}
            />
          </div>

          {/* 右栏 50%：实时双页预览（与家族设置完全同构） */}
          <main
            aria-label="实时范例预览"
            data-testid="book-settings-preview-stage"
            className="flex-1 min-w-0 min-h-[460px] lg:min-h-0 lg:ml-1 rounded-xl border border-border/70 bg-[var(--surface-canvas)] flex flex-col overflow-hidden"
          >
            <div
              ref={stageRef}
              className="relative flex-1 min-h-0 flex items-center justify-center overflow-hidden p-3"
            >
              <ScaledBookSpreadFrame
                canGoLeft={canGoLeft}
                canGoRight={canGoRight}
                onGoLeft={() => stepSpread(leftDelta)}
                onGoRight={() => stepSpread(rightDelta)}
                leftAriaLabel={leftDelta > 0 ? '翻到下一页' : '翻到上一页'}
                rightAriaLabel={rightDelta > 0 ? '翻到下一页' : '翻到上一页'}
                leftTitle={leftDelta > 0 ? '翻到下一页 (←)' : '翻到上一页 (←)'}
                rightTitle={rightDelta > 0 ? '翻到下一页 (→)' : '翻到上一页 (→)'}
                leftTestId="book-settings-preview-prev"
                rightTestId="book-settings-preview-next"
                arrowPlacement="stage"
                iconSize={18}
              >
                {singleCoverPage ? (
                  <div className="inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden shadow-[0_8px_28px_rgba(15,23,42,0.16)]">
                    <div
                      style={{
                        width: `${Math.round(BASE_PAGE_WIDTH * interiorFitScale)}px`,
                        height: `${Math.round(basePageH * interiorFitScale)}px`,
                      }}
                      className="relative shrink-0 overflow-hidden bg-white"
                    >
                      <div
                        style={{
                          width: `${BASE_PAGE_WIDTH}px`,
                          height: `${basePageH}px`,
                          transform: `scale(${interiorFitScale})`,
                          transformOrigin: 'top left',
                          fontFamily: fontFamilyCss,
                        }}
                        className="h-full min-h-0 flex flex-col overflow-hidden"
                      >
                        <CompiledPageRenderer
                          page={singleCoverPage}
                          book={previewBook}
                          layout={composedLayout}
                          resolvedHall={liveHallName}
                          highlightedField={null}
                          qrImageDataUrl={uploadedCopyrightQrUrl}
                        />
                      </div>
                    </div>
                  </div>
                ) : (
                  bookSpread && (
                    <div className="inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden shadow-[0_8px_28px_rgba(15,23,42,0.16)]">
                      <DualPageBookSpread
                        spread={bookSpread}
                        allPages={interiorBundle.allPages}
                        book={previewBook}
                        layout={composedLayout}
                        openDirection={resolvedLayout.openDirection}
                        showIndexTable={resolvedLayout.showIndexTable}
                        isTongziCenter={
                          resolvedLayout.headerStyle === 'tongzi_center'
                        }
                        scale={interiorFitScale}
                        baseWidth={BASE_PAGE_WIDTH}
                        baseHeight={basePageH}
                        resolvedHall={liveHallName}
                        qrImageDataUrl={uploadedCopyrightQrUrl}
                      />
                    </div>
                  )
                )}
              </ScaledBookSpreadFrame>
            </div>
          </main>
        </div>
      </div>

      {/* 轻量谱书基本信息编辑弹窗 */}
      {canWrite && (
        <BookBasicInfoModal
          open={editInfoOpen}
          mode="edit"
          book={book}
          familyName={project?.name ?? ''}
          familyHallName={project?.hallName ?? ''}
          familyJunwang={project?.junwang ?? ''}
          familyLayout={familyLayout}
          submitting={savingBasicInfo}
          error={basicInfoError}
          onClose={() => {
            if (!savingBasicInfo) setEditInfoOpen(false);
          }}
          onSubmit={handleBasicInfoSubmit}
        />
      )}
    </div>
  );
};

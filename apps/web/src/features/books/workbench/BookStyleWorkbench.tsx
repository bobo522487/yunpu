import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2, PanelRightOpen } from 'lucide-react';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  type BookPublishingMeta,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import {
  buildFrontMatterPages,
  FRONT_MATTER_CUSTODY_NOTE,
  TITLE_PAGE_VISIBILITY_OPTIONS,
} from '../domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../domain/bookLayoutPreviewData';
import type { BookStylePreset } from '../domain/bookLayoutPresets';
import {
  resolveTargetPreviewPageForSettingsFocus,
  type BookSettingsPreviewFocus,
} from '../domain/bookSettingsPreviewJump';
import { BookPreviewResizeHandle } from '../components/BookPreviewResizeHandle';
import { BookUnifiedReaderStage } from '../components/BookUnifiedReaderStage';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsTab,
} from '../components/BookLayoutSettingsPanel';
import { BookWorkspaceMobileBar } from '../components/BookWorkspaceTopBar';
import { useBookChecklistWidth } from '../hooks/useBookChecklistWidth';
import { useBookEditPaneWidth } from '../hooks/useBookEditPaneWidth';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../types';
import { useAutoSaveQueue } from '../../project/hooks/useAutoSaveQueue';
import {
  applyBookOverrideLayoutPatch,
  applyBookOverrideLineageStyle,
  applyBookOverridePageBgImage,
  applyBookOverridePageBgMode,
  applyBookStylePreset,
  applyFamilyLayoutPatch,
  applyFrontMatterDefaultsPatch,
  applyPageBgImage,
  applyPageBgMode,
  formatDefaultBookFormatLabel,
  PREVIEW_SPREAD_IDS,
  resolveBindingChangePatch,
  resolveBookFrontMatterFormValues,
  resolveContextSectionBreadcrumb,
  resolveFamilyFrontMatterFormValues,
  resolveLayoutSectionInteractSpread,
  resolvePreviewPageForContextSection,
  type BookContextualSettingsSection,
  type BookWorkbenchDraft,
  type UnifiedPreviewSpreadId,
} from './bookStyleWorkbenchModel';
import { FamilySettingsOutline } from './FamilySettingsOutline';
import type { GenerationSettingsFocus } from '../../project/familyManagementSection';
import {
  FrontMatterSettingsForm,
  type FrontMatterStylePatch,
  type FrontMatterTextFieldPatch,
} from './FrontMatterSettingsForm';
import { MiniInputRow, type WorkbenchAssetUploader } from './WorkbenchFormRows';

export type { BookContextualSettingsSection };

const TEXT_DEBOUNCE_MS = 600;
const DISCRETE_DEBOUNCE_MS = 220;

export interface WorkbenchSaveError {
  message: string;
  canRefresh?: boolean;
}

export interface FamilyWorkbenchSource {
  scope: 'family';
  entityKey: string;
  projectId: string;
  familyName: string;
  hallName: string;
  junwang: string;
  initialLayout: FamilyLayoutConfigInput;
  persist: (nextLayout: FamilyLayoutConfigInput) => Promise<boolean>;
}

export interface BookWorkbenchSource {
  scope: 'book';
  entityKey: string;
  projectId: string;
  bookId: string;
  familyName: string;
  hallName: string;
  familyLayout: FamilyLayoutConfigInput;
  initialDraft: BookWorkbenchDraft;
  headerName?: string;
  sections?: BookRecord['sections'];
  updatedAt?: string;
  qrImageDataUrl?: string;
  qrUrl?: string;
  persist: (
    nextDraft: BookWorkbenchDraft,
    options?: { replacePublishingMeta?: boolean },
  ) => Promise<boolean>;
  onResetComplete?: () => void;
}

export type BookStyleWorkbenchSource =
  | FamilyWorkbenchSource
  | BookWorkbenchSource;

export interface BookStyleWorkbenchProps {
  source: BookStyleWorkbenchSource;
  canEdit: boolean;
  readonlyReason?: string | null;
  saveError?: WorkbenchSaveError | null;
  externalSaveStatus?: 'idle' | 'saving' | 'saved' | 'error';
  onRefreshLatest?: () => void;
  uploadAsset: WorkbenchAssetUploader;
  /** 嵌入谱书上下文编辑区时由外部指定切片模块（ADR-0188）；省略则以三栏上下文工作台渲染（ADR-0191） */
  contextSection?: BookContextualSettingsSection;
  /** 独立三栏工作台模式下的初始选中切片，默认封一（'cover'） */
  initialSection?: BookContextualSettingsSection;
  /** 家族「生成设置」受控二级导航模式（隐藏内部 FamilySettingsOutline，仅展示共性设置，ADR-0194） */
  controlledFamilyFocus?: GenerationSettingsFocus;
  initialLayoutDialog?: { kind: 'tocStyle' | 'indexTableStyle'; seq: number } | null;
  onLayoutDialogConsumed?: () => void;
  onPreviewFocus?: (focus: BookSettingsPreviewFocus) => void;
  headerBadge?: string;
  containerTestId?: string;
}

/**
 * 谱书版式工作台（BookStyleWorkbench）——统一家族默认版式母版（三栏上下文工作台，ADR-0191）
 * 与单册谱书覆写（单切片表单，ADR-0188）的单一 deep module。
 */
export const BookStyleWorkbench: React.FC<BookStyleWorkbenchProps> = ({
  source,
  canEdit,
  readonlyReason,
  saveError,
  externalSaveStatus,
  onRefreshLatest,
  uploadAsset,
  contextSection,
  initialSection = 'cover',
  controlledFamilyFocus,
  initialLayoutDialog,
  onLayoutDialogConsumed,
  onPreviewFocus,
  headerBadge,
  containerTestId,
}) => {
  const isFamily = source.scope === 'family';
  const isEmbedded = contextSection !== undefined;
  const isControlledFamily = isFamily && controlledFamilyFocus !== undefined;

  const [familyDraftState, setFamilyDraftState] = useState<{
    entityKey: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);
  const [bookDraftState, setBookDraftState] = useState<{
    entityKey: string;
    draft: BookWorkbenchDraft;
  } | null>(null);

  const currentFamilyLayout: FamilyLayoutConfigInput =
    source.scope === 'family'
      ? familyDraftState && familyDraftState.entityKey === source.entityKey
        ? familyDraftState.layout
        : source.initialLayout
      : source.familyLayout;

  const currentBookDraft: BookWorkbenchDraft | null =
    source.scope === 'book'
      ? bookDraftState && bookDraftState.entityKey === source.entityKey
        ? bookDraftState.draft
        : source.initialDraft
      : null;

  const familyLayoutRef = useRef(currentFamilyLayout);
  familyLayoutRef.current = currentFamilyLayout;
  const bookDraftRef = useRef(currentBookDraft);
  bookDraftRef.current = currentBookDraft;

  const persistFamily = useCallback(
    async (next: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || source.scope !== 'family') return true;
      return source.persist(next);
    },
    [canEdit, source],
  );

  const persistBook = useCallback(
    async (payload: {
      draft: BookWorkbenchDraft;
      replacePublishingMeta?: boolean;
    }): Promise<boolean> => {
      if (!canEdit || source.scope !== 'book') return true;
      return source.persist(payload.draft, {
        replacePublishingMeta: payload.replacePublishingMeta,
      });
    },
    [canEdit, source],
  );

  const familyAutoSave = useAutoSaveQueue(persistFamily);
  const bookAutoSave = useAutoSaveQueue(persistBook);

  const prevEntityKeyRef = useRef(source.entityKey);
  useEffect(() => {
    if (prevEntityKeyRef.current !== source.entityKey) {
      prevEntityKeyRef.current = source.entityKey;
      familyAutoSave.cancel();
      bookAutoSave.cancel();
      setFamilyDraftState(null);
      setBookDraftState(null);
    }
  }, [source.entityKey, familyAutoSave, bookAutoSave]);

  const [activeSection, setActiveSection] =
    useState<BookContextualSettingsSection>(initialSection);
  const effectiveSection: BookContextualSettingsSection =
    contextSection ?? activeSection;

  const [mobilePane, setMobilePane] = useState<'outline' | 'edit' | 'preview'>(
    'edit',
  );
  const [outlineCollapsed, setOutlineCollapsed] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(true);
  const [activeSpreadId, setActiveSpreadIdState] =
    useState<UnifiedPreviewSpreadId>(
      initialSection === 'global' ? 'cover' : 'cover',
    );
  const [previewTargetPage, setPreviewTargetPage] = useState<number | null>(
    null,
  );
  const [previewTargetSeq, setPreviewTargetSeq] = useState(0);
  const [startPageDraft, setStartPageDraft] = useState<string>(() =>
    String(source.scope === 'book' ? (source.initialDraft.startPageNo ?? 1) : 1),
  );
  useEffect(() => {
    if (source.scope === 'book') {
      setStartPageDraft(String(currentBookDraft?.startPageNo ?? 1));
    }
  }, [source.scope, source.entityKey, currentBookDraft?.startPageNo]);

  const currentYear = useMemo(() => new Date().getFullYear(), []);
  const liveHallName = source.hallName.trim();

  const composedLayout = useMemo<BookLayoutConfig>(() => {
    if (source.scope === 'family') {
      const defaults = currentFamilyLayout.frontMatterDefaults ?? {};
      const isModernPreset =
        currentFamilyLayout.lineageStyle === 'modern_double';
      const uploadedQr =
        (defaults.copyrightQrImageUrl ?? '').trim() || undefined;
      return composeBookLayoutConfig(
        currentFamilyLayout,
        {
          junwang: source.junwang.trim() || undefined,
          showBackCoverJunwang:
            currentFamilyLayout.showBackCoverJunwang ?? isModernPreset,
          showBackCoverHallName:
            currentFamilyLayout.showBackCoverHallName ?? isModernPreset,
          showBackCoverCustodyNote:
            currentFamilyLayout.showBackCoverCustodyNote ?? isModernPreset,
          showCopyrightQr: Boolean(uploadedQr),
          copyrightQrImageUrl: uploadedQr,
          ...(defaults.volumeTitle === undefined ? { volumeTitle: '总谱' } : {}),
          ...(defaults.editionRound === undefined
            ? { editionRound: '初修' }
            : {}),
          ...(defaults.issueDate === undefined
            ? { issueDate: `${currentYear}年` }
            : {}),
          ...(defaults.bookFormat === undefined
            ? {
                bookFormat: formatDefaultBookFormatLabel(
                  currentFamilyLayout.paperSize,
                ),
              }
            : {}),
          ...(defaults.printSheets === undefined
            ? { printSheets: '162页' }
            : {}),
          ...(defaults.printRun === undefined ? { printRun: '100本' } : {}),
        },
        currentFamilyLayout.defaultStartPageNo ?? 1,
      );
    }
    const draft = currentBookDraft!;
    return composeBookLayoutConfig(
      source.familyLayout,
      draft.publishingMeta,
      draft.startPageNo,
    );
  }, [source, currentFamilyLayout, currentBookDraft, currentYear]);

  const frontMatterValues = useMemo(() => {
    if (source.scope === 'family') {
      return resolveFamilyFrontMatterFormValues(
        currentFamilyLayout,
        source.familyName,
        currentYear,
      );
    }
    return resolveBookFrontMatterFormValues(
      currentBookDraft!,
      composedLayout,
      source.familyLayout,
      currentYear,
    );
  }, [
    source,
    currentFamilyLayout,
    currentBookDraft,
    composedLayout,
    currentYear,
  ]);

  const effectiveVolumeNo =
    source.scope === 'family'
      ? (currentFamilyLayout.defaultVolumeNo ?? '卷一')
      : currentBookDraft!.volumeNo;

  const previewBook = useMemo<BookRecord>(() => {
    if (source.scope === 'family') {
      const familyLabel = source.familyName.trim() || '家族';
      const defaults = currentFamilyLayout.frontMatterDefaults ?? {};
      const title =
        defaults.bookName !== undefined
          ? defaults.bookName
          : `${familyLabel}家谱`;
      const editor =
        defaults.editor !== undefined
          ? defaults.editor
          : `${familyLabel}编纂委员会`;
      return {
        id: `family-unified-preview-${source.projectId}`,
        projectId: source.projectId,
        folderId: null,
        bookName: title,
        headerName: title,
        hallName: liveHallName,
        volumeNo: effectiveVolumeNo,
        editor,
        compilationDate: defaults.compilationDate ?? '',
        sections: createEmptyBookSections(),
        publishingMeta: composedLayout.publishingMeta,
        startPageNo: currentFamilyLayout.defaultStartPageNo ?? 1,
        layoutConfig: composedLayout,
        seq: 0,
        version: 1,
        createdAt: '',
        updatedAt: '',
      };
    }
    const draft = currentBookDraft!;
    const fallbackName = source.familyName
      ? `${source.familyName}家谱`
      : '家族谱书';
    return {
      id: source.bookId,
      bookName: draft.bookName.trim() || fallbackName,
      headerName:
        source.headerName?.trim() || draft.bookName.trim() || fallbackName,
      hallName: liveHallName,
      volumeNo: draft.volumeNo.trim() || '卷一',
      editor: draft.editor.trim(),
      compilationDate: draft.compilationDate.trim(),
      sections: source.sections ?? createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: draft.startPageNo,
      layoutConfig: composedLayout,
      updatedAt: source.updatedAt ?? '',
    };
  }, [
    source,
    currentFamilyLayout,
    currentBookDraft,
    composedLayout,
    effectiveVolumeNo,
    liveHallName,
  ]);

  const frontMatterPages = useMemo(() => {
    if (isEmbedded) return null;
    const qrDataUrl =
      source.scope === 'family'
        ? frontMatterValues.copyrightQrImageUrl
        : composedLayout.publishingMeta?.copyrightQrImageUrl ||
          source.qrImageDataUrl;
    return buildFrontMatterPages(previewBook, {
      resolvedHall: liveHallName,
      qrImageDataUrl: qrDataUrl,
      qrUrl: source.scope === 'book' ? source.qrUrl : undefined,
    });
  }, [
    isEmbedded,
    source,
    previewBook,
    liveHallName,
    frontMatterValues.copyrightQrImageUrl,
    composedLayout.publishingMeta?.copyrightQrImageUrl,
  ]);

  const interiorBundle = useMemo(
    () =>
      isEmbedded
        ? null
        : buildLiveLayoutPreviewPages(previewBook, composedLayout),
    [isEmbedded, previewBook, composedLayout],
  );

  const previewStagePages = useMemo<CompiledPage[]>(() => {
    if (!frontMatterPages || !interiorBundle) return [];
    const ordered: CompiledPage[] = [
      frontMatterPages.coverSpread[0],
      frontMatterPages.insideSpread[0],
      frontMatterPages.titleSpread[0],
      frontMatterPages.titleSpread[1],
      ...interiorBundle.allPages,
      frontMatterPages.insideSpread[1],
      frontMatterPages.coverSpread[1],
    ];
    return ordered.map((page, index) => ({
      ...page,
      pageNo: index + 1,
    }));
  }, [frontMatterPages, interiorBundle]);

  const previewStagePagesRef = useRef(previewStagePages);
  previewStagePagesRef.current = previewStagePages;

  const jumpPreviewToPage = useCallback((target: number | null) => {
    if (target != null) {
      setPreviewTargetPage(target);
      setPreviewTargetSeq((seq) => seq + 1);
    }
  }, []);

  const focusSpread = useCallback(
    (focus: BookSettingsPreviewFocus) => {
      if (PREVIEW_SPREAD_IDS.includes(focus as UnifiedPreviewSpreadId)) {
        setActiveSpreadIdState(focus as UnifiedPreviewSpreadId);
      }
      onPreviewFocus?.(focus);
      if (!isEmbedded) {
        const target = resolveTargetPreviewPageForSettingsFocus(
          previewStagePagesRef.current,
          focus,
        );
        jumpPreviewToPage(target);
      }
    },
    [isEmbedded, onPreviewFocus, jumpPreviewToPage],
  );

  const handleSelectSection = useCallback(
    (nextSection: BookContextualSettingsSection) => {
      setActiveSection(nextSection);
      setMobilePane('edit');
      const target = resolvePreviewPageForContextSection(
        previewStagePagesRef.current,
        nextSection,
      );
      jumpPreviewToPage(target);
    },
    [jumpPreviewToPage],
  );

  useEffect(() => {
    if (isEmbedded) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      const idx = PREVIEW_SPREAD_IDS.indexOf(activeSpreadId);
      const delta = e.key === 'ArrowRight' ? 1 : -1;
      const next = PREVIEW_SPREAD_IDS[idx + delta];
      if (next) {
        e.preventDefault();
        focusSpread(next);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isEmbedded, activeSpreadId, focusSpread]);

  const commitFamily = useCallback(
    (nextLayout: FamilyLayoutConfigInput, delayMs: number) => {
      if (!canEdit || source.scope !== 'family') return;
      familyLayoutRef.current = nextLayout;
      setFamilyDraftState({ entityKey: source.entityKey, layout: nextLayout });
      familyAutoSave.schedule(nextLayout, delayMs);
    },
    [canEdit, source, familyAutoSave],
  );

  const commitBook = useCallback(
    (
      nextDraft: BookWorkbenchDraft,
      delayMs: number,
      replacePublishingMeta?: boolean,
    ) => {
      if (!canEdit || source.scope !== 'book') return;
      bookDraftRef.current = nextDraft;
      setBookDraftState({ entityKey: source.entityKey, draft: nextDraft });
      bookAutoSave.schedule(
        { draft: nextDraft, replacePublishingMeta },
        delayMs,
      );
    },
    [canEdit, source, bookAutoSave],
  );

  const flushNow = useCallback(() => {
    if (source.scope === 'family') {
      familyAutoSave.flushNow();
    } else {
      bookAutoSave.flushNow();
    }
  }, [source.scope, familyAutoSave, bookAutoSave]);

  const handleSelectPreset = useCallback(
    (preset: BookStylePreset) => {
      if (source.scope === 'family') {
        commitFamily(
          applyBookStylePreset(
            familyLayoutRef.current,
            preset,
            FRONT_MATTER_CUSTODY_NOTE,
          ),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLineageStyle(
            bookDraftRef.current!,
            source.familyLayout,
            preset,
            FRONT_MATTER_CUSTODY_NOTE,
          ),
          0,
        );
      }
      focusSpread('lineage_tree');
    },
    [source, commitFamily, commitBook, focusSpread],
  );

  const handleLayoutPanelPatch = useCallback(
    (patch: Partial<BookLayoutConfig>) => {
      const normalizedPatch: Partial<BookLayoutConfig> = patch.bindingStyle
        ? {
            ...patch,
            ...resolveBindingChangePatch(
              patch.bindingStyle,
              patch.paperSize ??
                (source.scope === 'family'
                  ? familyLayoutRef.current.paperSize
                  : composedLayout.paperSize),
            ),
          }
        : patch;

      if (source.scope === 'family') {
        const { startPageNo, ...rest } = normalizedPatch;
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, {
            ...rest,
            ...(startPageNo !== undefined
              ? { defaultStartPageNo: startPageNo }
              : {}),
          }),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook(
          applyBookOverrideLayoutPatch(bookDraftRef.current!, normalizedPatch),
          0,
        );
      }
    },
    [source.scope, composedLayout.paperSize, commitFamily, commitBook],
  );

  const handleVolumeNoChange = useCallback(
    (nextVol: string) => {
      if (source.scope === 'family') {
        commitFamily(
          applyFamilyLayoutPatch(familyLayoutRef.current, {
            defaultVolumeNo: nextVol,
          }),
          DISCRETE_DEBOUNCE_MS,
        );
      } else {
        commitBook({ ...bookDraftRef.current!, volumeNo: nextVol }, 0);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleFrontMatterTextChange = useCallback(
    (patch: FrontMatterTextFieldPatch) => {
      if (source.scope === 'family') {
        const { volumeNo, ...defaultPatch } = patch;
        let next = familyLayoutRef.current;
        if (volumeNo !== undefined) {
          next = applyFamilyLayoutPatch(next, { defaultVolumeNo: volumeNo });
        }
        if (Object.keys(defaultPatch).length > 0) {
          next = applyFrontMatterDefaultsPatch(
            next,
            defaultPatch as Partial<FamilyFrontMatterDefaults>,
          );
        }
        commitFamily(next, TEXT_DEBOUNCE_MS);
      } else {
        const {
          bookName,
          volumeNo,
          editor,
          compilationDate,
          ...metaPatch
        } = patch;
        const prev = bookDraftRef.current!;
        const next: BookWorkbenchDraft = {
          ...prev,
          ...(bookName !== undefined ? { bookName } : {}),
          ...(volumeNo !== undefined ? { volumeNo } : {}),
          ...(editor !== undefined ? { editor } : {}),
          ...(compilationDate !== undefined ? { compilationDate } : {}),
          ...(Object.keys(metaPatch).length > 0
            ? {
                publishingMeta: {
                  ...prev.publishingMeta,
                  ...(metaPatch as Partial<BookPublishingMeta>),
                },
              }
            : {}),
        };
        commitBook(next, TEXT_DEBOUNCE_MS);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleFrontMatterStyleChange = useCallback(
    (patch: FrontMatterStylePatch, immediate = false) => {
      const delayMs = immediate ? 0 : DISCRETE_DEBOUNCE_MS;
      if (source.scope === 'family') {
        const cur = familyLayoutRef.current;
        const curDefaults = cur.frontMatterDefaults ?? {};
        const nextLayoutPatch: Partial<FamilyLayoutConfigInput> = {};
        const nextDefaultsPatch: Partial<FamilyFrontMatterDefaults> = {};

        if (patch.coverStyle !== undefined || patch.titleStyle !== undefined) {
          nextLayoutPatch.pageTemplates = {
            ...(cur.pageTemplates ?? {}),
            ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
            ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          };
        }
        if (patch.coverPattern !== undefined) {
          nextLayoutPatch.coverPattern = patch.coverPattern;
        }
        if (patch.coverTitleSlipStyle !== undefined) {
          nextLayoutPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
        }
        if (patch.showCoverJunwang !== undefined) {
          nextLayoutPatch.showCoverJunwang = patch.showCoverJunwang;
        }
        if (patch.showCoverHallName !== undefined) {
          nextLayoutPatch.showCoverHallName = patch.showCoverHallName;
        }
        for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
          if (patch[item.key] !== undefined) {
            nextLayoutPatch[item.key] = patch[item.key];
          }
        }
        if (patch.showBackCoverJunwang !== undefined) {
          nextLayoutPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
        }
        if (patch.showBackCoverHallName !== undefined) {
          nextLayoutPatch.showBackCoverHallName = patch.showBackCoverHallName;
        }
        if (patch.showBackCoverSeal !== undefined) {
          nextLayoutPatch.showBackCoverSeal = patch.showBackCoverSeal;
        }
        if (patch.showBackCoverCustodyNote !== undefined) {
          nextLayoutPatch.showBackCoverCustodyNote =
            patch.showBackCoverCustodyNote;
          if (patch.showBackCoverCustodyNote) {
            nextDefaultsPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
          }
        }
        if (patch.showCopyrightQr !== undefined) {
          nextDefaultsPatch.showCopyrightQr = patch.showCopyrightQr;
        }
        if ('copyrightQrImageUrl' in patch) {
          nextDefaultsPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
        }
        if (patch.resetBgModeToDefault) {
          nextDefaultsPatch.customPageBgModes = {
            ...(curDefaults.customPageBgModes ?? {}),
            [patch.resetBgModeToDefault]: 'default',
          };
        }

        let next = cur;
        if (Object.keys(nextLayoutPatch).length > 0) {
          next = applyFamilyLayoutPatch(next, nextLayoutPatch);
        }
        if (Object.keys(nextDefaultsPatch).length > 0) {
          next = applyFrontMatterDefaultsPatch(next, nextDefaultsPatch);
        }
        commitFamily(next, delayMs);
      } else {
        const prev = bookDraftRef.current!;
        let next = prev;
        const metaPatch: Partial<BookPublishingMeta> = {};

        if (patch.coverStyle !== undefined || patch.titleStyle !== undefined) {
          metaPatch.pageTemplates = {
            ...(prev.publishingMeta.pageTemplates ?? {}),
            ...(patch.coverStyle !== undefined ? { cover: patch.coverStyle } : {}),
            ...(patch.titleStyle !== undefined ? { title: patch.titleStyle } : {}),
          };
        }
        // ADR-0194：封一 4 项视觉/显隐直接落入单册 publishingMeta，禁止写入已废止的 layoutOverride
        if (patch.coverPattern !== undefined) {
          metaPatch.coverPattern = patch.coverPattern;
        }
        if (patch.coverTitleSlipStyle !== undefined) {
          metaPatch.coverTitleSlipStyle = patch.coverTitleSlipStyle;
        }
        if (patch.showCoverJunwang !== undefined) {
          metaPatch.showCoverJunwang = patch.showCoverJunwang;
        }
        if (patch.showCoverHallName !== undefined) {
          metaPatch.showCoverHallName = patch.showCoverHallName;
        }
        for (const item of TITLE_PAGE_VISIBILITY_OPTIONS) {
          if (patch[item.key] !== undefined) {
            metaPatch[item.key] = patch[item.key];
          }
        }
        if (patch.showBackCoverJunwang !== undefined) {
          metaPatch.showBackCoverJunwang = patch.showBackCoverJunwang;
        }
        if (patch.showBackCoverHallName !== undefined) {
          metaPatch.showBackCoverHallName = patch.showBackCoverHallName;
        }
        if (patch.showBackCoverSeal !== undefined) {
          metaPatch.showBackCoverSeal = patch.showBackCoverSeal;
        }
        if (patch.showBackCoverCustodyNote !== undefined) {
          metaPatch.showBackCoverCustodyNote = patch.showBackCoverCustodyNote;
          if (
            patch.showBackCoverCustodyNote &&
            prev.publishingMeta.summary === undefined
          ) {
            metaPatch.summary = FRONT_MATTER_CUSTODY_NOTE;
          }
        }
        if (patch.showCopyrightQr !== undefined) {
          metaPatch.showCopyrightQr = patch.showCopyrightQr;
        }
        if ('copyrightQrImageUrl' in patch) {
          metaPatch.copyrightQrImageUrl = patch.copyrightQrImageUrl;
        }
        if (patch.resetBgModeToDefault) {
          metaPatch.customPageBgModes = {
            ...(prev.publishingMeta.customPageBgModes ?? {}),
            [patch.resetBgModeToDefault]: 'default',
          };
        }

        if (Object.keys(metaPatch).length > 0) {
          next = {
            ...next,
            publishingMeta: {
              ...next.publishingMeta,
              ...metaPatch,
            },
          };
        }
        commitBook(next, 0);
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleBgModeChange = useCallback(
    (pageKey: FrontMatterBgPageKey, mode: 'default' | 'custom') => {
      if (source.scope === 'family') {
        commitFamily(applyPageBgMode(familyLayoutRef.current, pageKey, mode), 0);
      } else {
        commitBook(
          applyBookOverridePageBgMode(bookDraftRef.current!, pageKey, mode),
          0,
        );
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleBgImageChange = useCallback(
    (pageKey: FrontMatterBgPageKey, url: string | undefined) => {
      if (source.scope === 'family') {
        commitFamily(
          applyPageBgImage(familyLayoutRef.current, pageKey, url),
          0,
        );
      } else {
        commitBook(
          applyBookOverridePageBgImage(bookDraftRef.current!, pageKey, url),
          0,
        );
      }
    },
    [source.scope, commitFamily, commitBook],
  );

  const handleLayoutSectionInteract = (section: LayoutSettingsTab) => {
    focusSpread(resolveLayoutSectionInteractSpread(section, activeSpreadId));
  };

  const {
    splitContainerRef,
    width: outlineWidth,
    minWidth: outlineMinWidth,
    maxWidth: outlineMaxWidth,
    isResizing: isResizingOutline,
    startResizing: startResizingOutline,
    resetWidth: resetOutlineWidth,
  } = useBookChecklistWidth();

  const {
    editPaneContainerRef,
    width: editPaneWidth,
    minWidth: editPaneMinWidth,
    maxWidth: editPaneMaxWidth,
    isResizing: isResizingEditPane,
    startResizing: startResizingEditPane,
    resetWidth: resetEditPaneWidth,
  } = useBookEditPaneWidth(false);

  const effectiveSaveStatus =
    externalSaveStatus ??
    (source.scope === 'family' ? familyAutoSave.status : bookAutoSave.status);

  const renderAutoSaveStatus = () => {
    if (!canEdit) return <span>只读预览</span>;
    if (effectiveSaveStatus === 'saving') {
      return (
        <>
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
          <span>保存中…</span>
        </>
      );
    }
    if (effectiveSaveStatus === 'saved' && !saveError) {
      return (
        <>
          <Check className="h-3.5 w-3.5 text-emerald-600" />
          <span>已保存</span>
        </>
      );
    }
    return null;
  };

  const handleRefresh = () => {
    familyAutoSave.cancel();
    bookAutoSave.cancel();
    setFamilyDraftState(null);
    setBookDraftState(null);
    onRefreshLatest?.();
  };

  const controlledFamilyFocusLabels: Readonly<Record<GenerationSettingsFocus, string>> = {
    general: '样式',
    style: '字体',
    index: '检索表',
    lineage_tree: '世系图',
    lineage_table: '世系表',
  };

  useEffect(() => {
    if (!isControlledFamily || !controlledFamilyFocus) return;
    const focusMap: Record<GenerationSettingsFocus, BookContextualSettingsSection> = {
      general: 'lineage_tree',
      style: 'lineage_table',
      index: 'index',
      lineage_tree: 'lineage_tree',
      lineage_table: 'lineage_table',
    };
    const target = resolvePreviewPageForContextSection(
      previewStagePagesRef.current,
      focusMap[controlledFamilyFocus],
    );
    jumpPreviewToPage(target);
  }, [isControlledFamily, controlledFamilyFocus, jumpPreviewToPage]);

  const scopePrefix = isFamily ? 'family' : 'book';
  const breadcrumb = isControlledFamily && controlledFamilyFocus
    ? { section: '生成设置', title: controlledFamilyFocusLabels[controlledFamilyFocus] }
    : resolveContextSectionBreadcrumb(effectiveSection, source.scope);

  const settingsContent = (
    <>
      {!canEdit && readonlyReason && (
        <p
          role="status"
          data-testid="unified-settings-readonly-banner"
          className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-[12px] text-muted-foreground"
        >
          {readonlyReason}
        </p>
      )}

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
        >
          <span>{saveError.message}</span>
          {saveError.canRefresh && onRefreshLatest && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleRefresh}
              className="h-7 px-2 text-[12px]"
            >
              刷新最新数据
            </Button>
          )}
        </div>
      )}

      {isControlledFamily && controlledFamilyFocus && (
        <section
          data-testid={`family-generation-section-${controlledFamilyFocus}`}
          className="pb-6"
        >
          <BookLayoutSettingsPanel
            embedded
            sharedOnly
            visibleSections={[controlledFamilyFocus]}
            book={previewBook}
            onLayoutPatch={handleLayoutPanelPatch}
            onSectionInteract={handleLayoutSectionInteract}
            onIndexInteract={() => focusSpread('lineage_index')}
            disabled={!canEdit}
          />
        </section>
      )}

      {!isControlledFamily && effectiveSection === 'global' && (
        <div
          data-testid={`${scopePrefix}-settings-section-global`}
          className="space-y-5 pb-8"
        >
          <div className="space-y-1.5">
            <div className="px-1 text-[12px] font-medium text-muted-foreground">
              {isFamily ? '默认谱书信息' : '基本信息'}
            </div>
            <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
              <MiniInputRow
                id={`${scopePrefix}-global-book-name`}
                label={isFamily ? '默认谱名' : '谱名'}
                disabled={!canEdit}
                maxLength={200}
                value={frontMatterValues.bookName}
                onChange={(v) => handleFrontMatterTextChange({ bookName: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-volume-no`}
                label={isFamily ? '默认卷号' : '卷号'}
                disabled={!canEdit}
                maxLength={40}
                value={frontMatterValues.volumeNo}
                onChange={(v) => handleFrontMatterTextChange({ volumeNo: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-volume-title`}
                label={isFamily ? '默认卷名' : '卷名'}
                disabled={!canEdit}
                maxLength={80}
                value={frontMatterValues.volumeTitle}
                onChange={(v) => handleFrontMatterTextChange({ volumeTitle: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-cover-year`}
                label={isFamily ? '默认年份' : '年份'}
                disabled={!canEdit}
                maxLength={40}
                value={frontMatterValues.coverYear}
                onChange={(v) => handleFrontMatterTextChange({ coverYear: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-edition-round`}
                label={isFamily ? '默认修次' : '修次'}
                disabled={!canEdit}
                maxLength={60}
                value={frontMatterValues.editionRound}
                onChange={(v) => handleFrontMatterTextChange({ editionRound: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-editor`}
                label={isFamily ? '默认编者' : '编者'}
                disabled={!canEdit}
                maxLength={120}
                value={frontMatterValues.editor}
                onChange={(v) => handleFrontMatterTextChange({ editor: v })}
                onBlur={flushNow}
              />
              <MiniInputRow
                id={`${scopePrefix}-global-compilation-date`}
                label={isFamily ? '默认编纂日期' : '编纂日期'}
                disabled={!canEdit}
                maxLength={60}
                value={frontMatterValues.compilationDate}
                onChange={(v) =>
                  handleFrontMatterTextChange({ compilationDate: v })
                }
                onBlur={flushNow}
              />
              {!isFamily && (
                <>
                  <MiniInputRow
                    id="book-global-archive-code"
                    label="存档号"
                    disabled={!canEdit}
                    maxLength={120}
                    value={currentBookDraft?.publishingMeta?.archiveCode ?? ''}
                    onChange={(v) =>
                      handleFrontMatterTextChange({ archiveCode: v })
                    }
                    onBlur={flushNow}
                  />
                  <MiniInputRow
                    id="book-global-start-page-no"
                    label="起始页码"
                    disabled={!canEdit}
                    maxLength={5}
                    value={startPageDraft}
                    onChange={(v) => {
                      const digits = v.replace(/[^\d]/g, '');
                      setStartPageDraft(digits);
                      const parsed = Number.parseInt(digits, 10);
                      if (Number.isFinite(parsed) && parsed >= 1) {
                        handleLayoutPanelPatch({
                          startPageNo: Math.min(99999, parsed),
                        });
                      }
                    }}
                    onBlur={() => {
                      const parsed = Number.parseInt(startPageDraft, 10);
                      const normalized =
                        Number.isFinite(parsed) && parsed >= 1
                          ? Math.min(99999, parsed)
                          : 1;
                      setStartPageDraft(String(normalized));
                      if (normalized !== (currentBookDraft?.startPageNo ?? 1)) {
                        handleLayoutPanelPatch({ startPageNo: normalized });
                      }
                      flushNow();
                    }}
                  />
                </>
              )}
            </div>
          </div>

          {isFamily && (
            <BookLayoutSettingsPanel
              embedded
              visibleSections={['preset', 'general', 'style']}
              book={previewBook}
              onSelectPreset={handleSelectPreset}
              volumeNo={effectiveVolumeNo}
              onVolumeNoChange={handleVolumeNoChange}
              onSectionInteract={handleLayoutSectionInteract}
              onLayoutPatch={handleLayoutPanelPatch}
              disabled={!canEdit}
            />
          )}
        </div>
      )}

      {!isControlledFamily &&
        (effectiveSection === 'cover' ||
          effectiveSection === 'cover_inside' ||
          effectiveSection === 'title_page' ||
          effectiveSection === 'copyright' ||
          effectiveSection === 'back_cover_inside' ||
          effectiveSection === 'back_cover') && (
        <FrontMatterSettingsForm
          idPrefix={scopePrefix}
          sectionTestId={`${scopePrefix}-settings-section-${effectiveSection}`}
          disabled={!canEdit}
          values={frontMatterValues}
          visiblePage={effectiveSection}
          contentOnly={false}
          showCopyrightQrToggle={!isFamily}
          showCopyrightBookNameInput={isFamily}
          onChangeText={handleFrontMatterTextChange}
          onFlushText={flushNow}
          onChangeStyle={handleFrontMatterStyleChange}
          onChangeBgMode={handleBgModeChange}
          onChangeBgImage={handleBgImageChange}
          onUploadFile={uploadAsset}
          onFocusSpread={focusSpread}
        />
      )}

      {!isControlledFamily &&
        isFamily &&
        (effectiveSection === 'toc' ||
          effectiveSection === 'index' ||
          effectiveSection === 'lineage_tree' ||
          effectiveSection === 'lineage_table') && (
        <section
          data-testid={`${scopePrefix}-settings-section-${effectiveSection}`}
          className="pb-6"
        >
          <BookLayoutSettingsPanel
            embedded
            visibleSections={[effectiveSection]}
            hideLineageOutputToggles={!isFamily}
            book={previewBook}
            onLayoutPatch={handleLayoutPanelPatch}
            onSectionInteract={handleLayoutSectionInteract}
            onIndexInteract={() => focusSpread('lineage_index')}
            initialDialog={initialLayoutDialog}
            onInitialDialogConsumed={onLayoutDialogConsumed}
            disabled={!canEdit}
          />
        </section>
      )}
    </>
  );

  if (isEmbedded) {
    return (
      <div className="flex-1 h-full overflow-y-auto bg-background">
        <div className="relative w-full max-w-2xl mx-auto px-5 sm:px-7 py-5">
          <div
            data-testid={containerTestId ?? 'book-settings-page'}
            className="flex flex-col min-h-0"
          >
            <div className="w-full space-y-4 min-h-0">
              {settingsContent}
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid={
        containerTestId ??
        (isFamily ? 'project-unified-settings-section' : 'book-settings-page')
      }
      className="flex-1 h-full flex flex-col min-w-0 bg-background overflow-hidden"
    >
      <BookWorkspaceMobileBar
        mobilePane={mobilePane}
        totalPages={previewStagePages.length}
        onSelectPane={setMobilePane}
      />

      {/* 三栏上下文工作台：左结构大纲 + 中切片设置 + 右默认单页预览（ADR-0191） */}
      <div
        ref={splitContainerRef}
        className="flex-1 min-h-0 flex overflow-hidden"
      >
        {!isControlledFamily && (
          <>
            <div
              data-testid="family-settings-left-pane-outline"
              style={
                {
                  '--book-checklist-width': outlineCollapsed
                    ? '40px'
                    : `${outlineWidth}px`,
                } as React.CSSProperties
              }
              className={`${
                mobilePane === 'outline' ? 'flex w-full' : 'hidden'
              } lg:flex lg:flex-none lg:shrink-0 lg:w-[var(--book-checklist-width)] min-w-0 h-full min-h-0 flex-col`}
            >
              <FamilySettingsOutline
                activeSection={effectiveSection}
                onSelectSection={handleSelectSection}
                collapsed={outlineCollapsed}
                onToggleCollapse={() => setOutlineCollapsed((v) => !v)}
                title={isFamily ? '家族设置' : '谱书设置'}
                badge={headerBadge}
              />
            </div>

            {!outlineCollapsed && (
              <BookPreviewResizeHandle
                width={outlineWidth}
                minWidth={outlineMinWidth}
                maxWidth={outlineMaxWidth}
                isResizing={isResizingOutline}
                onMouseDown={startResizingOutline}
                onDoubleClick={resetOutlineWidth}
                testId="family-outline-resize-handle"
                ariaLabel="拖动调整目录大纲宽度，双击恢复默认宽度"
                title="拖动调整目录大纲宽度，双击恢复默认宽度"
              />
            )}
          </>
        )}

        <div
          ref={editPaneContainerRef}
          data-testid="family-settings-contextual-edit-pane"
          style={
            {
              '--book-edit-width': `${editPaneWidth}px`,
            } as React.CSSProperties
          }
          className={`${
            mobilePane === 'edit' ? 'flex w-full flex-1' : 'hidden'
          } lg:flex min-w-0 h-full min-h-0 flex-col overflow-hidden ${
            previewOpen
              ? 'lg:flex-none lg:shrink-0 lg:w-[var(--book-edit-width)] border-r border-border/70'
              : 'lg:flex-1'
          }`}
        >
          <div className="px-5 py-3 border-b border-border/70 bg-card/60 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[12px] text-muted-foreground shrink-0">
                {breadcrumb.section}
              </span>
              <span className="text-[12px] text-muted-foreground/60 shrink-0">
                /
              </span>
              <h2 className="text-[14px] font-semibold text-foreground truncate">
                {breadcrumb.title}
              </h2>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div
                role="status"
                aria-live="polite"
                data-testid={
                  isFamily
                    ? 'unified-autosave-status'
                    : 'book-settings-autosave-status'
                }
                className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground shrink-0"
              >
                {renderAutoSaveStatus()}
              </div>
              {!previewOpen && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  data-testid="family-expand-preview-btn"
                  onClick={() => setPreviewOpen(true)}
                  className="hidden lg:inline-flex h-7 px-2 text-[12px] gap-1 shrink-0"
                >
                  <PanelRightOpen size={13} />
                  <span>展开预览</span>
                </Button>
              )}
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto bg-background">
            <div className="w-full max-w-2xl mx-auto px-5 sm:px-7 py-5 space-y-4">
              {settingsContent}
            </div>
          </div>
        </div>

        {previewOpen && (
          <BookPreviewResizeHandle
            width={editPaneWidth}
            minWidth={editPaneMinWidth}
            maxWidth={editPaneMaxWidth}
            isResizing={isResizingEditPane}
            onMouseDown={startResizingEditPane}
            onDoubleClick={resetEditPaneWidth}
            testId="book-preview-resize-handle"
            ariaLabel="拖动调整编辑区宽度，双击恢复默认宽度"
            title="拖动调整编辑区宽度，双击恢复默认宽度"
          />
        )}

        <div
          data-testid="unified-preview-stage"
          className={`${
            mobilePane === 'preview' ? 'flex w-full flex-1' : 'hidden'
          } ${
            previewOpen ? 'lg:flex lg:flex-1' : 'lg:hidden'
          } min-w-0 h-full min-h-0 flex-col overflow-hidden`}
        >
          <BookUnifiedReaderStage
            key={`${source.scope}-preview-${source.entityKey}`}
            title={previewBook.bookName}
            book={previewBook}
            pages={previewStagePages}
            layout={composedLayout}
            resolvedHall={liveHallName}
            pdfFileName={`${previewBook.bookName}.pdf`}
            embedded
            compactWorkbench
            defaultSpreadMode={false}
            defaultProofWatermark={false}
            onCollapsePreview={() => setPreviewOpen(false)}
            targetPageNumber={previewTargetPage}
            targetPageSeq={previewTargetSeq}
          />
        </div>
      </div>
    </div>
  );
};

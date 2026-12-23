import {
  computeBookSpreadStageMetrics,
  ScaledBookSpreadFrame,
  useMeasuredStageSize,
} from '../../books/components/ScaledBookSpreadFrame';
import {
  applyFamilyLayoutPatch,
  applyFrontMatterDefaultsPatch,
  applyPageBgImage,
  applyPageBgMode,
  clampSplitPercent,
  DEFAULT_SPLIT_PERCENT,
  formatDefaultBookFormatLabel,
  MAX_SPLIT_PERCENT,
  MIN_SPLIT_PERCENT,
  PREVIEW_SPREAD_IDS,
  readSavedSplitPercent,
  resolveLayoutSectionInteractSpread,
  resolveTopTabChangeSpread,
  type UnifiedPreviewSpreadId,
  writeSavedSplitPercent,
} from '../domain/familySettingsController';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, ChevronRight, ImagePlus, Info, Loader2, SlidersHorizontal, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { AssetEditorModal, type AssetEditorSubmitValues } from '../../dashboard/components/AssetEditorModal';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type BookFrontMatterStyle,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterBgPageKey,
  type ProjectRecord,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { FormSelect } from '@/components/ui/form-select';
import { Switch } from '@/components/ui/switch';
import { ApiError, errorMessage } from '../../../lib/api';
import { uploadArticleAssetRequest } from '../../articles/api';
import {
  formatGenealogyPlace,
  parsePlaceText,
  PlaceInput,
} from '../../place-input';
import { invalidateBooksList } from '../../books/queries';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TITLE_SLIP_OPTIONS,
  normalizeCoverStyle,
  normalizeTitleStyle,
  type CoverPatternId,
  type CoverTitleSlipStyle,
} from '../../books/domain/bookCover';
import {
  buildFrontMatterPages,
  FRONT_MATTER_CUSTODY_NOTE,
} from '../../books/domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../../books/domain/bookLayoutPreviewData';
import { resolveDirectionStep } from '../../books/domain/bookFlipReaderModel';
import {
  resolveBookLayoutOptions,
  type BookStylePreset,
} from '../../books/domain/bookLayoutPresets';
import { ProjectCollaboratorsSection } from './ProjectCollaboratorsSection';
import { resolvePaperDimensionsMm } from '../../books/domain/bookTypesettingSpec';
import { applyLineageStyleOrthogonal, resolveBindingChangePatch } from '../../books/domain/bookBindingAndStyle';
import { BookBindingAndStylePicker } from '../../books/components/BookBindingAndStylePicker';
import type { BookLayoutConfig, BookRecord, CompiledPage } from '../../books/types';
import { CompiledPageRenderer, getBookFontStack } from '../../books/components/CompiledPageRenderer';
import {
  COVER_TEMPLATE_CARDS,
  TITLE_TEMPLATE_CARDS,
} from '../../books/components/frontMatterFields';
import {
  BASE_PAGE_WIDTH,
  DualPageBookSpread,
} from '../../books/components/BookLayoutStep';
import {
  BookLayoutSettingsPanel,
  type LayoutSettingsTab,
} from '../../books/components/BookLayoutSettingsPanel';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { updateFamilyLayoutConfig, updateProject } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from '../../dashboard/queries';
import {
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from './FamilyProfileFields';
import { useAutoSaveQueue } from '../hooks/useAutoSaveQueue';

export type { UnifiedPreviewSpreadId };

const TEXT_DEBOUNCE_MS = 600;
const DISCRETE_DEBOUNCE_MS = 220;

export interface ProjectUnifiedSettingsSectionProps {
  /** info = 家族信息（基本信息+管理员+参与者单栏）；settings = 家族设置（封面扉页+体例设置分栏预览） */
  mode?: 'info' | 'settings';
  project: ProjectRecord;
  canEdit: boolean;
  /** 是否拥有成员与权限管理权限（所有者/管理者，默认回退至 canEdit） */
  canManageMembers?: boolean;
  readonlyReason?: string | null;
  initialFocus?: 'profile' | 'front_matter' | 'layout';
  onRefreshProject: () => void;
}

type SaveErrorState = {
  source: 'project' | 'layout';
  message: string;
  canRefresh: boolean;
};

/** 小程序式单行输入框行 */
const MiniInputRow: React.FC<{
  id: string;
  label: string;
  required?: boolean;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  error?: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
}> = ({
  id,
  label,
  required = false,
  value,
  disabled = false,
  maxLength,
  error,
  onChange,
  onBlur,
  onFocus,
}) => (
  <div className="px-3.5 py-1.5">
    <div className="min-h-[30px] flex items-center justify-between gap-3">
      <label
        htmlFor={id}
        className="w-[76px] shrink-0 text-[13px] text-foreground flex items-center gap-0.5 select-none"
      >
        <span>{label}</span>
        {required && <span className="text-destructive">*</span>}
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
        className={`flex-1 min-w-0 h-8 rounded-md bg-transparent px-2 text-right text-[13px] text-foreground placeholder:text-muted-foreground/65 transition-colors focus:bg-[var(--surface-subtle)] focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60 ${
          error ? 'ring-1 ring-destructive/60' : ''
        }`}
      />
    </div>
    {error && (
      <p
        role="alert"
        className="mt-0.5 text-right text-[12px] text-destructive"
      >
        {error}
      </p>
    )}
  </div>
);

/** 小程序式紧凑多行文本行 */
const MiniTextareaRow: React.FC<{
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  rows?: number;
  onChange: (value: string) => void;
  onBlur?: () => void;
  onFocus?: () => void;
}> = ({
  id,
  label,
  value,
  disabled = false,
  maxLength,
  rows = 2,
  onChange,
  onBlur,
  onFocus,
}) => (
  <div className="px-3.5 py-2 space-y-1">
    <label
      htmlFor={id}
      className="block text-[12px] text-muted-foreground select-none"
    >
      {label}
    </label>
    <textarea
      id={id}
      rows={rows}
      disabled={disabled}
      maxLength={maxLength}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onFocus={onFocus}
      className="w-full resize-none rounded-md border border-border/60 bg-[var(--surface-subtle)]/50 px-2.5 py-1.5 text-[12.5px] leading-relaxed text-foreground placeholder:text-muted-foreground/65 focus:bg-background focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60"
    />
  </div>
);

/**
 * 家族与版式统一设置工作台（ADR-0157）：
 * - 第一性原理融合「家族信息」「封面与扉页」「版式设置」为一页；
 * - 左栏采用小程序式单行表单与紧凑分组，无保存按钮，所有修改 0ms 驱动右侧统一实时范例并防抖串行自动保存；
 * - 右栏共用同一古籍双页实时范例舞台（封面 / 扉页 / 目录检索 / 谱系图 / 谱系录 5 组对页自动联动 + 手动翻页）。
 */
/** 通用图片上传行（复用于各页自定义背景与版权页小程序码上传） */
const AssetImageUploadRow: React.FC<{
  projectId: string;
  assetTitle: string;
  label?: string;
  uploadedText: string;
  removeAriaLabel: string;
  thumbnailClassName?: string;
  testId?: string;
  imageUrl?: string;
  disabled?: boolean;
  onImageChange: (url: string | undefined) => void;
  onFocus?: () => void;
}> = ({
  projectId,
  assetTitle,
  label,
  uploadedText,
  removeAriaLabel,
  thumbnailClassName = 'h-9 w-7 rounded-[3px] border border-border object-cover shrink-0',
  testId,
  imageUrl,
  disabled = false,
  onImageChange,
  onFocus,
}) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [imageUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || disabled) return;
    onFocus?.();
    setUploading(true);
    setUploadError(null);
    try {
      const res = await uploadArticleAssetRequest(
        projectId,
        file,
        file.type || 'image/png',
        { title: assetTitle },
      );
      if (res.url) {
        onImageChange(res.url);
      } else {
        setUploadError('上传未返回图片地址');
      }
    } catch (err) {
      setUploadError(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <div data-testid={testId} className="px-3.5 py-2 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          disabled={disabled || uploading}
          onChange={handleFileChange}
        />
        <div className="flex items-center gap-3 min-w-0">
          {label && (
            <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
              {label}
            </span>
          )}
          {imageUrl ? (
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={imageUrl}
                alt=""
                onError={() => setImgError(true)}
                className={thumbnailClassName}
              />
              <span
                className={`text-[12px] truncate ${imgError ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {imgError ? '图片加载失败' : uploadedText}
              </span>
            </div>
          ) : (
            <span className="text-[12px] text-muted-foreground">未上传图片</span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
            className="h-7 px-2 text-[12px] gap-1"
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <ImagePlus className="h-3.5 w-3.5" />
            )}
            <span>{imageUrl ? '更换' : '上传图片'}</span>
          </Button>
          {imageUrl && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={disabled || uploading}
              aria-label={removeAriaLabel}
              onClick={() => {
                onFocus?.();
                setUploadError(null);
                onImageChange(undefined);
              }}
              className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>
      {uploadError && (
        <span className="text-[11px] text-destructive" role="alert">
          {uploadError}
        </span>
      )}
    </div>
  );
};

/** 仅在背景选为「自定义」时展开的图片上传行 */
const CustomBgUploadRow: React.FC<{
  projectId: string;
  pageKey: FrontMatterBgPageKey;
  imageUrl?: string;
  disabled?: boolean;
  onImageChange: (url: string | undefined) => void;
  onFocus?: () => void;
}> = ({ projectId, pageKey, imageUrl, disabled, onImageChange, onFocus }) => (
  <AssetImageUploadRow
    projectId={projectId}
    assetTitle={`front-matter-${pageKey}`}
    uploadedText="已上传背景图"
    removeAriaLabel="移除背景图"
    imageUrl={imageUrl}
    disabled={disabled}
    onImageChange={onImageChange}
    onFocus={onFocus}
  />
);

export const ProjectUnifiedSettingsSection: React.FC<
  ProjectUnifiedSettingsSectionProps
> = ({
  mode,
  project,
  canEdit,
  canManageMembers,
  readonlyReason,
  initialFocus,
  onRefreshProject,
}) => {
  const resolvedMode: 'info' | 'settings' =
    mode ??
    (initialFocus === 'front_matter' || initialFocus === 'layout'
      ? 'settings'
      : 'info');
  const isInfoMode = resolvedMode === 'info';
  const effectiveCanManageMembers = canManageMembers ?? canEdit;
  const projectId = project.id;
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
  const layoutRecord = layoutQuery.data;

  // ── 1. 家族信息本地草稿 ──
  const baseProfile = useMemo<FamilyProfileFormValues>(
    () => ({
      familyName: project.name || '',
      familySurname: project.surname || '',
      ancestor: project.ancestor || '',
      junwang: project.junwang || '',
      hallName: project.hallName || '',
      regionPlace: parsePlaceText(project.originText ?? undefined),
      description: project.description || '',
    }),
    [project],
  );

  const [profileDraft, setProfileDraft] = useState<{
    projectId: string;
    values: FamilyProfileFormValues;
  } | null>(null);
  const profileValues =
    profileDraft && profileDraft.projectId === projectId
      ? profileDraft.values
      : baseProfile;
  const [profileErrors, setProfileErrors] = useState<FamilyFieldErrors>({});

  const projectVersionRef = useRef<number>(project.version ?? 1);
  useEffect(() => {
    projectVersionRef.current = project.version ?? 1;
  }, [project.version]);

  // ── 2. 封面扉页 + 版式配置本地草稿 ──
  const baseLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      layoutRecord?.layoutConfig
        ? extractFamilyLayoutConfig(layoutRecord.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [layoutRecord],
  );

  const [layoutDraft, setLayoutDraft] = useState<{
    projectId: string;
    layout: FamilyLayoutConfigInput;
  } | null>(null);
  const currentLayout =
    layoutDraft && layoutDraft.projectId === projectId
      ? layoutDraft.layout
      : baseLayout;

  const layoutVersionRef = useRef<number>(layoutRecord?.version ?? 1);
  useEffect(() => {
    if (layoutRecord?.version !== undefined) {
      layoutVersionRef.current = layoutRecord.version;
    }
  }, [layoutRecord?.version]);

  // ── 3. UI 交互与联动预览状态（家族设置工作台顶层 2 Tab：封面扉页 / 体例设置） ──
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [activeTopTab, setActiveTopTab] = useState<'front_matter' | 'layout'>(
    initialFocus === 'layout' ? 'layout' : 'front_matter',
  );
  const [activeSpreadId, setActiveSpreadId] = useState<UnifiedPreviewSpreadId>(
    initialFocus === 'layout' ? 'lineage_tree' : 'cover',
  );
  const [saveError, setSaveError] = useState<SaveErrorState | null>(null);
  const [editFamilyInfoOpen, setEditFamilyInfoOpen] = useState(false);
  const [savingFamilyModal, setSavingFamilyModal] = useState(false);
  const [familyModalError, setFamilyModalError] = useState<string | null>(null);

  const handleFamilyModalSubmit = async (values: AssetEditorSubmitValues) => {
    setSavingFamilyModal(true);
    setFamilyModalError(null);
    try {
      await updateProject(project.id, {
        name: values.name,
        surname: values.surname ?? '',
        ancestor: values.ancestor ?? '',
        junwang: values.junwang ?? '',
        hallName: values.hallName ?? '',
        originText: values.originText ?? '',
        description: values.description ?? '',
        version: project.version,
      });
      await Promise.all([
        invalidateVisibleProjects(queryClient),
        queryClient.invalidateQueries({
          queryKey: dashboardKeys.project(project.id),
        }),
      ]);
      onRefreshProject();
      setEditFamilyInfoOpen(false);
      toast.success(`已更新家族「${values.name}」基本信息`);
    } catch (err) {
      setFamilyModalError(errorMessage(err));
    } finally {
      setSavingFamilyModal(false);
    }
  };

  const frontMatterSectionRef = useRef<HTMLDivElement | null>(null);
  const layoutSectionRef = useRef<HTMLDivElement | null>(null);
  const regionWrapperRef = useRef<HTMLDivElement | null>(null);
  const [editingRegion, setEditingRegion] = useState(false);

  useEffect(() => {
    if (!editingRegion) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        regionWrapperRef.current &&
        !regionWrapperRef.current.contains(e.target as Node)
      ) {
        setEditingRegion(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setEditingRegion(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [editingRegion]);

  useEffect(() => {
    if (initialFocus === 'front_matter') {
      frontMatterSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else if (initialFocus === 'layout') {
      layoutSectionRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [initialFocus]);

  // ── 4. 串行自动保存队列（零保存按钮，即时持久化） ──
  const persistProfile = useCallback(
    async (values: FamilyProfileFormValues): Promise<boolean> => {
      if (!canEdit) return true;
      const nextErrors = validateFamilyProfile(values);
      if (Object.keys(nextErrors).length > 0) {
        setProfileErrors(nextErrors);
        return true;
      }
      setSaveError((prev) => (prev?.source === 'project' ? null : prev));
      try {
        const updated = await updateProject(projectId, {
          name: values.familyName.trim(),
          surname: values.familySurname.trim() || null,
          ancestor: values.ancestor.trim() || null,
          junwang: values.junwang.trim() || null,
          hallName: values.hallName.trim() || null,
          originText: formatGenealogyPlace(values.regionPlace).trim() || null,
          description: values.description.trim() || null,
          version: projectVersionRef.current,
        });
        projectVersionRef.current = updated.version;
        queryClient.setQueryData(dashboardKeys.project(projectId), updated);
        void invalidateVisibleProjects(queryClient);
        return true;
      } catch (err) {
        const classified = classifyFamilyMutationError(
          err instanceof ApiError ? err.code : undefined,
          '家族信息已被他人修改，请刷新后重试',
        );
        setSaveError({
          source: 'project',
          message:
            classified.kind === 'version_conflict'
              ? classified.message
              : errorMessage(err),
          canRefresh: classified.kind === 'version_conflict',
        });
        return false;
      }
    },
    [canEdit, projectId, queryClient],
  );

  const persistLayout = useCallback(
    async (nextLayout: FamilyLayoutConfigInput): Promise<boolean> => {
      if (!canEdit || !layoutRecord) return true;
      setSaveError((prev) => (prev?.source === 'layout' ? null : prev));
      try {
        const updated = await updateFamilyLayoutConfig(projectId, {
          version: layoutVersionRef.current,
          layoutConfig: nextLayout,
        });
        layoutVersionRef.current = updated.version;
        queryClient.setQueryData(
          dashboardKeys.familyLayoutConfig(projectId),
          updated,
        );
        void Promise.all([
          invalidateBooksList(queryClient, projectId),
          invalidateVisibleProjects(queryClient),
          queryClient.invalidateQueries({
            queryKey: dashboardKeys.project(projectId),
          }),
        ]);
        return true;
      } catch (err) {
        const classified = classifyFamilyMutationError(
          err instanceof ApiError ? err.code : undefined,
          '家族版式设置已被他人修改，请刷新后重试',
        );
        setSaveError({
          source: 'layout',
          message:
            classified.kind === 'version_conflict'
              ? classified.message
              : errorMessage(err),
          canRefresh: classified.kind === 'version_conflict',
        });
        return false;
      }
    },
    [canEdit, layoutRecord, projectId, queryClient],
  );

  const profileAutoSave = useAutoSaveQueue(persistProfile);
  const layoutAutoSave = useAutoSaveQueue(persistLayout);

  const prevProjectIdRef = useRef(projectId);
  useEffect(() => {
    if (prevProjectIdRef.current !== projectId) {
      prevProjectIdRef.current = projectId;
      profileAutoSave.cancel();
      layoutAutoSave.cancel();
      setProfileDraft(null);
      setLayoutDraft(null);
      setProfileErrors({});
      setSaveError(null);
    }
  }, [projectId, profileAutoSave, layoutAutoSave]);

  const handleProfileChange = (
    patch: Partial<FamilyProfileFormValues>,
    delayMs = TEXT_DEBOUNCE_MS,
  ) => {
    if (!canEdit) return;
    const next: FamilyProfileFormValues = { ...profileValues, ...patch };
    setProfileDraft({ projectId, values: next });
    if (patch.familyName !== undefined && profileErrors.familyName) {
      setProfileErrors((prev) => ({ ...prev, familyName: undefined }));
    }
    if (patch.familySurname !== undefined && profileErrors.familySurname) {
      setProfileErrors((prev) => ({ ...prev, familySurname: undefined }));
    }
    if (patch.ancestor !== undefined && profileErrors.ancestor) {
      setProfileErrors((prev) => ({ ...prev, ancestor: undefined }));
    }
    profileAutoSave.schedule(next, delayMs);
  };

  const currentLayoutRef = useRef<FamilyLayoutConfigInput>(currentLayout);
  currentLayoutRef.current = currentLayout;

  const handleLayoutPatch = (
    patch: Partial<FamilyLayoutConfigInput>,
    delayMs = DISCRETE_DEBOUNCE_MS,
  ) => {
    if (!canEdit) return;
    const merged = applyFamilyLayoutPatch(currentLayoutRef.current, patch);
    currentLayoutRef.current = merged;
    setLayoutDraft({ projectId, layout: merged });
    layoutAutoSave.schedule(merged, delayMs);
  };

  const handlePatchDefaults = (
    patch: Partial<FamilyFrontMatterDefaults>,
    delayMs = TEXT_DEBOUNCE_MS,
  ) => {
    if (!canEdit) return;
    const merged = applyFrontMatterDefaultsPatch(
      currentLayoutRef.current,
      patch,
    );
    currentLayoutRef.current = merged;
    setLayoutDraft({ projectId, layout: merged });
    layoutAutoSave.schedule(merged, delayMs);
  };

  const handlePatchPageBgMode = (
    pageKey: FrontMatterBgPageKey,
    mode: 'default' | 'custom',
  ) => {
    if (!canEdit) return;
    const merged = applyPageBgMode(currentLayoutRef.current, pageKey, mode);
    currentLayoutRef.current = merged;
    setLayoutDraft({ projectId, layout: merged });
    layoutAutoSave.schedule(merged, 0);
  };

  const handlePatchPageBgImage = (
    pageKey: FrontMatterBgPageKey,
    url: string | undefined,
  ) => {
    if (!canEdit) return;
    const merged = applyPageBgImage(currentLayoutRef.current, pageKey, url);
    currentLayoutRef.current = merged;
    setLayoutDraft({ projectId, layout: merged });
    layoutAutoSave.schedule(merged, 0);
  };

  const handleSelectPreset = (preset: BookStylePreset) => {
    if (!canEdit) return;
    const merged = applyLineageStyleOrthogonal(
      currentLayoutRef.current,
      preset,
      FRONT_MATTER_CUSTODY_NOTE,
    );
    currentLayoutRef.current = merged;
    setLayoutDraft({ projectId, layout: merged });
    layoutAutoSave.schedule(merged, DISCRETE_DEBOUNCE_MS);
    setActiveSpreadId('cover');
  };

  const handleTopTabChange = (nextTab: 'front_matter' | 'layout') => {
    setActiveTopTab(nextTab);
    setActiveSpreadId(resolveTopTabChangeSpread(nextTab, activeSpreadId));
  };

  const handleLayoutSectionInteract = (section: LayoutSettingsTab) => {
    setActiveSpreadId(
      resolveLayoutSectionInteractSpread(section, activeSpreadId),
    );
  };

  const handleRefreshLatest = () => {
    profileAutoSave.cancel();
    layoutAutoSave.cancel();
    setProfileDraft(null);
    setLayoutDraft(null);
    setProfileErrors({});
    setSaveError(null);
    onRefreshProject();
    void layoutQuery.refetch();
  };

  // ── 5. 可拖动五五开分栏状态与统一实时预览舞台 ──
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [splitPercent, setSplitPercent] = useState<number>(() =>
    readSavedSplitPercent(),
  );
  const [isDraggingSplit, setIsDraggingSplit] = useState(false);

  const updateSplitFromClientX = useCallback((clientX: number) => {
    const container = splitContainerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const next = clampSplitPercent(((clientX - rect.left) / rect.width) * 100);
    setSplitPercent(next);
    return next;
  }, []);

  const handleSplitterPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingSplit(true);
    updateSplitFromClientX(e.clientX);
  };

  const handleSplitterPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!isDraggingSplit) return;
    updateSplitFromClientX(e.clientX);
  };

  const handleSplitterPointerEnd = (
    e: React.PointerEvent<HTMLDivElement>,
  ) => {
    if (!isDraggingSplit) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setIsDraggingSplit(false);
    const finalPct = updateSplitFromClientX(e.clientX);
    writeSavedSplitPercent(finalPct ?? splitPercent);
  };

  const handleSplitterReset = () => {
    setSplitPercent(DEFAULT_SPLIT_PERCENT);
    writeSavedSplitPercent(DEFAULT_SPLIT_PERCENT);
  };

  const handleSplitterKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const next = clampSplitPercent(splitPercent - 5);
      setSplitPercent(next);
      writeSavedSplitPercent(next);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = clampSplitPercent(splitPercent + 5);
      setSplitPercent(next);
      writeSavedSplitPercent(next);
    } else if (e.key === 'Home' || e.key === 'Enter') {
      e.preventDefault();
      handleSplitterReset();
    }
  };

  const { stageRef, stageSize } = useMeasuredStageSize({ width: 760, height: 640 });

  const liveProjectName = profileValues.familyName.trim() || project.name || '家族';
  const liveHallName = profileValues.hallName.trim();
  const liveJunwang = profileValues.junwang.trim();
  const defaults = currentLayout.frontMatterDefaults ?? {};
  const coverStyle = normalizeCoverStyle(currentLayout.pageTemplates?.cover);
  const titleStyle = normalizeTitleStyle(currentLayout.pageTemplates?.title);

  const effectiveVolumeNo =
    currentLayout.defaultVolumeNo !== undefined
      ? currentLayout.defaultVolumeNo
      : '卷一';
  const effectiveStartPageNo = currentLayout.defaultStartPageNo ?? 1;
  const defaultPreviewIssueDate = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}年`;
  }, []);
  const defaultPreviewBookFormat = useMemo(
    () => formatDefaultBookFormatLabel(currentLayout.paperSize),
    [currentLayout.paperSize],
  );

  const isModernPreset = currentLayout.lineageStyle === 'modern_double';
  const showBackJunwang =
    currentLayout.showBackCoverJunwang ?? isModernPreset;
  const showBackHallName =
    currentLayout.showBackCoverHallName ?? isModernPreset;
  const showBackCustody =
    currentLayout.showBackCoverCustodyNote ?? isModernPreset;
  const uploadedCopyrightQrUrl =
    (defaults.copyrightQrImageUrl ?? '').trim() || undefined;

  const composedLayout = useMemo<BookLayoutConfig>(
    () =>
      composeBookLayoutConfig(
        currentLayout,
        {
          junwang: liveJunwang || undefined,
          showBackCoverJunwang: showBackJunwang,
          showBackCoverHallName: showBackHallName,
          showBackCoverCustodyNote: showBackCustody,
          showCopyrightQr: Boolean(uploadedCopyrightQrUrl),
          copyrightQrImageUrl: uploadedCopyrightQrUrl,
          ...(defaults.volumeTitle === undefined
            ? { volumeTitle: '总谱' }
            : {}),
          ...(defaults.editionRound === undefined
            ? { editionRound: '初修' }
            : {}),
          ...(defaults.issueDate === undefined
            ? { issueDate: defaultPreviewIssueDate }
            : {}),
          ...(defaults.bookFormat === undefined
            ? { bookFormat: defaultPreviewBookFormat }
            : {}),
          ...(defaults.printSheets === undefined
            ? { printSheets: '162页' }
            : {}),
          ...(defaults.printRun === undefined
            ? { printRun: '100本' }
            : {}),
        },
        effectiveStartPageNo,
      ),
    [
      currentLayout,
      liveJunwang,
      showBackJunwang,
      showBackHallName,
      showBackCustody,
      uploadedCopyrightQrUrl,
      defaults.volumeTitle,
      defaults.editionRound,
      defaults.issueDate,
      defaults.bookFormat,
      defaults.printSheets,
      defaults.printRun,
      defaultPreviewIssueDate,
      defaultPreviewBookFormat,
      effectiveStartPageNo,
    ],
  );

  const previewBook = useMemo<BookRecord>(() => {
    const defaultTitle =
      defaults.bookName !== undefined
        ? defaults.bookName
        : liveProjectName
          ? `${liveProjectName}家谱`
          : '家族宗谱';
    const defaultEditor =
      defaults.editor !== undefined
        ? defaults.editor
        : liveProjectName
          ? `${liveProjectName}编纂委员会`
          : '编纂委员会';
    return {
      id: `family-unified-preview-${projectId}`,
      projectId,
      folderId: null,
      bookName: defaultTitle,
      headerName: defaultTitle,
      hallName: liveHallName,
      volumeNo: effectiveVolumeNo,
      editor: defaultEditor,
      compilationDate: defaults.compilationDate ?? '',
      sections: createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: effectiveStartPageNo,
      layoutConfig: composedLayout,
      seq: 0,
      version: 1,
      createdAt: '',
      updatedAt: '',
    };
  }, [
    composedLayout,
    defaults.bookName,
    defaults.compilationDate,
    defaults.editor,
    effectiveVolumeNo,
    effectiveStartPageNo,
    liveHallName,
    liveProjectName,
    projectId,
  ]);

  const frontMatterPages = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall: liveHallName,
        qrImageDataUrl: uploadedCopyrightQrUrl,
      }),
    [previewBook, liveHallName, uploadedCopyrightQrUrl],
  );

  const interiorBundle = useMemo(
    () => buildLiveLayoutPreviewPages(previewBook, composedLayout),
    [previewBook, composedLayout],
  );

  const resolvedLayout = useMemo(
    () => resolveBookLayoutOptions(composedLayout),
    [composedLayout],
  );


  const fontFamilyCss = getBookFontStack(currentLayout.fontFamily);

  const paperMm = resolvePaperDimensionsMm(composedLayout.paperSize);
  const { basePageH, fitScale: interiorFitScale } =
    computeBookSpreadStageMetrics({
      stageWidth: stageSize.width,
      stageHeight: stageSize.height,
      basePageWidth: BASE_PAGE_WIDTH,
      paperWidthMm: paperMm.widthMm,
      paperHeightMm: paperMm.heightMm,
      padding: 24,
      maxScale: 0.92,
    });

  const activeSpreadIdx = PREVIEW_SPREAD_IDS.indexOf(activeSpreadId);
  const leftDelta = resolveDirectionStep('left', resolvedLayout.openDirection);
  const rightDelta = resolveDirectionStep('right', resolvedLayout.openDirection);
  const canGoLeft =
    activeSpreadIdx + leftDelta >= 0 &&
    activeSpreadIdx + leftDelta < PREVIEW_SPREAD_IDS.length;
  const canGoRight =
    activeSpreadIdx + rightDelta >= 0 &&
    activeSpreadIdx + rightDelta < PREVIEW_SPREAD_IDS.length;
  const stepSpread = (delta: -1 | 1) => {
    const nextIdx = activeSpreadIdx + delta;
    const nextId = PREVIEW_SPREAD_IDS[nextIdx];
    if (nextId) setActiveSpreadId(nextId);
  };

  // 右栏效果图支持键盘 ← / → 翻页（按视觉方向对齐左右箭头；编辑输入框、弹窗或组合键时不劫持）
  useEffect(() => {
    if (isInfoMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) {
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const target = e.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (
          tag === 'INPUT' ||
          tag === 'TEXTAREA' ||
          tag === 'SELECT' ||
          target.isContentEditable
        ) {
          return;
        }
        const role = target.getAttribute('role');
        if (
          role === 'separator' ||
          role === 'combobox' ||
          role === 'listbox' ||
          role === 'slider' ||
          target.closest('[role="dialog"], [role="listbox"], [role="menu"]')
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
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isInfoMode, canGoLeft, canGoRight, leftDelta, rightDelta, activeSpreadIdx]);

  // 合并后的自动保存状态指示
  const isSaving =
    profileAutoSave.status === 'saving' || layoutAutoSave.status === 'saving';
  const hasSaved =
    !isSaving &&
    !saveError &&
    (profileAutoSave.status === 'saved' || layoutAutoSave.status === 'saved');

  if (layoutQuery.isPending) {
    return <PageSkeleton variant="form" />;
  }

  if (layoutQuery.isError) {
    return (
      <PageError
        message={errorMessage(layoutQuery.error)}
        onRetry={() => void layoutQuery.refetch()}
      />
    );
  }

  const singleCoverPage =
    activeSpreadId === 'cover'
      ? frontMatterPages.coverSpread[0]
      : activeSpreadId === 'back_cover'
        ? frontMatterPages.coverSpread[1]
        : null;
  const bookSpread =
    activeSpreadId === 'cover_inside_title'
      ? {
          id: 'toc_index' as const,
          label: '封二 · 扉页',
          pages: [
            frontMatterPages.insideSpread[0],
            frontMatterPages.titleSpread[0],
          ] as [CompiledPage, CompiledPage],
        }
      : activeSpreadId === 'copyright_toc'
        ? {
            id: 'toc_index' as const,
            label: '牌记 · 目录',
            pages: [
              frontMatterPages.titleSpread[1],
              interiorBundle.tocPage,
            ] as [CompiledPage, CompiledPage],
          }
        : activeSpreadId === 'lineage_tree'
          ? interiorBundle.spreads[1]
          : activeSpreadId === 'lineage_table'
            ? interiorBundle.spreads[2]
            : activeSpreadId === 'back_cover_inside'
              ? {
                  id: 'lineage_table' as const,
                  label: '正文末页 · 封三',
                  pages: [
                    interiorBundle.tablePage2,
                    frontMatterPages.insideSpread[1],
                  ] as [CompiledPage, CompiledPage],
                }
              : null;

  const showPreviewStage = false;

  return (
    <div
      ref={splitContainerRef}
      data-testid="project-unified-settings-section"
      style={
        showPreviewStage
          ? ({ '--unified-split': `${splitPercent}%` } as React.CSSProperties)
          : undefined
      }
      className={
        showPreviewStage
          ? `flex flex-col lg:flex-row gap-4 lg:gap-0 lg:h-full min-h-[600px] ${
              isDraggingSplit ? 'select-none cursor-col-resize' : ''
            }`
          : 'flex flex-col lg:h-full min-h-[600px]'
      }
    >
      {/* 左栏/单栏：信息设置居中单栏展示；封面扉页与体例设置采用 50/50 左表单 + 右预览（ADR-0168） */}
      <div
        className={
          showPreviewStage
            ? 'w-full lg:basis-[var(--unified-split)] lg:grow-0 lg:shrink-0 lg:min-w-0 lg:overflow-y-auto lg:pr-2 space-y-3.5 pb-4'
            : 'w-full max-w-4xl mx-auto px-1 space-y-6 pb-8'
        }
      >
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
            {saveError.canRefresh && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRefreshLatest}
                className="h-7 px-2 text-[12px]"
              >
                刷新最新数据
              </Button>
            )}
          </div>
        )}

        {/* 顶层状态条（家族信息 & 家族设置共用） */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
          {!isInfoMode && canEdit ? (
            <button
              type="button"
              data-testid="family-settings-edit-info-btn"
              onClick={() => {
                setFamilyModalError(null);
                setEditFamilyInfoOpen(true);
              }}
              className="inline-flex h-7 items-center gap-1.5 rounded-md border border-border/80 bg-background px-2.5 text-[12px] text-muted-foreground hover:bg-accent hover:text-foreground transition-colors cursor-pointer"
            >
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              <span>编辑家族信息</span>
            </button>
          ) : (
            <span />
          )}
          <div
            role="status"
            aria-live="polite"
            data-testid="unified-autosave-status"
            className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground"
          >
            {!canEdit ? (
              <span>只读预览</span>
            ) : isSaving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>保存中…</span>
              </>
            ) : hasSaved ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span>已自动保存</span>
              </>
            ) : (
              <span>修改即时生效</span>
            )}
          </div>
        </div>

        {/* 家族设置极简两步式工作台（一、选择封面与装订尺寸；二、选择版式，ADR-0181） */}
        {!isInfoMode && (
          <BookBindingAndStylePicker
            previewBook={previewBook}
            layout={composedLayout}
            resolvedHall={liveHallName}
            disabled={!canEdit}
            onSelectBinding={(binding) => {
              const patch = resolveBindingChangePatch(
                binding,
                currentLayout.paperSize,
              );
              handleLayoutPatch(patch);
            }}
            onSelectPaperSize={(paperSize) => {
              handleLayoutPatch({ paperSize });
            }}
            onSelectLineageStyle={(preset) => {
              handleSelectPreset(preset);
            }}
          />
        )}

        {/* 家族信息：基本信息 + 管理员 + 参与者（独立菜单，单栏无右侧预览） */}
        {isInfoMode && (
          <section
            role="tabpanel"
            aria-label="家族信息"
            data-testid="unified-section-profile"
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <div className="px-1 text-[12px] font-medium text-muted-foreground">
                基本信息
              </div>
              <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
              <MiniInputRow
                id="settings-family-nameinput"
                label="家族名称"
                required
                disabled={!canEdit}
                value={profileValues.familyName}
                error={profileErrors.familyName}
                onChange={(v) => handleProfileChange({ familyName: v })}
                onFocus={() => setActiveSpreadId('cover')}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-surnameinput"
                label="家族姓氏"
                required
                disabled={!canEdit}
                value={profileValues.familySurname}
                error={profileErrors.familySurname}
                onChange={(v) => handleProfileChange({ familySurname: v })}
                onFocus={() => setActiveSpreadId('cover')}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-ancestorinput"
                label="始迁祖"
                required
                disabled={!canEdit}
                value={profileValues.ancestor}
                error={profileErrors.ancestor}
                onChange={(v) => handleProfileChange({ ancestor: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <div
                ref={regionWrapperRef}
                className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3"
              >
                <label
                  htmlFor="settings-family-locationinput"
                  className="w-[76px] shrink-0 text-[13px] text-foreground select-none"
                >
                  所在地区
                </label>
                <div className="flex-1 min-w-0">
                  {editingRegion && canEdit ? (
                    <PlaceInput
                      id="settings-family-locationinput"
                      label="所在地区"
                      value={profileValues.regionPlace}
                      onChange={(regionPlace) =>
                        handleProfileChange(
                          { regionPlace },
                          DISCRETE_DEBOUNCE_MS,
                        )
                      }
                      className="bg-transparent"
                    />
                  ) : (
                    <button
                      id="settings-family-locationinput"
                      type="button"
                      disabled={!canEdit}
                      data-testid="family-region-display"
                      onClick={() => canEdit && setEditingRegion(true)}
                      onFocus={() => canEdit && setEditingRegion(true)}
                      className={`w-full text-right text-[13px] truncate py-0.5 transition-colors cursor-pointer disabled:cursor-not-allowed ${
                        formatGenealogyPlace(profileValues.regionPlace)
                          ? 'text-foreground hover:text-primary'
                          : 'text-muted-foreground/65 hover:text-muted-foreground'
                      }`}
                    >
                      {formatGenealogyPlace(profileValues.regionPlace) ||
                        '点击选择所在地区'}
                    </button>
                  )}
                </div>
              </div>
              <MiniInputRow
                id="settings-family-junwanginput"
                label="郡望"
                disabled={!canEdit}
                value={profileValues.junwang}
                onChange={(v) => handleProfileChange({ junwang: v })}
                onFocus={() => setActiveSpreadId('cover')}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniInputRow
                id="settings-family-hallnameinput"
                label="堂号"
                disabled={!canEdit}
                value={profileValues.hallName}
                onChange={(v) => handleProfileChange({ hallName: v })}
                onFocus={() => setActiveSpreadId('cover')}
                onBlur={() => profileAutoSave.flushNow()}
              />
              <MiniTextareaRow
                id="settings-family-descriptioninput"
                label="家族简介"
                disabled={!canEdit}
                value={profileValues.description}
                rows={2}
                onChange={(v) => handleProfileChange({ description: v })}
                onBlur={() => profileAutoSave.flushNow()}
              />
              </div>
            </div>

            <ProjectCollaboratorsSection
              projectId={projectId}
              projectName={liveProjectName}
              canManageMembers={effectiveCanManageMembers}
              embeddedSplitCards
            />
          </section>
        )}

        {/* 底部折叠：高级自定义（封面扉页文字与排版细节，默认收起，ADR-0181） */}
        {!isInfoMode && (
          <div className="rounded-xl border border-border/80 bg-card/60 overflow-hidden mt-2">
            <button
              type="button"
              data-testid="family-settings-advanced-toggle"
              aria-expanded={showAdvancedSettings}
              onClick={() => setShowAdvancedSettings((v) => !v)}
              className="yp-touch-target w-full px-4 py-3 flex items-center justify-between gap-2 text-left hover:bg-muted/40 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <SlidersHorizontal
                  className="h-4 w-4 text-muted-foreground shrink-0"
                  aria-hidden="true"
                />
                <span className="text-[13px] font-medium text-foreground truncate">
                  高级自定义（封面扉页文字与排版细节）
                </span>
              </div>
              {showAdvancedSettings ? (
                <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
              ) : (
                <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
              )}
            </button>

            {showAdvancedSettings && (
              <div className="border-t border-border/60 p-4 space-y-4">
                <div
                  role="tablist"
                  aria-label="家族设置高级分类"
                  data-testid="unified-top-tabs"
                  className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[var(--surface-subtle)] border border-border/60"
                >
                  {(
                    [
                      { id: 'front_matter', label: '封面扉页' },
                      { id: 'layout', label: '体例设置' },
                    ] as const
                  ).map((tab) => {
                    const active = activeTopTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-testid={`unified-top-tab-${tab.id}`}
                        onClick={() => handleTopTabChange(tab.id)}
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

        {/* Tab 1: 封面扉页（封一 / 封二 / 封三 / 封四 / 扉页 / 版权页） */}
        {!isInfoMode && activeTopTab === 'front_matter' && (() => {
          const showBackSeal = currentLayout.showBackCoverSeal === true;
          const familyLabel = (profileValues.familyName ?? '').trim();
          const derivedFormat = defaultPreviewBookFormat;
          const nowDate = new Date();
          const defaultIssueDate = `${nowDate.getFullYear()}年`;
          const coverBgCustom = defaults.customPageBgModes?.cover === 'custom';
          const coverInsideBgCustom =
            defaults.customPageBgModes?.cover_inside === 'custom';
          const backCoverInsideBgCustom =
            defaults.customPageBgModes?.back_cover_inside === 'custom';
          const backCoverBgCustom =
            defaults.customPageBgModes?.back_cover === 'custom';
          const titleBgCustom =
            defaults.customPageBgModes?.title_page === 'custom';
          const copyrightBgCustom =
            defaults.customPageBgModes?.copyright === 'custom';
          const displayBookName =
            defaults.bookName !== undefined
              ? defaults.bookName
              : familyLabel
                ? `${familyLabel}家谱`
                : '';
          const displayVolumeNo =
            currentLayout.defaultVolumeNo !== undefined
              ? currentLayout.defaultVolumeNo
              : '卷一';
          const displayVolumeTitle =
            defaults.volumeTitle !== undefined ? defaults.volumeTitle : '总谱';
          const displayEditionRound =
            defaults.editionRound !== undefined ? defaults.editionRound : '初修';
          const displayEditor =
            defaults.editor !== undefined
              ? defaults.editor
              : defaults.publisher !== undefined
                ? defaults.publisher
                : familyLabel
                  ? `${familyLabel}编纂委员会`
                  : '';
          const displayIssueDate =
            defaults.issueDate !== undefined
              ? defaults.issueDate
              : defaultIssueDate;
          const displayBookFormat =
            defaults.bookFormat !== undefined
              ? defaults.bookFormat
              : derivedFormat;
          const displayPrintSheets =
            defaults.printSheets !== undefined
              ? defaults.printSheets
              : '162页';
          const displayPrintRun =
            defaults.printRun !== undefined
              ? defaults.printRun
              : '100本';

          return (
            <section
              ref={frontMatterSectionRef}
              role="tabpanel"
              aria-label="封面扉页"
              data-testid="unified-section-front-matter"
              className="space-y-4"
            >
              {/* 分组 1：封一 */}
              <div
                className="space-y-1.5"
                onPointerDown={() => setActiveSpreadId('cover')}
              >
                <div className="px-1 text-[12px] font-medium text-muted-foreground">
                  封一
                </div>
                <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                  <MiniInputRow
                    id="family-fm-book-name"
                    label="谱名"
                    disabled={!canEdit}
                    maxLength={200}
                    value={displayBookName}
                    onChange={(v) => handlePatchDefaults({ bookName: v })}
                    onFocus={() => setActiveSpreadId('cover')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-volume-no"
                    label="卷号"
                    disabled={!canEdit}
                    maxLength={40}
                    value={displayVolumeNo}
                    onChange={(v) => handleLayoutPatch({ defaultVolumeNo: v })}
                    onFocus={() => setActiveSpreadId('cover')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-volume-title"
                    label="卷名"
                    disabled={!canEdit}
                    maxLength={80}
                    value={displayVolumeTitle}
                    onChange={(v) => handlePatchDefaults({ volumeTitle: v })}
                    onFocus={() => setActiveSpreadId('cover')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-cover-year"
                    label="年份"
                    disabled={!canEdit}
                    maxLength={40}
                    value={defaults.coverYear ?? ''}
                    onChange={(v) => handlePatchDefaults({ coverYear: v })}
                    onFocus={() => setActiveSpreadId('cover')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-edition-round"
                    label="修次"
                    disabled={!canEdit}
                    maxLength={60}
                    value={displayEditionRound}
                    onChange={(v) => handlePatchDefaults({ editionRound: v })}
                    onFocus={() => setActiveSpreadId('cover')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />

                  {/* 颜色 / 背景（4色 + 自定义互斥） */}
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
                            title={card.name}
                            disabled={!canEdit}
                            data-testid={`cover-tpl-${card.style}`}
                            onClick={() => {
                              setActiveSpreadId('cover');
                              handleLayoutPatch(
                                {
                                  pageTemplates: {
                                    ...(currentLayout.pageTemplates ?? {}),
                                    cover: card.style as BookFrontMatterStyle,
                                  },
                                  frontMatterDefaults: {
                                    ...defaults,
                                    customPageBgModes: {
                                      ...(defaults.customPageBgModes ?? {}),
                                      cover: 'default',
                                    },
                                  },
                                },
                                0,
                              );
                            }}
                            className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                            <span className="whitespace-nowrap">{card.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={coverBgCustom}
                        disabled={!canEdit}
                        data-testid="fm-bg-cover-custom"
                        onClick={() => {
                          setActiveSpreadId('cover');
                          handlePatchPageBgMode('cover', 'custom');
                        }}
                        className={`shrink-0 inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          coverBgCustom
                            ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                            : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                        }`}
                      >
                        自定义
                      </button>
                    </div>
                  </div>

                  {coverBgCustom ? (
                    <CustomBgUploadRow
                      projectId={project.id}
                      pageKey="cover"
                      imageUrl={defaults.customPageImages?.cover}
                      disabled={!canEdit}
                      onImageChange={(u) => handlePatchPageBgImage('cover', u)}
                      onFocus={() => setActiveSpreadId('cover')}
                    />
                  ) : (
                    <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                      <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                        暗纹
                      </span>
                      <div className="w-[120px]">
                        <FormSelect
                          size="sm"
                          aria-label="暗纹"
                          disabled={!canEdit}
                          value={(currentLayout.coverPattern ?? 'none') as CoverPatternId}
                          onValueChange={(v) => {
                            setActiveSpreadId('cover');
                            handleLayoutPatch({ coverPattern: v as CoverPatternId });
                          }}
                          className="w-full bg-background"
                          options={COVER_PATTERN_OPTIONS.map((opt) => ({
                            value: opt.id,
                            label: opt.label,
                          }))}
                        />
                      </div>
                    </div>
                  )}

                  {/* 题签框（白色 / 鎏金，独立一行） */}
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                    <span className="w-[76px] shrink-0 text-[13px] text-foreground select-none">
                      题签框
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="题签框"
                      className="flex items-center gap-1.5"
                    >
                      {COVER_TITLE_SLIP_OPTIONS.map((opt) => {
                        const active =
                          (currentLayout.coverTitleSlipStyle ?? 'white') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!canEdit}
                            data-testid={`cover-slip-${opt.id}`}
                            onClick={() => {
                              setActiveSpreadId('cover');
                              handleLayoutPatch({
                                coverTitleSlipStyle: opt.id as CoverTitleSlipStyle,
                              });
                            }}
                            className={`inline-flex items-center gap-1.5 h-7 pl-1.5 pr-2.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                              active
                                ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-3 h-4 rounded-[2px] border shrink-0"
                              style={{
                                backgroundColor:
                                  opt.id === 'gold' ? '#F4DA6B' : '#FDFBF7',
                                borderColor:
                                  opt.id === 'gold' ? '#161412' : '#8C7B65',
                              }}
                            />
                            <span className="whitespace-nowrap">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {(
                    [
                      {
                        key: 'showCoverJunwang',
                        label: '郡望',
                        checked: currentLayout.showCoverJunwang !== false,
                      },
                      {
                        key: 'showCoverHallName',
                        label: '堂号',
                        checked: currentLayout.showCoverHallName !== false,
                      },
                    ] as const
                  ).map((item) => (
                    <div
                      key={item.key}
                      className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3"
                    >
                      <label
                        htmlFor={`fm-${item.key}`}
                        className="text-[13px] text-foreground cursor-pointer select-none"
                      >
                        {item.label}
                      </label>
                      <Switch
                        id={`fm-${item.key}`}
                        disabled={!canEdit}
                        checked={item.checked}
                        onCheckedChange={(checked) => {
                          setActiveSpreadId('cover');
                          handleLayoutPatch({ [item.key]: checked });
                        }}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* 分组 2：封二（白色 / 自定义） */}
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
                    <div
                      role="radiogroup"
                      aria-label="封二背景"
                      className="flex items-center gap-1.5"
                    >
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
                            role="radio"
                            aria-checked={active}
                            disabled={!canEdit}
                            data-testid={`fm-bg-cover_inside-${opt.id}`}
                            onClick={() => {
                              setActiveSpreadId('cover_inside_title');
                              handlePatchPageBgMode('cover_inside', opt.id);
                            }}
                            className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                      projectId={project.id}
                      pageKey="cover_inside"
                      imageUrl={defaults.customPageImages?.cover_inside}
                      disabled={!canEdit}
                      onImageChange={(u) => handlePatchPageBgImage('cover_inside', u)}
                      onFocus={() => setActiveSpreadId('cover_inside_title')}
                    />
                  )}
                </div>
              </div>

              {/* 分组 3：扉页（宫廷双龙 / 宋韵远山 / 现代素雅 / 自定义） */}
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
                    <div
                      role="radiogroup"
                      aria-label="扉页内容"
                      className="flex flex-1 flex-wrap items-center justify-end gap-1 min-w-0"
                    >
                      {TITLE_TEMPLATE_CARDS.map((card) => {
                        const active = !titleBgCustom && titleStyle === card.style;
                        return (
                          <button
                            key={card.style}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!canEdit}
                            data-testid={`title-tpl-${card.style}`}
                            onClick={() => {
                              setActiveSpreadId('cover_inside_title');
                              handleLayoutPatch(
                                {
                                  pageTemplates: {
                                    ...(currentLayout.pageTemplates ?? {}),
                                    title: card.style as BookFrontMatterStyle,
                                  },
                                  frontMatterDefaults: {
                                    ...defaults,
                                    customPageBgModes: {
                                      ...(defaults.customPageBgModes ?? {}),
                                      title_page: 'default',
                                    },
                                  },
                                },
                                0,
                              );
                            }}
                            className={`inline-flex items-center justify-center gap-1 h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                        role="radio"
                        aria-checked={titleBgCustom}
                        disabled={!canEdit}
                        data-testid="fm-bg-title_page-custom"
                        onClick={() => {
                          setActiveSpreadId('cover_inside_title');
                          handlePatchPageBgMode('title_page', 'custom');
                        }}
                        className={`inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                      projectId={project.id}
                      pageKey="title_page"
                      imageUrl={defaults.customPageImages?.title_page}
                      disabled={!canEdit}
                      onImageChange={(u) => handlePatchPageBgImage('title_page', u)}
                      onFocus={() => setActiveSpreadId('cover_inside_title')}
                    />
                  )}
                  <MiniInputRow
                    id="family-fm-title-compilation-date"
                    label="编撰日期"
                    disabled={!canEdit}
                    maxLength={40}
                    value={defaults.compilationDate ?? ''}
                    onChange={(v) => handlePatchDefaults({ compilationDate: v })}
                    onFocus={() => setActiveSpreadId('cover_inside_title')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                </div>
              </div>

              {/* 分组 4：版权页（白色 / 自定义 + 单一编者 + 小程序码开关） */}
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
                    <div
                      role="radiogroup"
                      aria-label="牌记背景"
                      className="flex items-center gap-1.5"
                    >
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
                            role="radio"
                            aria-checked={active}
                            disabled={!canEdit}
                            data-testid={`fm-bg-copyright-${opt.id}`}
                            onClick={() => {
                              setActiveSpreadId('copyright_toc');
                              handlePatchPageBgMode('copyright', opt.id);
                            }}
                            className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                      projectId={project.id}
                      pageKey="copyright"
                      imageUrl={defaults.customPageImages?.copyright}
                      disabled={!canEdit}
                      onImageChange={(u) => handlePatchPageBgImage('copyright', u)}
                      onFocus={() => setActiveSpreadId('copyright_toc')}
                    />
                  )}
                  <MiniInputRow
                    id="family-fm-cp-book-name"
                    label="谱名"
                    disabled={!canEdit}
                    maxLength={200}
                    value={displayBookName}
                    onChange={(v) => handlePatchDefaults({ bookName: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-editor"
                    label="编者"
                    disabled={!canEdit}
                    maxLength={120}
                    value={displayEditor}
                    onChange={(v) => handlePatchDefaults({ editor: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-issue-date"
                    label="出版时间"
                    placeholder="如：2020年"
                    disabled={!canEdit}
                    maxLength={60}
                    value={displayIssueDate}
                    onChange={(v) => handlePatchDefaults({ issueDate: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-book-format"
                    label="开本"
                    disabled={!canEdit}
                    maxLength={60}
                    value={displayBookFormat}
                    onChange={(v) => handlePatchDefaults({ bookFormat: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-print-sheets"
                    label="页码"
                    placeholder="如：162页"
                    disabled={!canEdit}
                    maxLength={40}
                    value={displayPrintSheets}
                    onChange={(v) => handlePatchDefaults({ printSheets: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <MiniInputRow
                    id="family-fm-print-run"
                    label="印数"
                    placeholder="如：100本"
                    disabled={!canEdit}
                    maxLength={40}
                    value={displayPrintRun}
                    onChange={(v) => handlePatchDefaults({ printRun: v })}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                    onBlur={() => layoutAutoSave.flushNow()}
                  />
                  <AssetImageUploadRow
                    projectId={project.id}
                    assetTitle="front-matter-copyright-qr"
                    label="小程序码"
                    uploadedText="已上传小程序码"
                    removeAriaLabel="移除小程序码"
                    thumbnailClassName="h-9 w-9 rounded-[4px] border border-border object-contain bg-white p-0.5 shrink-0"
                    testId="fm-copyright-qr-upload"
                    imageUrl={defaults.copyrightQrImageUrl}
                    disabled={!canEdit}
                    onImageChange={(u) => {
                      setActiveSpreadId('copyright_toc');
                      handlePatchDefaults(
                        {
                          copyrightQrImageUrl: u,
                          showCopyrightQr: Boolean(u),
                        },
                        0,
                      );
                    }}
                    onFocus={() => setActiveSpreadId('copyright_toc')}
                  />
                </div>
              </div>
              {/* 分组 5：封三（白色 / 自定义） */}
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
                    <div
                      role="radiogroup"
                      aria-label="封三背景"
                      className="flex items-center gap-1.5"
                    >
                      {(
                        [
                          { id: 'default', label: '白色' },
                          { id: 'custom', label: '自定义' },
                        ] as const
                      ).map((opt) => {
                        const active =
                          (backCoverInsideBgCustom ? 'custom' : 'default') === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!canEdit}
                            data-testid={`fm-bg-back_cover_inside-${opt.id}`}
                            onClick={() => {
                              setActiveSpreadId('back_cover_inside');
                              handlePatchPageBgMode('back_cover_inside', opt.id);
                            }}
                            className={`inline-flex items-center h-7 px-2.5 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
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
                      projectId={project.id}
                      pageKey="back_cover_inside"
                      imageUrl={defaults.customPageImages?.back_cover_inside}
                      disabled={!canEdit}
                      onImageChange={(u) =>
                        handlePatchPageBgImage('back_cover_inside', u)
                      }
                      onFocus={() => setActiveSpreadId('back_cover_inside')}
                    />
                  )}
                </div>
              </div>

              {/* 分组 6：封四（颜色 + 自定义互斥） */}
              <div
                className="space-y-1.5"
                onPointerDown={() => setActiveSpreadId('back_cover')}
              >
                <div className="px-1 text-[12px] font-medium text-muted-foreground">
                  封四
                </div>
                <div className="rounded-xl border border-border/70 bg-card divide-y divide-border/55 overflow-hidden">
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="w-[56px] shrink-0 text-[13px] text-foreground select-none">
                      颜色
                    </span>
                    <div
                      role="radiogroup"
                      aria-label="封四颜色"
                      className="flex flex-1 flex-wrap items-center justify-end gap-1"
                    >
                      {COVER_TEMPLATE_CARDS.map((card) => {
                        const active =
                          !backCoverBgCustom && coverStyle === card.style;
                        return (
                          <button
                            key={card.style}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            title={card.name}
                            disabled={!canEdit}
                            onClick={() => {
                              setActiveSpreadId('back_cover');
                              handleLayoutPatch(
                                {
                                  pageTemplates: {
                                    ...(currentLayout.pageTemplates ?? {}),
                                    cover: card.style as BookFrontMatterStyle,
                                  },
                                  frontMatterDefaults: {
                                    ...defaults,
                                    customPageBgModes: {
                                      ...(defaults.customPageBgModes ?? {}),
                                      back_cover: 'default',
                                    },
                                  },
                                },
                                0,
                              );
                            }}
                            className={`shrink-0 inline-flex items-center gap-1 h-7 pl-1 pr-1.5 rounded-md border text-[12px] transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                              active
                                ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                            }`}
                          >
                            <span
                              aria-hidden="true"
                              className="w-2.5 h-3.5 rounded-[2px] border border-black/15 shrink-0"
                              style={{ backgroundColor: card.clothBg }}
                            />
                            <span className="whitespace-nowrap">{card.name}</span>
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        role="radio"
                        aria-checked={backCoverBgCustom}
                        disabled={!canEdit}
                        data-testid="fm-bg-back_cover-custom"
                        onClick={() => {
                          setActiveSpreadId('back_cover');
                          handlePatchPageBgMode('back_cover', 'custom');
                        }}
                        className={`shrink-0 inline-flex items-center h-7 px-2 rounded-md border text-[12px] whitespace-nowrap transition-all cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 ${
                          backCoverBgCustom
                            ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                            : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                        }`}
                      >
                        自定义
                      </button>
                    </div>
                  </div>
                  {backCoverBgCustom && (
                    <CustomBgUploadRow
                      projectId={project.id}
                      pageKey="back_cover"
                      imageUrl={defaults.customPageImages?.back_cover}
                      disabled={!canEdit}
                      onImageChange={(u) => handlePatchPageBgImage('back_cover', u)}
                      onFocus={() => setActiveSpreadId('back_cover')}
                    />
                  )}
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor="fm-showBackCoverJunwang"
                      className="text-[13px] text-foreground cursor-pointer select-none"
                    >
                      郡望
                    </label>
                    <Switch
                      id="fm-showBackCoverJunwang"
                      disabled={!canEdit}
                      checked={showBackJunwang}
                      onCheckedChange={(checked) => {
                        setActiveSpreadId('back_cover');
                        handleLayoutPatch({ showBackCoverJunwang: checked });
                      }}
                    />
                  </div>
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor="fm-showBackCoverHallName"
                      className="text-[13px] text-foreground cursor-pointer select-none"
                    >
                      堂号
                    </label>
                    <Switch
                      id="fm-showBackCoverHallName"
                      disabled={!canEdit}
                      checked={showBackHallName}
                      onCheckedChange={(checked) => {
                        setActiveSpreadId('back_cover');
                        handleLayoutPatch({ showBackCoverHallName: checked });
                      }}
                    />
                  </div>
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor="fm-showBackCoverSeal"
                      className="text-[13px] text-foreground cursor-pointer select-none"
                    >
                      堂号印章
                    </label>
                    <Switch
                      id="fm-showBackCoverSeal"
                      disabled={!canEdit}
                      checked={showBackSeal}
                      onCheckedChange={(checked) => {
                        setActiveSpreadId('back_cover');
                        handleLayoutPatch({ showBackCoverSeal: checked });
                      }}
                    />
                  </div>
                  <div className="min-h-[42px] px-3.5 py-1.5 flex items-center justify-between gap-3">
                    <label
                      htmlFor="fm-showBackCoverCustodyNote"
                      className="text-[13px] text-foreground cursor-pointer select-none"
                    >
                      保管语
                    </label>
                    <Switch
                      id="fm-showBackCoverCustodyNote"
                      disabled={!canEdit}
                      checked={showBackCustody}
                      onCheckedChange={(checked) => {
                        setActiveSpreadId('back_cover');
                        handleLayoutPatch({
                          showBackCoverCustodyNote: checked,
                          ...(checked
                            ? {
                                frontMatterDefaults: {
                                  ...defaults,
                                  summary: FRONT_MATTER_CUSTODY_NOTE,
                                },
                              }
                            : {}),
                        });
                      }}
                    />
                  </div>
                  {showBackCustody && (
                    <MiniInputRow
                      id="family-fm-summary"
                      label="保管语"
                      disabled={!canEdit}
                      maxLength={120}
                      value={
                        defaults.summary !== undefined
                          ? defaults.summary
                          : FRONT_MATTER_CUSTODY_NOTE
                      }
                      onChange={(v) => handlePatchDefaults({ summary: v })}
                      onFocus={() => setActiveSpreadId('back_cover')}
                      onBlur={() => layoutAutoSave.flushNow()}
                    />
                  )}
                </div>
              </div>

            </section>
          );
        })()}

        {/* Tab 3: 体例设置（体例预设 + 样式 / 字体 / 世系 / 行传 4 组生成参数，ADR-0168） */}
        {!isInfoMode && activeTopTab === 'layout' && (
          <section
            ref={layoutSectionRef}
            role="tabpanel"
            aria-label="体例设置"
            data-testid="unified-section-layout"
          >
            <BookLayoutSettingsPanel
              embedded
              book={previewBook}
              onSelectPreset={handleSelectPreset}
              volumeNo={effectiveVolumeNo}
              onVolumeNoChange={(nextVol) =>
                handleLayoutPatch({ defaultVolumeNo: nextVol })
              }
              onSectionInteract={handleLayoutSectionInteract}
              onLayoutPatch={(patch) => {
                const { startPageNo, ...rest } = patch;
                handleLayoutPatch({
                  ...rest,
                  ...(startPageNo !== undefined
                    ? { defaultStartPageNo: startPageNo }
                    : {}),
                });
              }}
              onIndexInteract={() => setActiveSpreadId('copyright_toc')}
              disabled={!canEdit}
            />
          </section>
        )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 中间可拖动分隔条与右栏实时范例预览（仅封面扉页与体例设置展示，信息设置居中单栏） */}
      {showPreviewStage && (
        <>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整设置与范例宽度比例"
        aria-valuenow={Math.round(splitPercent)}
        aria-valuemin={MIN_SPLIT_PERCENT}
        aria-valuemax={MAX_SPLIT_PERCENT}
        tabIndex={0}
        title="拖动调整宽度，双击恢复五五开"
        data-testid="unified-split-handle"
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

      {/* 右栏：纯净实时「范例」双页画布（无顶栏页面文字、无底部说明，随左侧联动并支持左右翻页） */}
      <main
        aria-label="实时范例预览"
        data-testid="unified-preview-stage"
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
            leftTestId="unified-preview-prev"
            rightTestId="unified-preview-next"
            arrowPlacement="stage"
            iconSize={18}
          >

          {singleCoverPage ? (
            <div
              data-testid="unified-preview-front-matter"
              className="inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden shadow-[0_8px_28px_rgba(15,23,42,0.16)]"
            >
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
              <div
                data-testid="unified-preview-front-matter"
                className="inline-flex items-center justify-center border-2 border-[#262626] dark:border-border bg-white overflow-hidden shadow-[0_8px_28px_rgba(15,23,42,0.16)]"
              >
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
        </>
      )}

      {!isInfoMode && canEdit && (
        <AssetEditorModal
          open={editFamilyInfoOpen}
          mode="edit"
          kind="project"
          initialValue={{
            id: project.id,
            name: project.name,
            description: project.description ?? '',
            surname: project.surname ?? '',
            ancestor: project.ancestor ?? '',
            junwang: project.junwang ?? '',
            hallName: project.hallName ?? '',
            originText: project.originText ?? '',
            status: project.status,
            projectLevel: project.projectLevel,
          }}
          submitting={savingFamilyModal}
          error={familyModalError}
          onClose={() => {
            if (!savingFamilyModal) setEditFamilyInfoOpen(false);
          }}
          onSubmit={(values) => void handleFamilyModalSubmit(values)}
        />
      )}
    </div>
  );
};

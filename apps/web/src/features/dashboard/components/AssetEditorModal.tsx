import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import {
  DEFAULT_FAMILY_LAYOUT,
  type BookFrontMatterStyle,
  type PartialFamilyLayoutConfigInput,
} from '@yunpu/shared';
import { type AssetColorTheme } from '../../../types';
import { ASSET_COLOR_PALETTES } from '../projectView';
import { usePreferencesStore } from '../../../store/usePreferencesStore';
import { FamilyIcon } from '@/components/common/FamilyIcon';
import { AppColoredIcon } from '../../../components/common/YunpuIcons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  formatGenealogyPlace,
  parsePlaceText,
  type GenealogyPlace,
} from '../../place-input';
import {
  BOOK_STYLE_PRESETS,
  type BookStylePreset,
} from '../../books/domain/bookLayoutPresets';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TEMPLATE_PALETTES,
  normalizeCoverStyle,
  normalizeTitleStyle,
  type CoverPatternId,
} from '../../books/domain/bookCover';
import { FRONT_MATTER_CUSTODY_NOTE } from '../../books/domain/bookFrontMatter';
import {
  CoverTemplateSelector,
  TitleTemplateSelector,
} from '../../books/components/FrontMatterTemplateSelectors';
import { StylePresetCardGrid } from '../../books/components/StylePresetCardGrid';
import type { ProjectStatus } from '../api';
import {
  FamilyProfileFields,
  validateFamilyProfile,
  type FamilyFieldErrors,
  type FamilyProfileFormValues,
} from '../../project/components/FamilyProfileFields';

export interface AssetEditorSubmitValues {
  name: string;
  description: string;
  colorTheme?: AssetColorTheme;
  status: ProjectStatus;
  surname?: string;
  ancestor?: string;
  junwang?: string;
  hallName?: string;
  originText?: string;
  projectLevel?: number;
  initialLayoutConfig?: PartialFamilyLayoutConfigInput;
}

export interface AssetEditorModalProps {
  open: boolean;
  mode: 'create' | 'edit';
  kind: 'project' | 'app';
  initialValue?: {
    id?: string;
    name: string;
    description?: string;
    colorTheme?: AssetColorTheme;
    iconKey?: string | null;
    surname?: string;
    ancestor?: string;
    originText?: string;
    junwang?: string;
    hallName?: string;
    status?: ProjectStatus;
    projectLevel?: number;
  };
  /** 提交进行中：禁用提交按钮（由接入方驱动 API 请求）。 */
  submitting?: boolean;
  /** 提交失败的错误回显（如 409 冲突）。 */
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: AssetEditorSubmitValues) => void;
}

type CreateWizardStep = 1 | 2 | 3;

type DetailTabId = 'general' | 'front_matter' | 'lineage_tree' | 'lineage_table';

const WIZARD_STEPS: readonly { step: CreateWizardStep; label: string }[] = [
  { step: 1, label: '家族信息' },
  { step: 2, label: '体例模板' },
  { step: 3, label: '详细参数设置' },
];

const DETAIL_TABS: readonly { id: DetailTabId; label: string }[] = [
  { id: 'general', label: '通用' },
  { id: 'front_matter', label: '封面扉页' },
  { id: 'lineage_tree', label: '谱系图' },
  { id: 'lineage_table', label: '谱系录' },
];

export const AssetEditorModal: React.FC<AssetEditorModalProps> = ({
  open,
  mode,
  kind,
  initialValue,
  submitting = false,
  error = null,
  onClose,
  onSubmit,
}) => {
  const isDarkMode = usePreferencesStore((s) => s.isDarkMode);

  // App modal state
  const [appName, setAppName] = useState('');
  const [appDescription, setAppDescription] = useState('');
  const [appColorTheme, setAppColorTheme] = useState<AssetColorTheme>('indigo');
  const [appError, setAppError] = useState<string | null>(null);

  // Family project form state
  const [familyName, setFamilyName] = useState('');
  const [familySurname, setFamilySurname] = useState('');
  const [ancestor, setAncestor] = useState('');
  const [junwang, setJunwang] = useState('');
  const [hallName, setHallName] = useState('');
  const [regionPlace, setRegionPlace] = useState<GenealogyPlace | null>(null);
  const [description, setDescription] = useState('');

  // ADR-0155: 1+2 progressive onboarding wizard state (only active when kind === 'project' && mode === 'create')
  const [wizardStep, setWizardStep] = useState<CreateWizardStep>(1);
  const [coverStyle, setCoverStyle] = useState<BookFrontMatterStyle>(
    normalizeCoverStyle(undefined),
  );
  const [titleStyle, setTitleStyle] = useState<BookFrontMatterStyle>(
    normalizeTitleStyle(undefined),
  );
  const [selectedPresetId, setSelectedPresetId] = useState<string>('modern_double');
  const [coverPattern, setCoverPattern] = useState<CoverPatternId>('none');
  const [detailTab, setDetailTab] = useState<DetailTabId>('general');
  const [showBackCoverCustodyNote, setShowBackCoverCustodyNote] = useState(true);
  const [paperSizeOverride, setPaperSizeOverride] = useState<string | undefined>(undefined);
  const [openDirectionOverride, setOpenDirectionOverride] = useState<string | undefined>(undefined);
  const [lineageTreeStyleOverride, setLineageTreeStyleOverride] = useState<string | undefined>(undefined);
  const [lineageTreeGenerationsOverride, setLineageTreeGenerationsOverride] = useState<number | undefined>(undefined);
  const [showTreeSpouseOverride, setShowTreeSpouseOverride] = useState<boolean | undefined>(undefined);
  const [showBiographyOverride, setShowBiographyOverride] = useState<boolean | undefined>(undefined);
  const [showIndexTableOverride, setShowIndexTableOverride] = useState<boolean | undefined>(undefined);
  const [customizedVisuals, setCustomizedVisuals] = useState(false);

  const [errors, setErrors] = useState<FamilyFieldErrors>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setAppError(null);
    setWizardStep(1);
    setCoverStyle(normalizeCoverStyle(undefined));
    setTitleStyle(normalizeTitleStyle(undefined));
    setSelectedPresetId('modern_double');
    setCoverPattern('none');
    setDetailTab('general');
    setShowBackCoverCustodyNote(true);
    setPaperSizeOverride(undefined);
    setOpenDirectionOverride(undefined);
    setLineageTreeStyleOverride(undefined);
    setLineageTreeGenerationsOverride(undefined);
    setShowTreeSpouseOverride(undefined);
    setShowBiographyOverride(undefined);
    setShowIndexTableOverride(undefined);
    setCustomizedVisuals(false);

    if (kind === 'app') {
      setAppName(initialValue?.name ?? '');
      setAppDescription(initialValue?.description ?? '');
      setAppColorTheme(initialValue?.colorTheme ?? 'indigo');
      return;
    }

    if (initialValue) {
      setFamilyName(initialValue.name || '');
      setFamilySurname(initialValue.surname || '');
      setAncestor(initialValue.ancestor || '');
      setJunwang(initialValue.junwang || '');
      setHallName(initialValue.hallName || '');
      setRegionPlace(parsePlaceText(initialValue.originText));
      setDescription(initialValue.description || '');
    } else {
      setFamilyName('');
      setFamilySurname('');
      setAncestor('');
      setJunwang('');
      setHallName('');
      setRegionPlace(null);
      setDescription('');
    }
  }, [open, initialValue, kind]);

  // Compact modal for App creation/editing
  if (kind === 'app') {
    const title = mode === 'create' ? '新建应用' : '编辑应用信息';
    const handleAppSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!appName.trim()) {
        setAppError('请输入应用名称');
        return;
      }
      onSubmit({
        name: appName.trim(),
        description: appDescription.trim(),
        colorTheme: appColorTheme,
        status: 'planning',
      });
    };

    return (
      <ModalShell
        open={open}
        onClose={onClose}
        size="sm"
        zIndexClass="z-[95]"
        ariaLabel={title}
      >
        <ModalHeader
          title={title}
          icon={<AppColoredIcon colorTheme={appColorTheme} className="w-5 h-5" />}
          onClose={onClose}
        />
        <form onSubmit={handleAppSubmit} className="flex flex-col flex-1 min-h-0">
          <ModalBody className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="asset-editor-name">应用名称</Label>
              <Input
                id="asset-editor-name"
                value={appName}
                onChange={(e) => {
                  setAppName(e.target.value);
                  if (appError) setAppError(null);
                }}
                autoFocus
                required
              />
              {appError && (
                <p className="text-[12px] text-destructive">{appError}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="asset-editor-desc">简介（可选）</Label>
              <Input
                id="asset-editor-desc"
                value={appDescription}
                onChange={(e) => setAppDescription(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label>图标配色</Label>
              <div className="flex items-center gap-2">
                {(Object.keys(ASSET_COLOR_PALETTES) as AssetColorTheme[]).map(
                  (key) => {
                    const p = ASSET_COLOR_PALETTES[key];
                    const selected = appColorTheme === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setAppColorTheme(key)}
                        title={p.label}
                        className={`w-9 h-9 rounded-lg flex items-center justify-center border-2 transition-all cursor-pointer ${
                          selected
                            ? 'border-primary scale-105'
                            : 'border-transparent hover:border-border'
                        }`}
                        style={{
                          backgroundColor: isDarkMode ? p.darkTileBg : p.tileBg,
                        }}
                      >
                        <AppColoredIcon colorTheme={key} className="w-4 h-4" />
                      </button>
                    );
                  },
                )}
              </div>
            </div>
          </ModalBody>
          <ModalFooter>
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              取消
            </Button>
            <Button type="submit" size="sm" disabled={!appName.trim()}>
              {mode === 'create' ? '立即创建' : '保存更改'}
            </Button>
          </ModalFooter>
        </form>
      </ModalShell>
    );
  }

  const isCreateWizard = mode === 'create';
  const modalTitle = isCreateWizard ? '新建家族' : '编辑家族';

  const validateStep1 = (): boolean => {
    const nextErrors = validateFamilyProfile({
      familyName,
      familySurname,
      ancestor,
    });
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return false;
    }
    setErrors({});
    return true;
  };

  const composeCreateLayoutConfig = (): PartialFamilyLayoutConfigInput => {
    const preset: BookStylePreset | undefined = BOOK_STYLE_PRESETS.find(
      (p) => p.id === selectedPresetId,
    );
    const isModern = selectedPresetId === 'modern_double';
    return {
      ...DEFAULT_FAMILY_LAYOUT,
      ...(preset?.layoutPatch ?? {}),
      ...(paperSizeOverride ? { paperSize: paperSizeOverride as PartialFamilyLayoutConfigInput['paperSize'] } : {}),
      ...(openDirectionOverride ? { openDirection: openDirectionOverride as PartialFamilyLayoutConfigInput['openDirection'] } : {}),
      ...(lineageTreeStyleOverride ? { lineageTreeStyle: lineageTreeStyleOverride as PartialFamilyLayoutConfigInput['lineageTreeStyle'] } : {}),
      ...(lineageTreeGenerationsOverride !== undefined ? { lineageTreeGenerations: lineageTreeGenerationsOverride } : {}),
      ...(showTreeSpouseOverride !== undefined ? { showTreeSpouse: showTreeSpouseOverride } : {}),
      ...(showBiographyOverride !== undefined ? { showBiography: showBiographyOverride } : {}),
      ...(showIndexTableOverride !== undefined ? { showIndexTable: showIndexTableOverride } : {}),
      coverPattern,
      showBackCoverCustodyNote,
      pageTemplates: {
        cover: coverStyle,
        title: titleStyle,
      },
      frontMatterDefaults: {
        ...(DEFAULT_FAMILY_LAYOUT.frontMatterDefaults ?? {}),
        ...(isModern || showBackCoverCustodyNote
          ? { summary: FRONT_MATTER_CUSTODY_NOTE }
          : {}),
      },
    };
  };

  const buildInitialLayoutConfig = ():
    | PartialFamilyLayoutConfigInput
    | undefined => {
    if (!isCreateWizard) return undefined;
    return composeCreateLayoutConfig();
  };

  const submitFamily = (forceIncludeCustomLayout: boolean) => {
    if (!validateStep1()) {
      setWizardStep(1);
      return;
    }
    const initialLayoutConfig: PartialFamilyLayoutConfigInput | undefined =
      isCreateWizard && (forceIncludeCustomLayout || customizedVisuals || selectedPresetId === 'modern_double')
        ? composeCreateLayoutConfig()
        : buildInitialLayoutConfig();

    onSubmit({
      name: familyName.trim(),
      description: description.trim(),
      surname: familySurname.trim() || undefined,
      ancestor: ancestor.trim() || undefined,
      junwang: junwang.trim() || undefined,
      hallName: hallName.trim() || undefined,
      originText: formatGenealogyPlace(regionPlace).trim() || undefined,
      status: initialValue?.status ?? 'planning',
      projectLevel: initialValue?.projectLevel ?? 1,
      ...(initialLayoutConfig ? { initialLayoutConfig } : {}),
    });
  };

  const handleFamilySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitFamily(wizardStep > 1);
  };

  const handleFieldsChange = (patch: Partial<FamilyProfileFormValues>) => {
    if (patch.familyName !== undefined) setFamilyName(patch.familyName);
    if (patch.familySurname !== undefined) setFamilySurname(patch.familySurname);
    if (patch.ancestor !== undefined) setAncestor(patch.ancestor);
    if (patch.junwang !== undefined) setJunwang(patch.junwang);
    if (patch.hallName !== undefined) setHallName(patch.hallName);
    if (patch.regionPlace !== undefined) setRegionPlace(patch.regionPlace);
    if (patch.description !== undefined) setDescription(patch.description);
  };

  const activeCoverPalette =
    COVER_TEMPLATE_PALETTES.find((p) => p.style === coverStyle) ??
    COVER_TEMPLATE_PALETTES[0];

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="lg"
      zIndexClass="z-[95]"
      closeOnBackdrop={!submitting}
      closeOnEsc={!submitting}
      ariaLabelledBy="family-project-modal-title"
    >
      <ModalHeader
        title={modalTitle}
        titleId="family-project-modal-title"
        icon={
          <FamilyIcon
            project={{
              id: initialValue?.id,
              name: familyName || initialValue?.name,
              surname: familySurname || initialValue?.surname,
              hallName: hallName || initialValue?.hallName,
              junwang: junwang || initialValue?.junwang,
              ancestor: ancestor || initialValue?.ancestor,
              defaultLayoutConfig: { publishingMeta: { pageTemplates: { cover: coverStyle } } },
            }}
            size="sm"
          />
        }
        onClose={() => {
          if (!submitting) onClose();
        }}
        closeDisabled={submitting}
      />

      {/* ADR-0155: 仅进入第 2/3 步时展示轻量步骤指示条，首屏保持零干扰极简体验 */}
      {isCreateWizard && wizardStep > 1 && (
        <div
          aria-label="新建家族步骤"
          className="flex items-center gap-2 border-b border-border/60 bg-muted/40 px-5 py-2.5 text-[12px]"
        >
          {WIZARD_STEPS.map((item, idx) => {
            const isCurrent = wizardStep === item.step;
            const isDone = wizardStep > item.step;
            return (
              <React.Fragment key={item.step}>
                <button
                  type="button"
                  disabled={submitting || (item.step > 1 && !familyName.trim())}
                  onClick={() => {
                    if (item.step === 1 || validateStep1()) {
                      setWizardStep(item.step);
                    }
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium transition-colors cursor-pointer ${
                    isCurrent
                      ? 'bg-primary/12 text-primary'
                      : isDone
                        ? 'text-foreground hover:bg-accent'
                        : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-full text-[11px] ${
                      isCurrent
                        ? 'bg-primary text-primary-foreground'
                        : isDone
                          ? 'bg-primary/20 text-primary'
                          : 'bg-muted text-muted-foreground'
                    }`}
                  >
                    {isDone ? <Check className="h-2.5 w-2.5" /> : item.step}
                  </span>
                  <span>{item.label}</span>
                </button>
                {idx < WIZARD_STEPS.length - 1 && (
                  <span className="text-muted-foreground/50">/</span>
                )}
              </React.Fragment>
            );
          })}
        </div>
      )}

      <form
        id="createFamilyForm"
        onSubmit={handleFamilySubmit}
        noValidate
        className="flex flex-col flex-1 min-h-0"
      >
        <ModalBody className="space-y-4">
          {wizardStep === 1 && (
            <FamilyProfileFields
              values={{
                familyName,
                familySurname,
                ancestor,
                junwang,
                hallName,
                regionPlace,
                description,
              }}
              errors={errors}
              onChange={handleFieldsChange}
              onClearError={(field) =>
                setErrors((prev) => ({ ...prev, [field]: undefined }))
              }
              disabled={submitting}
              autoFocusName
            />
          )}

          {isCreateWizard && wizardStep === 2 && (
            <div
              data-testid="create-family-step-layout"
              className="space-y-3"
            >
              <div className="flex items-center justify-between">
                <div className="text-[13px] font-medium text-muted-foreground">
                  确认体例模板（默认现代，后续可在家族管理中随时切换）
                </div>
                <span className="text-[12px] text-muted-foreground tabular-nums">
                  {BOOK_STYLE_PRESETS.length}/{BOOK_STYLE_PRESETS.length}
                </span>
              </div>
              <StylePresetCardGrid
                presets={BOOK_STYLE_PRESETS}
                selectedId={selectedPresetId}
                testIdPrefix="create-family-preset"
                onSelect={(preset) => {
                  setSelectedPresetId(preset.id);
                  setShowBackCoverCustodyNote(preset.id === 'modern_double');
                  setPaperSizeOverride(undefined);
                  setOpenDirectionOverride(undefined);
                  setLineageTreeStyleOverride(undefined);
                  setLineageTreeGenerationsOverride(undefined);
                  setShowTreeSpouseOverride(undefined);
                  setShowBiographyOverride(undefined);
                  setShowIndexTableOverride(undefined);
                  setCustomizedVisuals(true);
                }}
              />
            </div>
          )}

          {isCreateWizard && wizardStep === 3 && (
            <div
              data-testid="create-family-step-detail"
              className="space-y-4"
            >
              <div
                role="tablist"
                aria-label="详细参数设置分组"
                className="flex items-center gap-1 rounded-lg border border-border/70 bg-muted/40 p-1"
              >
                {DETAIL_TABS.map((tab) => {
                  const active = detailTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`create-family-detail-tab-${tab.id}`}
                      onClick={() => setDetailTab(tab.id)}
                      className={`flex-1 rounded-md px-2.5 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-background text-foreground shadow-sm'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {detailTab === 'general' && (() => {
                const preset = BOOK_STYLE_PRESETS.find((p) => p.id === selectedPresetId);
                const effPaper = paperSizeOverride ?? preset?.layoutPatch.paperSize ?? 'd16_210x285';
                const effOpen = openDirectionOverride ?? preset?.layoutPatch.openDirection ?? 'left';
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border/70 bg-card p-3.5">
                    <label className="space-y-1.5">
                      <span className="block text-[12px] text-muted-foreground">纸张开本</span>
                      <select
                        value={effPaper}
                        onChange={(e) => {
                          setPaperSizeOverride(e.target.value);
                          setCustomizedVisuals(true);
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground"
                      >
                        <option value="d16_210x285">大度16开 (210×285mm)</option>
                        <option value="k16_185x260">正度16开 (185×260mm)</option>
                        <option value="thread_185x290">标准线装 (185×290mm)</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[12px] text-muted-foreground">翻页方向</span>
                      <select
                        value={effOpen}
                        onChange={(e) => {
                          setOpenDirectionOverride(e.target.value);
                          setCustomizedVisuals(true);
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground"
                      >
                        <option value="left">左翻（现代横排）</option>
                        <option value="right">右翻（传统竖排）</option>
                      </select>
                    </label>
                  </div>
                );
              })()}

              {detailTab === 'front_matter' && (
                <div className="grid grid-cols-1 md:grid-cols-[1fr_168px] gap-4 items-start">
                  <div className="space-y-3.5">
                    <div className="space-y-1.5">
                      <div className="text-[12px] font-medium text-muted-foreground">
                        封面颜色
                      </div>
                      <CoverTemplateSelector
                        activeStyle={coverStyle}
                        onSelectStyle={(style) => {
                          setCoverStyle(style);
                          setCustomizedVisuals(true);
                        }}
                        compact
                      />
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[12px] font-medium text-muted-foreground">
                        封面暗纹
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {COVER_PATTERN_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setCoverPattern(opt.id);
                              setCustomizedVisuals(true);
                            }}
                            className={`h-8 rounded-lg border text-[12px] transition-colors cursor-pointer ${
                              coverPattern === opt.id
                                ? 'border-primary bg-primary/[0.08] text-primary font-medium'
                                : 'border-border/75 bg-background text-foreground hover:border-primary/40'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="text-[12px] font-medium text-muted-foreground">
                        扉页模板
                      </div>
                      <TitleTemplateSelector
                        activeStyle={titleStyle}
                        onSelectStyle={(style) => {
                          setTitleStyle(style);
                          setCustomizedVisuals(true);
                        }}
                        compact
                      />
                    </div>
                  </div>
                  <div className="flex flex-col items-center gap-2">
                    <div
                      className="w-[144px] aspect-[518/728] rounded-md p-3 flex flex-col justify-between relative overflow-hidden border border-border/50"
                      style={{
                        backgroundColor: activeCoverPalette.clothBg,
                        color: activeCoverPalette.threadColor,
                      }}
                    >
                      <div className="flex justify-end">
                        <div
                          className="rounded-sm px-2 py-2.5 text-center leading-tight font-serif border"
                          style={{
                            backgroundColor: activeCoverPalette.slipBg,
                            borderColor: activeCoverPalette.slipBorder,
                            color: activeCoverPalette.slipText,
                            writingMode: 'vertical-rl',
                          }}
                        >
                          <span className="text-[14px] font-semibold tracking-widest">
                            {familyName.trim() || '家族宗谱'}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-end justify-between text-[10px] opacity-85">
                        <span>{junwang.trim() || ''}</span>
                        {hallName.trim() && (
                          <span
                            className="px-1 py-0.5 rounded-[2px] text-[10px] font-medium"
                            style={{ backgroundColor: '#b91c1c', color: '#fff8ef' }}
                          >
                            {hallName.trim()}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[12px] text-muted-foreground">
                      {activeCoverPalette.name}
                    </span>
                  </div>
                </div>
              )}

              {detailTab === 'lineage_tree' && (() => {
                const preset = BOOK_STYLE_PRESETS.find((p) => p.id === selectedPresetId);
                const effDir = lineageTreeStyleOverride ?? preset?.layoutPatch.lineageTreeStyle ?? 'horizontal';
                const effGen = lineageTreeGenerationsOverride ?? preset?.layoutPatch.lineageTreeGenerations ?? 5;
                const effSpouse = showTreeSpouseOverride ?? preset?.layoutPatch.showTreeSpouse ?? false;
                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-border/70 bg-card p-3.5">
                    <label className="space-y-1.5">
                      <span className="block text-[12px] text-muted-foreground">吊线图方向</span>
                      <select
                        value={effDir}
                        onChange={(e) => {
                          setLineageTreeStyleOverride(e.target.value);
                          setCustomizedVisuals(true);
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground"
                      >
                        <option value="horizontal">横排</option>
                        <option value="vertical">竖排</option>
                      </select>
                    </label>
                    <label className="space-y-1.5">
                      <span className="block text-[12px] text-muted-foreground">每屏代数</span>
                      <select
                        value={effGen}
                        onChange={(e) => {
                          setLineageTreeGenerationsOverride(Number(e.target.value));
                          setCustomizedVisuals(true);
                        }}
                        className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground"
                      >
                        {[5, 6, 7, 8, 9, 10].map((g) => (
                          <option key={g} value={g}>{g} 世</option>
                        ))}
                      </select>
                    </label>
                    <label className="flex items-center justify-between gap-2 sm:col-span-2 pt-1 text-[13px] text-foreground cursor-pointer">
                      <span>吊线图显示配偶</span>
                      <input
                        type="checkbox"
                        checked={effSpouse}
                        onChange={(e) => {
                          setShowTreeSpouseOverride(e.target.checked);
                          setCustomizedVisuals(true);
                        }}
                        className="h-4 w-4 accent-primary"
                      />
                    </label>
                  </div>
                );
              })()}

              {detailTab === 'lineage_table' && (() => {
                const preset = BOOK_STYLE_PRESETS.find((p) => p.id === selectedPresetId);
                const effBio = showBiographyOverride ?? preset?.layoutPatch.showBiography ?? true;
                const effIndex = showIndexTableOverride ?? preset?.layoutPatch.showIndexTable ?? true;
                return (
                  <div className="space-y-3 rounded-xl border border-border/70 bg-card p-3.5">
                    <label className="flex items-center justify-between gap-2 text-[13px] text-foreground cursor-pointer">
                      <span>显示族丁生平传记</span>
                      <input
                        type="checkbox"
                        checked={effBio}
                        onChange={(e) => {
                          setShowBiographyOverride(e.target.checked);
                          setCustomizedVisuals(true);
                        }}
                        className="h-4 w-4 accent-primary"
                      />
                    </label>
                    <label className="flex items-center justify-between gap-2 text-[13px] text-foreground cursor-pointer">
                      <span>显示族丁检索表</span>
                      <input
                        type="checkbox"
                        checked={effIndex}
                        onChange={(e) => {
                          setShowIndexTableOverride(e.target.checked);
                          setCustomizedVisuals(true);
                        }}
                        className="h-4 w-4 accent-primary"
                      />
                    </label>
                  </div>
                );
              })()}
            </div>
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
          <div>
            {isCreateWizard && wizardStep > 1 ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setWizardStep((prev) =>
                    prev === 3 ? 2 : 1,
                  )
                }
                disabled={submitting}
                className="yp-touch-target gap-1.5"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>上一步</span>
              </Button>
            ) : (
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
            )}
          </div>

          <div className="flex items-center gap-2">
            {isCreateWizard && wizardStep === 1 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  data-testid="create-family-customize-btn"
                  onClick={() => {
                    if (validateStep1()) {
                      setWizardStep(2);
                    }
                  }}
                  className="yp-touch-target gap-1.5"
                >
                  <span>下一步：选体例</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting}
                  data-testid="create-family-direct-submit-btn"
                  className="yp-touch-target"
                >
                  {submitting ? '创建中…' : '直接创建'}
                </Button>
              </>
            )}

            {isCreateWizard && wizardStep === 2 && (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={submitting}
                  onClick={() => setWizardStep(3)}
                  className="yp-touch-target gap-1.5"
                >
                  <span>详细参数设置</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitting}
                  className="yp-touch-target"
                >
                  {submitting ? '创建中…' : '完成创建'}
                </Button>
              </>
            )}

            {isCreateWizard && wizardStep === 3 && (
              <Button
                type="submit"
                size="sm"
                disabled={submitting}
                className="yp-touch-target"
              >
                {submitting ? '创建中…' : '完成创建'}
              </Button>
            )}

            {!isCreateWizard && (
              <Button
                type="submit"
                size="sm"
                disabled={submitting}
                className="yp-touch-target"
              >
                {submitting ? '保存中…' : '确认'}
              </Button>
            )}
          </div>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};

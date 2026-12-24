import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  X,
} from 'lucide-react';
import type { BookBindingStyle, BookLineageStyle } from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ModalShell } from '@/components/ui/modal';
import { cn } from '@/lib/utils';
import { CompiledPageRenderer } from '../../books/components/CompiledPageRenderer';
import { FrontMatterPage } from '../../books/components/FrontMatterPage';
import {
  COVER_PATTERN_OPTIONS,
  COVER_TEMPLATE_PALETTES,
  COVER_TITLE_SLIP_OPTIONS,
  getCoverPatternCssUrl,
} from '../../books/domain/bookCover';
import { buildFrontMatterPages } from '../../books/domain/bookFrontMatter';
import { buildLiveLayoutPreviewPages } from '../../books/domain/bookLayoutPreviewData';
import { resolvePaperDimensionsMm } from '../../books/domain/bookTypesettingSpec';
import {
  buildWizardPreviewModel,
  buildWizardRecapSummary,
  CREATE_FAMILY_STEPS,
  createInitialWizardState,
  defaultPreviewTabForStep,
  selectWizardBindingStyle,
  selectWizardCoverStyle,
  selectWizardLineageStyle,
  toCreateFamilySubmitValues,
  validateWizardNameStep,
  type CreateFamilyPreviewTab,
  type CreateFamilyStepId,
  type CreateFamilyWizardFieldErrors,
  type CreateFamilyWizardState,
  type CreateFamilyWizardSubmitValues,
} from '../domain/createFamilyWizard';

export interface CreateFamilyWizardModalProps {
  open: boolean;
  submitting?: boolean;
  error?: string | null;
  onClose: () => void;
  onSubmit: (values: CreateFamilyWizardSubmitValues) => void;
}

const COVER_BASE_WIDTH = 518;
const MAX_STAGE_COVER_WIDTH = 328;
const MAX_STAGE_COVER_HEIGHT = 480;

const INTERIOR_BASE_WIDTH = 420;
const STAGE_INTERIOR_WIDTH = 312;

const BINDING_CHOICES: ReadonlyArray<{
  id: BookBindingStyle;
  label: string;
  spec: string;
}> = [
  { id: 'thread', label: '古籍线装', spec: '185×290mm' },
  { id: 'hardcover', label: '硬壳精装', spec: '210×285mm' },
];

const LINEAGE_STYLE_CHOICES: ReadonlyArray<{
  id: BookLineageStyle;
  label: string;
  tag: string;
}> = [
  { id: 'euler', label: '欧式', tag: '五世提行' },
  { id: 'su', label: '苏式', tag: '垂丝横列' },
  { id: 'modern_double', label: '现代', tag: '横排书籍' },
];

/** 极简装订工艺线框图符 */
const BindingGlyph: React.FC<{ style: BookBindingStyle; active: boolean }> = ({
  style,
  active,
}) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 28 34"
    className={cn(
      'h-8 w-7 shrink-0 transition-colors',
      active ? 'text-primary' : 'text-muted-foreground',
    )}
    fill="none"
  >
    <rect
      x="2"
      y="2"
      width="24"
      height="30"
      rx={style === 'hardcover' ? '3' : '1.5'}
      stroke="currentColor"
      strokeWidth="1.5"
    />
    {style === 'thread' ? (
      <>
        <line x1="21.5" y1="2.5" x2="21.5" y2="31.5" stroke="currentColor" strokeWidth="1" />
        <line x1="21.5" y1="8" x2="25.5" y2="8" stroke="currentColor" strokeWidth="1" />
        <line x1="21.5" y1="14" x2="25.5" y2="14" stroke="currentColor" strokeWidth="1" />
        <line x1="21.5" y1="20" x2="25.5" y2="20" stroke="currentColor" strokeWidth="1" />
        <line x1="21.5" y1="26" x2="25.5" y2="26" stroke="currentColor" strokeWidth="1" />
        <rect x="6" y="6" width="5.5" height="14" rx="0.5" stroke="currentColor" strokeWidth="1.2" />
      </>
    ) : (
      <>
        <line x1="6.5" y1="2.5" x2="6.5" y2="31.5" stroke="currentColor" strokeWidth="1.2" />
        <rect x="11" y="7" width="10" height="5" rx="1" stroke="currentColor" strokeWidth="1.2" />
        <line x1="12" y1="18" x2="20" y2="18" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="14" y1="22" x2="18" y2="22" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </>
    )}
  </svg>
);

/** 极简版式体例示意图符（欧式 / 苏式 / 现代） */
const LayoutStyleGlyph: React.FC<{
  style: BookLineageStyle;
  active: boolean;
}> = ({ style, active }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 40 32"
    className={cn(
      'h-8 w-10 shrink-0 transition-colors',
      active ? 'text-primary' : 'text-muted-foreground',
    )}
    fill="none"
  >
    <rect
      x="1.5"
      y="1.5"
      width="37"
      height="29"
      rx="3"
      stroke="currentColor"
      strokeWidth="1.4"
    />
    {style === 'euler' ? (
      <>
        <line x1="1.5" y1="8" x2="38.5" y2="8" stroke="currentColor" strokeWidth="1" />
        <line x1="1.5" y1="14.5" x2="38.5" y2="14.5" stroke="currentColor" strokeWidth="1" />
        <line x1="1.5" y1="21" x2="38.5" y2="21" stroke="currentColor" strokeWidth="1" />
        <line x1="30" y1="8" x2="30" y2="29.5" stroke="currentColor" strokeWidth="1" />
        <line x1="20" y1="8" x2="20" y2="29.5" stroke="currentColor" strokeWidth="1" />
        <line x1="10" y1="14.5" x2="10" y2="29.5" stroke="currentColor" strokeWidth="1" />
      </>
    ) : style === 'su' ? (
      <>
        <circle cx="20" cy="7.5" r="2" fill="currentColor" />
        <line x1="20" y1="9.5" x2="20" y2="14" stroke="currentColor" strokeWidth="1.2" />
        <line x1="10" y1="14" x2="30" y2="14" stroke="currentColor" strokeWidth="1.2" />
        <line x1="10" y1="14" x2="10" y2="20" stroke="currentColor" strokeWidth="1.2" />
        <line x1="20" y1="14" x2="20" y2="20" stroke="currentColor" strokeWidth="1.2" />
        <line x1="30" y1="14" x2="30" y2="20" stroke="currentColor" strokeWidth="1.2" />
        <rect x="7.5" y="20" width="5" height="6" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
        <rect x="17.5" y="20" width="5" height="6" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
        <rect x="27.5" y="20" width="5" height="6" rx="0.8" stroke="currentColor" strokeWidth="1.1" />
      </>
    ) : (
      <>
        <line x1="6" y1="8" x2="22" y2="8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <line x1="6" y1="13.5" x2="34" y2="13.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="6" y1="18.5" x2="34" y2="18.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
        <line x1="6" y1="23.5" x2="28" y2="23.5" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
      </>
    )}
  </svg>
);

/**
 * 新建家族左右分栏三步向导弹窗（ADR-0183）：
 * - 参考 NocoDB 三步创建应用（封面 → 版式 → 名称）；
 * - 左侧固定配置栏（步骤条、短标题、Recap Chip、当前步配置、粘性底栏），右侧同源实时预览舞台。
 */
export const CreateFamilyWizardModal: React.FC<CreateFamilyWizardModalProps> = ({
  open,
  submitting = false,
  error = null,
  onClose,
  onSubmit,
}) => {
  const [step, setStep] = useState<CreateFamilyStepId>('cover');
  const [previewTab, setPreviewTab] = useState<CreateFamilyPreviewTab>('cover');
  const [interiorPageTab, setInteriorPageTab] = useState<'tree' | 'table'>('tree');
  const [state, setState] = useState<CreateFamilyWizardState>(
    createInitialWizardState,
  );
  const [fieldErrors, setFieldErrors] = useState<CreateFamilyWizardFieldErrors>({});

  useEffect(() => {
    if (!open) return;
    setStep('cover');
    setPreviewTab('cover');
    setInteriorPageTab('tree');
    setState(createInitialWizardState());
    setFieldErrors({});
  }, [open]);

  const currentStepMeta = useMemo(
    () => CREATE_FAMILY_STEPS.find((item) => item.id === step) ?? CREATE_FAMILY_STEPS[0],
    [step],
  );

  const currentStepIndex = currentStepMeta.index;

  const { previewBook, previewLayout, resolvedHall } = useMemo(
    () => buildWizardPreviewModel(state),
    [state],
  );

  const coverPage = useMemo(() => {
    const fm = buildFrontMatterPages(previewBook, { resolvedHall });
    return fm.coverSpread[0];
  }, [previewBook, resolvedHall]);

  const interiorPages = useMemo(
    () => buildLiveLayoutPreviewPages(previewBook, previewLayout),
    [previewBook, previewLayout],
  );

  const coverGeometry = useMemo(() => {
    const paperMm = resolvePaperDimensionsMm(previewLayout.paperSize);
    const baseHeight = Math.round(
      (COVER_BASE_WIDTH * paperMm.heightMm) / paperMm.widthMm,
    );
    const scale =
      Math.round(
        Math.min(
          MAX_STAGE_COVER_WIDTH / COVER_BASE_WIDTH,
          MAX_STAGE_COVER_HEIGHT / baseHeight,
        ) * 10000,
      ) / 10000;
    return {
      baseWidth: COVER_BASE_WIDTH,
      baseHeight,
      scale,
      scaledWidth: Math.round(COVER_BASE_WIDTH * scale),
      scaledHeight: Math.round(baseHeight * scale),
    };
  }, [previewLayout.paperSize]);

  const interiorGeometry = useMemo(() => {
    const paperMm = resolvePaperDimensionsMm(previewLayout.paperSize);
    const baseHeight = Math.round(
      (INTERIOR_BASE_WIDTH * paperMm.heightMm) / paperMm.widthMm,
    );
    const scale = STAGE_INTERIOR_WIDTH / INTERIOR_BASE_WIDTH;
    return {
      baseHeight,
      scale,
      scaledHeight: Math.round(baseHeight * scale),
    };
  }, [previewLayout.paperSize]);

  const recap = useMemo(() => buildWizardRecapSummary(state), [state]);

  const goToStep = (nextStep: CreateFamilyStepId) => {
    setStep(nextStep);
    setPreviewTab(defaultPreviewTabForStep(nextStep));
  };

  const handleBack = () => {
    if (step === 'layout') {
      goToStep('cover');
      return;
    }
    if (step === 'name') {
      goToStep('layout');
      return;
    }
    if (!submitting) onClose();
  };

  const handleNextOrSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    if (step === 'cover') {
      goToStep('layout');
      return;
    }
    if (step === 'layout') {
      goToStep('name');
      return;
    }
    const nextErrors = validateWizardNameStep(state);
    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});
    onSubmit(toCreateFamilySubmitValues(state));
  };

  const activeInteriorPage =
    interiorPageTab === 'table'
      ? interiorPages.tablePage
      : interiorPages.treePage;

  return (
    <ModalShell
      open={open}
      onClose={() => {
        if (!submitting) onClose();
      }}
      size="3xl"
      zIndexClass="z-[95]"
      ariaLabel="新建家族"
      data-testid="create-family-wizard-modal"
      className="h-[min(740px,90vh)] overflow-hidden p-0"
    >
      <div className="flex h-full min-h-0 flex-col lg:flex-row">
        {/* 左侧：三步配置向导（对齐 NocoDB nc-wizard-side） */}
        <aside
          data-testid="create-family-wizard-side"
          className="flex min-h-0 w-full flex-col border-b border-border bg-card lg:w-[400px] lg:flex-none lg:border-r lg:border-b-0"
        >
          {/* 顶部：三步条 + 短标题 + Recap Chip */}
          <div className="flex-none space-y-4 px-6 pt-6 pb-3">
            <div className="flex items-start gap-2">
              <ol
                data-testid="create-family-wizard-stepper"
                className="grid flex-1 grid-cols-3 gap-2"
              >
                {CREATE_FAMILY_STEPS.map((item) => {
                  const isCurrent = item.id === step;
                  const isCompleted = item.index < currentStepIndex;
                  const isReached = isCurrent || isCompleted;
                  return (
                    <li key={item.id} className="min-w-0">
                      <button
                        type="button"
                        data-testid={`create-family-step-${item.id}`}
                        data-step-state={
                          isCurrent
                            ? 'current'
                            : isCompleted
                              ? 'completed'
                              : 'upcoming'
                        }
                        aria-current={isCurrent ? 'step' : undefined}
                        onClick={() => goToStep(item.id)}
                        className="group flex w-full flex-col items-start gap-1.5 py-0.5 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xs"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            'h-[3px] w-full rounded-full transition-colors duration-200',
                            isReached
                              ? 'bg-primary'
                              : 'bg-border group-hover:bg-muted-foreground/40',
                          )}
                        />
                        <span
                          className={cn(
                            'text-[12px] leading-tight transition-colors',
                            isCurrent
                              ? 'font-semibold text-primary'
                              : isCompleted
                                ? 'font-medium text-foreground'
                                : 'font-normal text-muted-foreground group-hover:text-foreground',
                          )}
                        >
                          {item.label}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ol>

              <button
                type="button"
                onClick={() => {
                  if (!submitting) onClose();
                }}
                aria-label="关闭"
                className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <h2 className="text-[20px] font-semibold tracking-tight text-foreground">
              {currentStepMeta.heading}
            </h2>

            {step !== 'cover' && (
              <div
                data-testid="create-family-recap-chip"
                className="inline-flex max-w-full items-center gap-2 rounded-full border border-border bg-muted/60 px-3 py-1 text-[12px] text-muted-foreground"
              >
                <span
                  aria-hidden="true"
                  className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                  style={{ backgroundColor: recap.swatchHex }}
                />
                <span className="truncate font-medium text-foreground">
                  {recap.bindingLabel} · {recap.colorLabel}
                  {recap.patternLabel ? ` · ${recap.patternLabel}` : ''}
                </span>
                {step === 'name' && (
                  <>
                    <span
                      aria-hidden="true"
                      className="h-1 w-1 shrink-0 rounded-full bg-muted-foreground/50"
                    />
                    <span className="shrink-0 font-medium text-primary">
                      {recap.layoutLabel}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {/* 中部：当前步骤表单区 */}
          <form
            id="create-family-wizard-form"
            onSubmit={handleNextOrSubmit}
            className="flex min-h-0 flex-1 flex-col"
          >
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">
              {step === 'cover' && (
                <div className="space-y-5" data-testid="create-family-step-cover-panel">
                  {/* 模板：古籍线装 / 硬壳精装 */}
                  <div className="space-y-2">
                    <Label className="text-[13px] font-medium text-foreground">
                      模板
                    </Label>
                    <div
                      role="radiogroup"
                      aria-label="封面模板"
                      className="grid grid-cols-2 gap-2.5"
                    >
                      {BINDING_CHOICES.map((opt) => {
                        const selected = state.bindingStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`wizard-binding-${opt.id}`}
                            onClick={() =>
                              setState((prev) =>
                                selectWizardBindingStyle(prev, opt.id),
                              )
                            }
                            className={cn(
                              'relative flex items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              selected
                                ? 'border-primary bg-primary/5 shadow-2xs'
                                : 'border-border bg-background hover:border-foreground/25 hover:bg-muted/40',
                            )}
                          >
                            <BindingGlyph style={opt.id} active={selected} />
                            <div className="min-w-0 flex-1">
                              <div className="text-[13px] font-semibold text-foreground">
                                {opt.label}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {opt.spec}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 颜色：NocoDB 紧凑双环圆形色板 */}
                  <div className="space-y-2">
                    <Label className="text-[13px] font-medium text-foreground">
                      颜色
                    </Label>
                    <div
                      role="radiogroup"
                      aria-label="封面颜色"
                      className="flex flex-wrap items-center gap-2.5 pt-1 pl-0.5"
                    >
                      {COVER_TEMPLATE_PALETTES.map((palette) => {
                        const selected = state.coverStyle === palette.style;
                        const isLightSwatch = palette.style === 'ochre_ivory';
                        return (
                          <button
                            key={palette.style}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            aria-label={palette.name}
                            title={palette.name}
                            data-testid={`wizard-color-${palette.style}`}
                            onClick={() =>
                              setState((prev) =>
                                selectWizardCoverStyle(prev, palette.style),
                              )
                            }
                            className={cn(
                              'inline-flex h-7 w-7 items-center justify-center rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                              selected ? 'scale-100' : 'hover:scale-105',
                            )}
                            style={{
                              backgroundColor: palette.clothBg,
                              boxShadow: selected
                                ? `0 0 0 2px var(--card), 0 0 0 3.5px ${palette.clothBg}`
                                : 'inset 0 0 0 1px rgba(0,0,0,0.12)',
                            }}
                          >
                            {selected && (
                              <Check
                                className={cn(
                                  'h-3.5 w-3.5',
                                  isLightSwatch
                                    ? 'text-[#2A1F04]'
                                    : 'text-white drop-shadow-2xs',
                                )}
                                strokeWidth={3}
                                aria-hidden="true"
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 暗纹：参考 NocoDB Sidebar style 横向圆角按钮（左小方格 + 右标签） */}
                  <div className="space-y-2">
                    <Label className="text-[13px] font-medium text-foreground">
                      暗纹
                    </Label>
                    <div
                      role="radiogroup"
                      aria-label="封面暗纹"
                      className="grid grid-cols-3 gap-2"
                    >
                      {COVER_PATTERN_OPTIONS.map((opt) => {
                        const selected = state.coverPattern === opt.id;
                        const patternBg = getCoverPatternCssUrl(opt.id, '#ffffff');
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`wizard-pattern-${opt.id}`}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                coverPattern: opt.id,
                              }))
                            }
                            className={cn(
                              'flex min-h-[38px] items-center justify-center gap-2 rounded-lg border px-2.5 py-2 text-[13px] font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              selected
                                ? 'border-primary bg-primary/[0.04] text-primary ring-1 ring-primary/20'
                                : 'border-border bg-background text-foreground hover:border-foreground/25 hover:bg-muted/35',
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className="h-4 w-4 shrink-0 rounded-[4px] border border-black/15"
                              style={{
                                backgroundColor: recap.swatchHex,
                                backgroundImage: patternBg,
                                backgroundSize: '14px 14px',
                              }}
                            />
                            <span className="truncate">{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 签条：统一 Sidebar style 横向圆角按钮风格 */}
                  <div className="space-y-2">
                    <Label className="text-[13px] font-medium text-foreground">
                      签条
                    </Label>
                    <div
                      role="radiogroup"
                      aria-label="封面签条"
                      className="grid grid-cols-2 gap-2"
                    >
                      {COVER_TITLE_SLIP_OPTIONS.map((opt) => {
                        const selected = state.coverTitleSlipStyle === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            data-testid={`wizard-slip-${opt.id}`}
                            onClick={() =>
                              setState((prev) => ({
                                ...prev,
                                coverTitleSlipStyle: opt.id,
                              }))
                            }
                            className={cn(
                              'flex min-h-[38px] items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-medium transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                              selected
                                ? 'border-primary bg-primary/[0.04] text-primary ring-1 ring-primary/20'
                                : 'border-border bg-background text-foreground hover:border-foreground/25 hover:bg-muted/35',
                            )}
                          >
                            <span
                              aria-hidden="true"
                              className="h-4 w-3 shrink-0 rounded-[2px] border"
                              style={{
                                backgroundColor: opt.swatchBg,
                                borderColor: opt.swatchBorder,
                              }}
                            />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}

              {step === 'layout' && (
                <div
                  role="radiogroup"
                  aria-label="内页版式"
                  data-testid="create-family-step-layout-panel"
                  className="space-y-3"
                >
                  {LINEAGE_STYLE_CHOICES.map((opt) => {
                    const selected = state.lineageStyle === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`wizard-layout-${opt.id}`}
                        onClick={() =>
                          setState((prev) =>
                            selectWizardLineageStyle(prev, opt.id),
                          )
                        }
                        className={cn(
                          'flex w-full items-center gap-3.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          selected
                            ? 'border-primary bg-primary/5 shadow-2xs'
                            : 'border-border bg-background hover:border-foreground/25 hover:bg-muted/40',
                        )}
                      >
                        <LayoutStyleGlyph style={opt.id} active={selected} />
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-semibold text-foreground">
                            {opt.label}
                          </div>
                          <div className="text-[12px] text-muted-foreground">
                            {opt.tag}
                          </div>
                        </div>
                        {selected && (
                          <span
                            aria-hidden="true"
                            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
                          >
                            <Check className="h-3 w-3" strokeWidth={2.75} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              )}

              {step === 'name' && (
                <div
                  className="space-y-4"
                  data-testid="create-family-step-name-panel"
                >
                  <div className="space-y-1.5">
                    <Label htmlFor="wizard-family-name">
                      家族名称 <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="wizard-family-name"
                      data-testid="wizard-family-name"
                      value={state.name}
                      onChange={(e) => {
                        const value = e.target.value;
                        setState((prev) => ({ ...prev, name: value }));
                        if (fieldErrors.name) {
                          setFieldErrors((prev) => ({ ...prev, name: undefined }));
                        }
                      }}
                      autoFocus
                      maxLength={120}
                    />
                    {fieldErrors.name && (
                      <p className="text-[12px] text-destructive">
                        {fieldErrors.name}
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="wizard-family-surname">
                        家族姓氏 <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="wizard-family-surname"
                        data-testid="wizard-family-surname"
                        value={state.surname}
                        onChange={(e) => {
                          const value = e.target.value;
                          setState((prev) => ({ ...prev, surname: value }));
                          if (fieldErrors.surname) {
                            setFieldErrors((prev) => ({
                              ...prev,
                              surname: undefined,
                            }));
                          }
                        }}
                        maxLength={50}
                      />
                      {fieldErrors.surname && (
                        <p className="text-[12px] text-destructive">
                          {fieldErrors.surname}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="wizard-family-ancestor">始迁祖</Label>
                      <Input
                        id="wizard-family-ancestor"
                        data-testid="wizard-family-ancestor"
                        value={state.ancestor}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            ancestor: e.target.value,
                          }))
                        }
                        maxLength={120}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="wizard-family-junwang">郡望</Label>
                      <Input
                        id="wizard-family-junwang"
                        data-testid="wizard-family-junwang"
                        value={state.junwang}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            junwang: e.target.value,
                          }))
                        }
                        maxLength={50}
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="wizard-family-hall">堂号</Label>
                      <Input
                        id="wizard-family-hall"
                        data-testid="wizard-family-hall"
                        value={state.hallName}
                        onChange={(e) =>
                          setState((prev) => ({
                            ...prev,
                            hallName: e.target.value,
                          }))
                        }
                        maxLength={50}
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="wizard-family-desc">家族简介</Label>
                    <textarea
                      id="wizard-family-desc"
                      data-testid="wizard-family-desc"
                      rows={3}
                      maxLength={2000}
                      value={state.description}
                      onChange={(e) =>
                        setState((prev) => ({
                          ...prev,
                          description: e.target.value,
                        }))
                      }
                      className="flex w-full resize-none rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-2xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
                    />
                  </div>

                  {error && (
                    <div
                      role="alert"
                      className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[12px] text-destructive"
                    >
                      {error}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 底部粘性操作栏（对齐 NocoDB nc-interface-create-footer） */}
            <div className="flex flex-none items-center justify-between gap-3 border-t border-border px-6 py-4">
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={handleBack}
                data-testid="create-family-btn-back"
                className="gap-1.5"
              >
                {step !== 'cover' && (
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{step === 'cover' ? '取消' : '返回'}</span>
              </Button>

              <Button
                type="submit"
                disabled={submitting}
                data-testid="create-family-btn-primary"
                className="flex-1 gap-1.5"
              >
                {submitting && (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                )}
                <span>{step === 'name' ? '创建家族' : '下一步'}</span>
                {step !== 'name' && (
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                )}
              </Button>
            </div>
          </form>
        </aside>

        {/* 右侧：实时预览效果舞台（对齐 NocoDB nc-wizard-pane） */}
        <section
          aria-label="实时预览"
          data-testid="create-family-wizard-preview"
          className="flex min-h-[320px] min-w-0 flex-1 flex-col bg-muted/35 p-5 lg:min-h-0 lg:p-7"
        >
          <div className="mb-4 flex flex-none items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <div
                role="tablist"
                aria-label="预览视图"
                className="inline-flex rounded-lg border border-border bg-background p-0.5 shadow-2xs"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'cover'}
                  data-testid="wizard-preview-tab-cover"
                  onClick={() => setPreviewTab('cover')}
                  className={cn(
                    'rounded-md px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                    previewTab === 'cover'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  封面
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={previewTab === 'interior'}
                  data-testid="wizard-preview-tab-interior"
                  onClick={() => setPreviewTab('interior')}
                  className={cn(
                    'rounded-md px-3 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                    previewTab === 'interior'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  内页
                </button>
              </div>

              {previewTab === 'interior' && (
                <div
                  role="tablist"
                  aria-label="内页样页"
                  className="inline-flex rounded-lg border border-border bg-background/80 p-0.5"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={interiorPageTab === 'tree'}
                    onClick={() => setInteriorPageTab('tree')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                      interiorPageTab === 'tree'
                        ? 'bg-muted text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    吊线图
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={interiorPageTab === 'table'}
                    onClick={() => setInteriorPageTab('table')}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer',
                      interiorPageTab === 'table'
                        ? 'bg-muted text-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    世系表
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!submitting) onClose();
              }}
              aria-label="关闭"
              className="hidden h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-background hover:text-foreground cursor-pointer lg:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-xl border border-border/80 bg-background/85 p-6 shadow-sm">
            {previewTab === 'cover' ? (
              <div
                data-testid="wizard-live-cover-preview"
                data-binding-style={state.bindingStyle}
                className="pointer-events-none relative overflow-hidden rounded-[6px] shadow-[0_18px_40px_-14px_rgba(15,23,42,0.38)] ring-1 ring-black/15 transition-[width,height] duration-200 select-none"
                style={{
                  width: coverGeometry.scaledWidth,
                  height: coverGeometry.scaledHeight,
                }}
              >
                <div
                  data-testid="wizard-live-cover-canvas"
                  className="absolute top-0 left-0 flex will-change-transform"
                  style={{
                    width: coverGeometry.baseWidth,
                    height: coverGeometry.baseHeight,
                    transform: `scale(${coverGeometry.scale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <FrontMatterPage
                    page={coverPage}
                    book={previewBook}
                    resolvedHall={resolvedHall}
                  />
                </div>
              </div>
            ) : (
              <div
                data-testid="wizard-live-interior-preview"
                data-binding-style={state.bindingStyle}
                className="pointer-events-none relative overflow-hidden rounded-[4px] bg-white shadow-[0_14px_32px_-12px_rgba(15,23,42,0.28)] ring-1 ring-black/10 select-none"
                style={{
                  width: STAGE_INTERIOR_WIDTH,
                  height: interiorGeometry.scaledHeight,
                }}
              >
                <div
                  data-testid="wizard-live-interior-canvas"
                  className="absolute top-0 left-0 flex will-change-transform"
                  style={{
                    width: INTERIOR_BASE_WIDTH,
                    height: interiorGeometry.baseHeight,
                    transform: `scale(${interiorGeometry.scale})`,
                    transformOrigin: 'top left',
                  }}
                >
                  <CompiledPageRenderer
                    page={activeInteriorPage}
                    book={previewBook}
                    layout={previewLayout}
                    resolvedHall={resolvedHall}
                    basePageWidth={INTERIOR_BASE_WIDTH}
                  />
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </ModalShell>
  );
};

export default CreateFamilyWizardModal;

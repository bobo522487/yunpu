import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { RotateCcw, Save } from 'lucide-react';
import { toast } from 'sonner';
import {
  composeBookLayoutConfig,
  createEmptyBookSections,
  DEFAULT_FAMILY_LAYOUT,
  extractFamilyLayoutConfig,
  type BookFrontMatterStyle,
  type FamilyFrontMatterDefaults,
  type FamilyLayoutConfigInput,
  type FrontMatterFontFamily,
} from '@yunpu/shared';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ApiError, errorMessage } from '../../../lib/api';
import { invalidateBooksList } from '../../books/queries';
import {
  normalizeCoverStyle,
  normalizeTitleStyle,
} from '../../books/domain/bookCover';
import { buildFrontMatterPages } from '../../books/domain/bookFrontMatter';
import { BOOK_MINIPROGRAM_QR_DATA_URL } from '../../books/domain/bookMiniProgramQr';
import type { BookRecord } from '../../books/types';
import { getBookFontStack } from '../../books/components/CompiledPageRenderer';
import {
  FRONT_MATTER_TABS,
  type FrontMatterTabId,
} from '../../books/components/frontMatterFields';
import {
  CoverTemplateSelector,
  resolveFrontMatterPreviewGeometry,
  ScaledPageCard,
  SPREAD_GAP_PX,
  TitleTemplateSelector,
} from '../../books/components/FrontMatterTemplateSelectors';
import PageError from '../../dashboard/components/PageError';
import PageSkeleton from '../../dashboard/components/PageSkeleton';
import { updateFamilyLayoutConfig } from '../../dashboard/api';
import { classifyFamilyMutationError } from '../../dashboard/familyMutationError';
import {
  dashboardKeys,
  invalidateVisibleProjects,
  useFamilyLayoutConfigQuery,
} from '../../dashboard/queries';

export interface ProjectFrontMatterSettingsSectionProps {
  projectId: string;
  projectName: string;
  hallName?: string | null;
  junwang?: string | null;
  canEdit: boolean;
}

type SaveError = {
  message: string;
  canRefresh: boolean;
};

const FONT_OPTIONS: readonly { value: FrontMatterFontFamily; label: string }[] = [
  { value: 'qijic', label: '齐伋复刻体' },
  { value: 'song', label: '思源宋体' },
  { value: 'kai', label: '霞鹜文楷' },
  { value: 'fangsong', label: '朱雀仿宋' },
  { value: 'mashanzheng', label: '马善政楷书' },
  { value: 'hei', label: '思源黑体' },
];

/**
 * 家族级 1:1 封面与扉页设置分区（ADR-0155 + ADR-0151 语义令牌）：
 * - 统一管理全族谱书的封面/封底模板、扉页/版权模板、封面字段显隐与公共版权默认文案；
 * - 仅 owner / admin 可保存修改，editor 只读查看；
 * - 保存后同步刷新家族列表与谱书列表，双端门户封面立即生效。
 */
export const ProjectFrontMatterSettingsSection: React.FC<
  ProjectFrontMatterSettingsSectionProps
> = ({ projectId, projectName, hallName, junwang, canEdit }) => {
  const queryClient = useQueryClient();
  const layoutQuery = useFamilyLayoutConfigQuery(projectId);
  const record = layoutQuery.data;

  const baseLayout = useMemo<FamilyLayoutConfigInput>(
    () =>
      record?.layoutConfig
        ? extractFamilyLayoutConfig(record.layoutConfig)
        : { ...DEFAULT_FAMILY_LAYOUT },
    [record],
  );

  const [draft, setDraft] = useState<{
    projectId: string;
    version: number;
    layout: FamilyLayoutConfigInput;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<FrontMatterTabId>('cover');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<SaveError | null>(null);
  const [stageSize, setStageSize] = useState({ width: 580, height: 440 });
  const stageRef = useRef<HTMLDivElement | null>(null);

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

  const currentLayout =
    draft &&
    draft.projectId === projectId &&
    draft.version === (record?.version ?? 1)
      ? draft.layout
      : baseLayout;

  const isDirty =
    JSON.stringify(currentLayout) !== JSON.stringify(baseLayout);

  const coverStyle = normalizeCoverStyle(currentLayout.pageTemplates?.cover);
  const titleStyle = normalizeTitleStyle(currentLayout.pageTemplates?.title);
  const defaults = currentLayout.frontMatterDefaults ?? {};
  const coverTitleFont =
    currentLayout.frontMatterFieldStyles?.coverTitle?.fontFamily ?? 'qijic';

  const patchLayout = (patch: Partial<FamilyLayoutConfigInput>) => {
    if (!canEdit) return;
    const merged = extractFamilyLayoutConfig({
      ...currentLayout,
      ...patch,
    });
    setDraft({
      projectId,
      version: record?.version ?? 1,
      layout: merged,
    });
    if (saveError) setSaveError(null);
  };

  const patchDefaults = (patch: Partial<FamilyFrontMatterDefaults>) => {
    const nextDefaults: FamilyFrontMatterDefaults = {
      ...defaults,
      ...patch,
    };
    patchLayout({ frontMatterDefaults: nextDefaults });
  };

  const handleSelectStyle = (style: BookFrontMatterStyle) => {
    patchLayout({
      pageTemplates: {
        ...(currentLayout.pageTemplates ?? {}),
        ...(activeTab === 'cover' ? { cover: style } : { title: style }),
      },
    });
  };

  const handleReset = () => {
    setDraft(null);
    setSaveError(null);
  };

  const handleSave = async () => {
    if (!canEdit || !isDirty || !record) return;
    setSaving(true);
    setSaveError(null);
    try {
      const updated = await updateFamilyLayoutConfig(projectId, {
        version: record.version,
        layoutConfig: currentLayout,
      });
      queryClient.setQueryData(
        dashboardKeys.familyLayoutConfig(projectId),
        updated,
      );
      await Promise.all([
        invalidateBooksList(queryClient, projectId),
        invalidateVisibleProjects(queryClient),
      ]);
      setDraft(null);
      toast.success('已保存家族封面与扉页设置');
    } catch (err) {
      const classified = classifyFamilyMutationError(
        err instanceof ApiError ? err.code : undefined,
        '家族封面与扉页设置已被他人修改，请刷新后重试',
      );
      setSaveError({
        message:
          classified.kind === 'version_conflict'
            ? classified.message
            : errorMessage(err),
        canRefresh: classified.kind === 'version_conflict',
      });
    } finally {
      setSaving(false);
    }
  };

  const previewBook = useMemo<BookRecord>(() => {
    const composedLayout = composeBookLayoutConfig(
      currentLayout,
      {
        junwang: junwang?.trim() || undefined,
      },
      1,
    );
    const defaultTitle = projectName ? `${projectName}家谱` : '家族宗谱';
    return {
      id: `family-front-matter-preview-${projectId}`,
      projectId,
      folderId: null,
      bookName: defaultTitle,
      headerName: defaultTitle,
      hallName: hallName?.trim() || '',
      volumeNo: '卷一',
      editor: defaults.editor?.trim() || `${projectName || '家族'}编委会`,
      compilationDate: new Date().toISOString().slice(0, 7),
      sections: createEmptyBookSections(),
      publishingMeta: composedLayout.publishingMeta,
      startPageNo: 1,
      layoutConfig: composedLayout,
      seq: 0,
      version: 1,
      createdAt: '',
      updatedAt: '',
    };
  }, [currentLayout, defaults.editor, hallName, junwang, projectId, projectName]);

  const frontMatterPages = useMemo(
    () =>
      buildFrontMatterPages(previewBook, {
        resolvedHall: hallName?.trim() || '',
        qrImageDataUrl: BOOK_MINIPROGRAM_QR_DATA_URL,
      }),
    [previewBook, hallName],
  );

  const leftPage =
    activeTab === 'cover'
      ? frontMatterPages.coverSpread[0]
      : frontMatterPages.titleSpread[0];
  const rightPage =
    activeTab === 'cover'
      ? frontMatterPages.coverSpread[1]
      : frontMatterPages.titleSpread[1];

  const activeTabDef =
    FRONT_MATTER_TABS.find((t) => t.id === activeTab) ?? FRONT_MATTER_TABS[0];

  const previewGeometry = useMemo(
    () =>
      resolveFrontMatterPreviewGeometry(currentLayout.paperSize, stageSize),
    [stageSize, currentLayout.paperSize],
  );
  const fontFamilyCss = getBookFontStack(currentLayout.fontFamily);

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

  return (
    <div
      data-testid="project-front-matter-settings-section"
      className="flex flex-col gap-4"
    >
      {/* 顶栏（ADR-0151 克制视觉：置外清晰标题，无冗余解释副标题） */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-card px-5 py-4 border border-border/60">
        <div className="flex items-center gap-3 min-w-0">
          <h2 className="text-[16px] font-semibold text-foreground">
            封面与扉页
          </h2>
          {!canEdit && (
            <span
              data-testid="family-front-matter-readonly-badge"
              className="rounded-md bg-muted px-2 py-0.5 text-[12px] font-medium text-muted-foreground"
            >
              只读查看
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="封面与扉页分区切换"
            className="inline-flex items-center rounded-lg bg-muted p-0.5"
          >
            {FRONT_MATTER_TABS.map((tab) => {
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => setActiveTab(tab.id)}
                  data-testid={`family-fm-tab-${tab.id}`}
                  className={`min-h-[36px] rounded-md px-3 text-[13px] font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'bg-card text-foreground'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {canEdit && (
            <>
              {isDirty && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={handleReset}
                  disabled={saving}
                  className="yp-touch-target gap-1.5"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>还原</span>
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                disabled={!isDirty || saving}
                data-testid="save-family-front-matter-button"
                className="yp-touch-target gap-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? '保存中…' : '保存更改'}</span>
              </Button>
            </>
          )}
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-[13px] text-destructive"
        >
          <span>{saveError.message}</span>
          {saveError.canRefresh && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setDraft(null);
                setSaveError(null);
                void layoutQuery.refetch();
              }}
            >
              刷新最新配置
            </Button>
          )}
        </div>
      )}

      {/* 主体两栏：左配置卡 | 右实时古籍双页预览舞台 */}
      <div className="grid grid-cols-1 lg:grid-cols-[340px_1fr] gap-4 items-start">
        <div className="space-y-4">
          {/* 模板选择卡 */}
          <div className="space-y-2">
            <div className="px-1 text-[13px] font-medium text-muted-foreground">
              {activeTab === 'cover' ? '封面 · 封底模板' : '扉页 · 版权模板'}
            </div>
            <div
              className={`rounded-xl bg-card p-4 border border-border/60 ${
                canEdit ? '' : 'pointer-events-none opacity-80'
              }`}
            >
              {activeTab === 'cover' ? (
                <CoverTemplateSelector
                  activeStyle={coverStyle}
                  onSelectStyle={handleSelectStyle}
                  compact
                />
              ) : (
                <TitleTemplateSelector
                  activeStyle={titleStyle}
                  onSelectStyle={handleSelectStyle}
                  compact
                />
              )}
            </div>
          </div>

          {activeTab === 'cover' ? (
            <>
              {/* 封面字段显隐与标题字体 */}
              <div className="space-y-2">
                <div className="px-1 text-[13px] font-medium text-muted-foreground">
                  封面显示与字体
                </div>
                <div className="rounded-xl bg-card border border-border/60 divide-y divide-border/70">
                  {(
                    [
                      {
                        key: 'showCoverHallName',
                        label: '显示堂号',
                        checked: currentLayout.showCoverHallName !== false,
                      },
                      {
                        key: 'showCoverVolume',
                        label: '显示卷号',
                        checked: currentLayout.showCoverVolume !== false,
                      },
                      {
                        key: 'showCoverEditor',
                        label: '显示编纂单位',
                        checked: currentLayout.showCoverEditor !== false,
                      },
                      {
                        key: 'showCoverCompilationDate',
                        label: '显示成谱日期',
                        checked:
                          currentLayout.showCoverCompilationDate !== false,
                      },
                    ] as const
                  ).map((item) => (
                    <label
                      key={item.key}
                      className="flex min-h-[48px] items-center justify-between px-4 py-2 text-[14px] text-foreground cursor-pointer select-none"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={item.checked}
                        disabled={!canEdit}
                        onChange={(e) =>
                          patchLayout({ [item.key]: e.target.checked })
                        }
                        className="h-4 w-4 rounded border-border accent-primary"
                      />
                    </label>
                  ))}

                  <div className="flex min-h-[48px] items-center justify-between gap-3 px-4 py-2.5">
                    <Label
                      htmlFor="family-cover-title-font"
                      className="text-[14px] font-normal text-foreground shrink-0"
                    >
                      封面主标题字体
                    </Label>
                    <select
                      id="family-cover-title-font"
                      disabled={!canEdit}
                      value={coverTitleFont}
                      onChange={(e) =>
                        patchLayout({
                          frontMatterFieldStyles: {
                            ...(currentLayout.frontMatterFieldStyles ?? {}),
                            coverTitle: {
                              ...(currentLayout.frontMatterFieldStyles
                                ?.coverTitle ?? {}),
                              fontFamily: e.target
                                .value as FrontMatterFontFamily,
                            },
                          },
                        })
                      }
                      className="h-9 rounded-md border border-border bg-background px-2.5 text-[13px] text-foreground"
                    >
                      {FONT_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 全族默认封面副题与封底保管语 */}
              <div className="space-y-2">
                <div className="px-1 text-[13px] font-medium text-muted-foreground">
                  默认副题与封底语
                </div>
                <div className="rounded-xl bg-card p-4 border border-border/60 space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="family-fm-subtitle">默认封面副题</Label>
                    <Input
                      id="family-fm-subtitle"
                      disabled={!canEdit}
                      value={defaults.coverSubtitle ?? ''}
                      onChange={(e) =>
                        patchDefaults({ coverSubtitle: e.target.value })
                      }
                      placeholder="例如：丙午重修本"
                      maxLength={80}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="family-fm-summary">封底保管语 / 提要</Label>
                    <textarea
                      id="family-fm-summary"
                      disabled={!canEdit}
                      rows={3}
                      value={defaults.summary ?? ''}
                      onChange={(e) =>
                        patchDefaults({ summary: e.target.value })
                      }
                      placeholder="例如：本谱系家族珍贵文献，望后世子孙妥善珍藏"
                      maxLength={400}
                      className="w-full rounded-md border border-input bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                    />
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* 扉页与版权全族默认公共文案 */
            <div className="space-y-2">
              <div className="px-1 text-[13px] font-medium text-muted-foreground">
                全族公共版权信息
              </div>
              <div className="rounded-xl bg-card p-4 border border-border/60 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="family-fm-publisher">编纂单位</Label>
                  <Input
                    id="family-fm-publisher"
                    disabled={!canEdit}
                    value={defaults.publisher ?? ''}
                    onChange={(e) =>
                      patchDefaults({ publisher: e.target.value })
                    }
                    placeholder="例如：颍川堂宗谱编纂委员会"
                    maxLength={200}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="family-fm-editor">默认主编</Label>
                  <Input
                    id="family-fm-editor"
                    disabled={!canEdit}
                    value={defaults.editor ?? ''}
                    onChange={(e) => patchDefaults({ editor: e.target.value })}
                    placeholder="例如：陈氏修谱编委会"
                    maxLength={120}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="family-fm-resp-editor">责任编辑</Label>
                  <Input
                    id="family-fm-resp-editor"
                    disabled={!canEdit}
                    value={defaults.responsibleEditor ?? ''}
                    onChange={(e) =>
                      patchDefaults({ responsibleEditor: e.target.value })
                    }
                    placeholder="可选"
                    maxLength={60}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="family-fm-board">编委会名单</Label>
                  <textarea
                    id="family-fm-board"
                    disabled={!canEdit}
                    rows={4}
                    value={defaults.editorialBoard ?? ''}
                    onChange={(e) =>
                      patchDefaults({ editorialBoard: e.target.value })
                    }
                    placeholder="每行或空格分隔编委成员姓名"
                    maxLength={1200}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-[13px] text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 右侧实时双页预览舞台（专属古籍纸张令牌豁免） */}
        <div
          ref={stageRef}
          aria-label="封面与扉页实时预览"
          className="min-h-[460px] rounded-xl border border-border/60 bg-[var(--surface-canvas)] p-5 flex flex-col items-center justify-center gap-3 overflow-auto"
        >
          <div
            className="flex items-start justify-center"
            style={{ gap: `${SPREAD_GAP_PX}px` }}
          >
            {leftPage && (
              <ScaledPageCard
                page={leftPage}
                label={activeTabDef.leftPageLabel}
                book={previewBook}
                resolvedHall={hallName?.trim() || ''}
                highlightedField={null}
                qrImageDataUrl={BOOK_MINIPROGRAM_QR_DATA_URL}
                scale={previewGeometry.scale}
                pageWidth={previewGeometry.virtualWidth}
                pageHeight={previewGeometry.virtualHeight}
                fontFamilyCss={fontFamilyCss}
              />
            )}
            {rightPage && (
              <ScaledPageCard
                page={rightPage}
                label={activeTabDef.rightPageLabel}
                book={previewBook}
                resolvedHall={hallName?.trim() || ''}
                highlightedField={null}
                qrImageDataUrl={BOOK_MINIPROGRAM_QR_DATA_URL}
                scale={previewGeometry.scale}
                pageWidth={previewGeometry.virtualWidth}
                pageHeight={previewGeometry.virtualHeight}
                fontFamilyCss={fontFamilyCss}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

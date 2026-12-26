import React, { useMemo, useState } from 'react';
import { RotateCcw, SlidersHorizontal } from 'lucide-react';
import type {
  BookBiographyItemConfig,
  BookBiographyTemplate,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import { ModalFooter, ModalHeader, ModalShell } from '@/components/ui/modal';
import {
  countEnabledTemplateItems,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiographyRuns } from '../../lineage/domain/personBiographyGenerator';
import { BiographyTemplateItemRow } from './BiographyTemplateItemRow';

type BiographyColumnRole =
  | 'maleMember'
  | 'femaleMember'
  | 'maleSpouse'
  | 'femaleSpouse';

const FOUR_ROLE_TABS: ReadonlyArray<{
  role: BiographyColumnRole;
  label: string;
}> = [
  { role: 'maleMember', label: '男性族人' },
  { role: 'femaleMember', label: '女性族人' },
  { role: 'maleSpouse', label: '男性配偶' },
  { role: 'femaleSpouse', label: '女性配偶' },
];

function cloneItem(item: BookBiographyItemConfig): BookBiographyItemConfig {
  return {
    ...item,
    format: item.format ? { ...item.format } : undefined,
  };
}

/**
 * 将历史未分性别或已有四栏的模板规范化为四栏并排草稿。
 */
function normalizeFourColumnDraft(
  tpl: ResolvedBiographyTemplate,
): ResolvedBiographyTemplate {
  const maleMember = (
    tpl.maleMember.length > 0 ? tpl.maleMember : tpl.member
  ).map(cloneItem);
  const femaleMember = (
    tpl.femaleMember.length > 0 ? tpl.femaleMember : tpl.member
  ).map(cloneItem);
  const maleSpouse = (
    tpl.maleSpouse.length > 0 ? tpl.maleSpouse : tpl.spouse
  ).map(cloneItem);
  const femaleSpouse = (
    tpl.femaleSpouse.length > 0 ? tpl.femaleSpouse : tpl.spouse
  ).map(cloneItem);

  return {
    splitByGender: true,
    overrideManualBiography: tpl.overrideManualBiography,
    customized: tpl.customized,
    member: maleMember.map(cloneItem),
    spouse: maleSpouse.map(cloneItem),
    maleMember,
    femaleMember,
    maleSpouse,
    femaleSpouse,
  };
}

export interface BiographyTemplateModalProps {
  open: boolean;
  onClose: () => void;
  lineageStyle: BookLineageStyle;
  initialTemplate: ResolvedBiographyTemplate;
  biographyPunctuation?: BookPunctuationStyle;
  childrenPunctuation: BookPunctuationStyle;
  onSave: (next: BookBiographyTemplate) => void;
}

interface DragState {
  role: BiographyColumnRole;
  index: number;
}

export const BiographyTemplateModal: React.FC<BiographyTemplateModalProps> = ({
  open,
  onClose,
  lineageStyle,
  initialTemplate,
  biographyPunctuation = 'punctuation',
  childrenPunctuation,
  onSave,
}) => {
  const [draft, setDraft] = useState<ResolvedBiographyTemplate>(() =>
    normalizeFourColumnDraft(initialTemplate),
  );
  const [previewRole, setPreviewRole] =
    useState<BiographyColumnRole>('maleMember');
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [dragOverState, setDragOverState] = useState<DragState | null>(null);

  const updateRoleItems = (
    role: BiographyColumnRole,
    updater: (items: BookBiographyItemConfig[]) => BookBiographyItemConfig[],
  ) => {
    setDraft((prev) => {
      const nextItems = updater(prev[role].map(cloneItem));
      return {
        ...prev,
        splitByGender: true,
        customized: true,
        [role]: nextItems,
        ...(role === 'maleMember' ? { member: nextItems.map(cloneItem) } : {}),
        ...(role === 'maleSpouse' ? { spouse: nextItems.map(cloneItem) } : {}),
      };
    });
  };

  const handleMove = (
    role: BiographyColumnRole,
    fromIdx: number,
    toIdx: number,
  ) => {
    const items = draft[role];
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= items.length ||
      toIdx >= items.length
    ) {
      return;
    }
    updateRoleItems(role, (list) => {
      const [moved] = list.splice(fromIdx, 1);
      list.splice(toIdx, 0, moved);
      return list;
    });
  };

  const handlePatchItem = (
    role: BiographyColumnRole,
    idx: number,
    patch: Partial<BookBiographyItemConfig>,
  ) => {
    updateRoleItems(role, (list) =>
      list.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handleResetDefault = () => {
    const fresh = getDefaultBiographyTemplate(lineageStyle);
    fresh.overrideManualBiography = draft.overrideManualBiography;
    setDraft(normalizeFourColumnDraft(fresh));
  };

  const sampleSet = useMemo(() => getBiographyPreviewSampleSet(), []);

  const previewTarget = useMemo(() => {
    const nameOf = (id: string) =>
      sampleSet.persons.find((p) => p.id === id)?.displayName ?? '';
    const maleName = nameOf(sampleSet.rolePersonIds.maleMember);
    const femaleName = nameOf(sampleSet.rolePersonIds.femaleMember);
    const femaleSpouseName = nameOf(sampleSet.rolePersonIds.femaleSpouse);
    const maleSpouseName = nameOf(sampleSet.rolePersonIds.maleSpouse);
    const map: Record<
      BiographyColumnRole,
      { personId: string; title: string }
    > = {
      maleMember: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `男性族人：${maleName}`,
      },
      femaleMember: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `女性族人：${femaleName}`,
      },
      maleSpouse: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `含男性配偶：${femaleName} / ${maleSpouseName}`,
      },
      femaleSpouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `含女性配偶：${maleName} / ${femaleSpouseName}`,
      },
    };
    return map[previewRole];
  }, [previewRole, sampleSet]);

  const previewChildPageMap = useMemo(
    () =>
      new Map<string, number>([
        ['sample-son', 6],
        ['sample-son-2', 7],
        ['sample-female-member', 8],
      ]),
    [],
  );

  const previewRuns = useMemo(() => {
    const target = sampleSet.persons.find(
      (p) => p.id === previewTarget.personId,
    );
    if (!target) return [];
    return generatePersonBiographyRuns(
      target,
      sampleSet.persons,
      sampleSet.graphIndex,
      {
        clanSurname: sampleSet.clanSurname,
        format: {
          template: draft,
          lineageStyle,
          biographyPunctuation,
          childrenPunctuation,
          omitHeaderIdentity: true,
          childPageById: previewChildPageMap,
        },
      },
    );
  }, [
    sampleSet,
    previewTarget.personId,
    draft,
    lineageStyle,
    biographyPunctuation,
    childrenPunctuation,
    previewChildPageMap,
  ]);

  const handleConfirm = () => {
    onSave({
      splitByGender: true,
      overrideManualBiography: draft.overrideManualBiography,
      customized: draft.customized,
      member: draft.maleMember.map(cloneItem),
      spouse: draft.maleSpouse.map(cloneItem),
      maleMember: draft.maleMember.map(cloneItem),
      femaleMember: draft.femaleMember.map(cloneItem),
      maleSpouse: draft.maleSpouse.map(cloneItem),
      femaleSpouse: draft.femaleSpouse.map(cloneItem),
    });
    onClose();
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="3xl"
      ariaLabel="行传自定义"
      className="max-w-[1380px] w-[96vw]"
    >
      <ModalHeader
        title="行传自定义"
        icon={<SlidersHorizontal size={18} className="text-primary" />}
        onClose={onClose}
      />

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 四栏并排表格 */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-auto p-3.5 bg-[var(--surface-subtle)]/50">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 min-w-0">
            {FOUR_ROLE_TABS.map(({ role, label }) => {
              const items = draft[role];
              const enabledCount = countEnabledTemplateItems(items);
              return (
                <section
                  key={role}
                  data-testid={`bio-column-${role}`}
                  aria-label={label}
                  className="rounded-lg border border-border/80 bg-card overflow-hidden flex flex-col min-w-0"
                >
                  <div className="px-2.5 py-2 border-b border-border/70 bg-muted/30 flex items-center justify-between gap-2 shrink-0">
                    <h3 className="text-[13px] font-semibold text-foreground">
                      {label}
                    </h3>
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {enabledCount}/{items.length}
                    </span>
                  </div>

                  <div role="table" aria-label={label} className="flex-1 flex flex-col">
                    {/* 表头 */}
                    <div
                      role="row"
                      className="grid grid-cols-[26px_minmax(0,56px)_minmax(0,1fr)_minmax(0,56px)_44px] items-center gap-1.5 px-2 py-1.5 border-b border-border/70 bg-[var(--surface-subtle)]/80 text-[11px] font-medium text-muted-foreground shrink-0"
                    >
                      <span role="columnheader" className="text-center">启</span>
                      <span role="columnheader">前缀</span>
                      <span role="columnheader">内容</span>
                      <span role="columnheader">后缀</span>
                      <span role="columnheader" className="text-center">排序</span>
                    </div>

                    {/* 条目行 */}
                    <div role="rowgroup" className="flex-1">
                    {items.map((item, idx) => (
                      <BiographyTemplateItemRow
                        key={item.key}
                        roleLabel={label}
                        item={item}
                        idx={idx}
                        totalCount={items.length}
                        isDragging={
                          dragState?.role === role && dragState.index === idx
                        }
                        isDragOver={
                          dragOverState?.role === role &&
                          dragOverState.index === idx &&
                          !(dragState?.role === role && dragState.index === idx)
                        }
                        onDragStart={() => setDragState({ role, index: idx })}
                        onDragOver={(e) => {
                          if (dragState && dragState.role !== role) return;
                          e.preventDefault();
                          setDragOverState({ role, index: idx });
                        }}
                        onDragLeave={() => {
                          if (
                            dragOverState?.role === role &&
                            dragOverState.index === idx
                          ) {
                            setDragOverState(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (dragState && dragState.role === role) {
                            handleMove(role, dragState.index, idx);
                          }
                          setDragState(null);
                          setDragOverState(null);
                        }}
                        onDragEnd={() => {
                          setDragState(null);
                          setDragOverState(null);
                        }}
                        onMove={(fromIdx, toIdx) =>
                          handleMove(role, fromIdx, toIdx)
                        }
                        onPatchItem={(itemIdx, patch) =>
                          handlePatchItem(role, itemIdx, patch)
                        }
                      />
                    ))}
                    </div>
                  </div>
                </section>
              );
            })}
          </div>
        </div>

        {/* 底部紧凑实时预览条 */}
        <div className="px-4 py-2.5 border-t border-border/80 bg-card shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <div className="inline-flex items-center gap-1" role="tablist">
              {FOUR_ROLE_TABS.map((tab) => {
                const active = tab.role === previewRole;
                return (
                  <button
                    key={tab.role}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPreviewRole(tab.role)}
                    className={`h-6 px-2.5 rounded text-[11.5px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                      active
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted/50 text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>
            <span className="text-[11px] text-muted-foreground">
              {previewTarget.title} · \n 换行 · $page 子女页码
            </span>
          </div>
          <div
            data-testid="biography-template-preview"
            className="rounded-md border border-border/75 bg-[var(--surface-subtle)]/60 px-3 py-2 text-[12.5px] leading-[1.7] text-foreground whitespace-pre-line max-h-[84px] overflow-y-auto"
          >
            {previewRuns.length > 0 ? (
              previewRuns.map((run, rIdx) =>
                run.bold ? (
                  <strong key={rIdx} className="font-bold text-foreground">
                    {run.text}
                  </strong>
                ) : (
                  <React.Fragment key={rIdx}>{run.text}</React.Fragment>
                ),
              )
            ) : (
              <span className="text-muted-foreground">无输出</span>
            )}
          </div>
        </div>
      </div>

      <ModalFooter>
        <button
          type="button"
          onClick={handleResetDefault}
          className="mr-auto inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted/60 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <RotateCcw size={13} aria-hidden="true" />
          <span>重置默认顺序</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-lg border border-border bg-background hover:bg-muted/60 text-[13px] font-medium text-foreground transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[13px] font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          确定
        </button>
      </ModalFooter>
    </ModalShell>
  );
};

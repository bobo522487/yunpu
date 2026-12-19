import React, { useMemo, useState } from 'react';
import {
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BookBiographyItemConfig,
  BookBiographyItemFormat,
  BookBiographyItemKey,
  BookBiographyTemplate,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  countEnabledTemplateItems,
  getBiographyPreviewSampleSet,
  getDefaultItemFormat,
  getPresetBiographyTemplate,
  type BiographyProfileRole,
  type BiographyTemplatePreset,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiographyRuns } from '../../lineage/domain/personBiographyGenerator';
import {
  cloneItem,
  cloneTemplate,
  FOUR_ROLE_TABS,
  TWO_ROLE_TABS,
} from './biographyTemplateConfig';
import { BiographyTemplateItemRow } from './BiographyTemplateItemRow';

export interface BiographyTemplateModalProps {
  open: boolean;
  onClose: () => void;
  lineageStyle: BookLineageStyle;
  initialTemplate: ResolvedBiographyTemplate;
  childrenPunctuation: BookPunctuationStyle;
  onSave: (next: BookBiographyTemplate) => void;
}

export const BiographyTemplateModal: React.FC<BiographyTemplateModalProps> = ({
  open,
  onClose,
  lineageStyle,
  initialTemplate,
  childrenPunctuation,
  onSave,
}) => {
  const [draft, setDraft] = useState<ResolvedBiographyTemplate>(() =>
    cloneTemplate(initialTemplate),
  );
  const [activeRole, setActiveRole] = useState<BiographyProfileRole>(() =>
    initialTemplate.splitByGender ? 'maleMember' : 'member',
  );
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [expandedKey, setExpandedKey] = useState<BookBiographyItemKey | null>(
    null,
  );

  const tabs = draft.splitByGender ? FOUR_ROLE_TABS : TWO_ROLE_TABS;
  const effectiveRole: BiographyProfileRole = tabs.some(
    (t) => t.role === activeRole,
  )
    ? activeRole
    : tabs[0].role;

  const activeItems = draft[effectiveRole];

  const updateActiveItems = (
    updater: (items: BookBiographyItemConfig[]) => BookBiographyItemConfig[],
  ) => {
    setDraft((prev) => {
      const nextItems = updater(prev[effectiveRole].map(cloneItem));
      if (!prev.splitByGender) {
        if (effectiveRole === 'member') {
          return {
            ...prev,
            customized: true,
            member: nextItems,
            maleMember: nextItems.map(cloneItem),
            femaleMember: nextItems.map(cloneItem),
          };
        }
        return {
          ...prev,
          customized: true,
          spouse: nextItems,
          maleSpouse: nextItems.map(cloneItem),
          femaleSpouse: nextItems.map(cloneItem),
        };
      }
      return {
        ...prev,
        customized: true,
        [effectiveRole]: nextItems,
      };
    });
  };

  const handleToggleSplitByGender = (nextSplit: boolean) => {
    setDraft((prev) => {
      if (nextSplit) {
        return {
          ...prev,
          splitByGender: true,
          customized: true,
          maleMember: prev.maleMember.length
            ? prev.maleMember.map(cloneItem)
            : prev.member.map(cloneItem),
          femaleMember: prev.femaleMember.length
            ? prev.femaleMember.map(cloneItem)
            : prev.member.map(cloneItem),
          maleSpouse: prev.maleSpouse.length
            ? prev.maleSpouse.map(cloneItem)
            : prev.spouse.map(cloneItem),
          femaleSpouse: prev.femaleSpouse.length
            ? prev.femaleSpouse.map(cloneItem)
            : prev.spouse.map(cloneItem),
        };
      }
      return {
        ...prev,
        splitByGender: false,
        customized: true,
        member: prev.maleMember.map(cloneItem),
        spouse: prev.maleSpouse.map(cloneItem),
      };
    });
    setActiveRole(nextSplit ? 'maleMember' : 'member');
    setExpandedKey(null);
  };

  const handleMove = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx === toIdx ||
      fromIdx < 0 ||
      toIdx < 0 ||
      fromIdx >= activeItems.length ||
      toIdx >= activeItems.length
    ) {
      return;
    }
    updateActiveItems((items) => {
      const [moved] = items.splice(fromIdx, 1);
      items.splice(toIdx, 0, moved);
      return items;
    });
  };

  const handlePatchItem = (
    idx: number,
    patch: Partial<BookBiographyItemConfig>,
  ) => {
    updateActiveItems((items) =>
      items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    );
  };

  const handlePatchFormat = (
    idx: number,
    formatPatch: Partial<BookBiographyItemFormat>,
  ) => {
    updateActiveItems((items) =>
      items.map((item, i) =>
        i === idx
          ? {
              ...item,
              format: {
                ...(getDefaultItemFormat(item.key) ?? {}),
                ...(item.format ?? {}),
                ...formatPatch,
              },
            }
          : item,
      ),
    );
  };

  const handleResetPreset = (preset: BiographyTemplatePreset) => {
    const fresh = getPresetBiographyTemplate(preset);
    fresh.overrideManualBiography = draft.overrideManualBiography;
    setDraft(fresh);
    setActiveRole('member');
    setExpandedKey(null);
  };

  const sampleSet = useMemo(() => getBiographyPreviewSampleSet(), []);

  const previewTarget = useMemo(() => {
    const nameOf = (id: string) =>
      sampleSet.persons.find((p) => p.id === id)?.displayName ?? '';
    const maleName = nameOf(sampleSet.rolePersonIds.maleMember);
    const femaleName = nameOf(sampleSet.rolePersonIds.femaleMember);
    const femaleSpouseName = nameOf(sampleSet.rolePersonIds.femaleSpouse);
    const maleSpouseName = nameOf(sampleSet.rolePersonIds.maleSpouse);
    const idMap: Record<
      BiographyProfileRole,
      { personId: string; title: string }
    > = {
      member: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `人物行传实时预览（示范：${maleName}）`,
      },
      spouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `含配偶行传实时预览（示范：${maleName}及配偶${femaleSpouseName}）`,
      },
      maleMember: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `男性族人实时预览（示范：${maleName}）`,
      },
      femaleMember: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `女性族人实时预览（示范：${femaleName}）`,
      },
      maleSpouse: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: `含男性配偶实时预览（示范：${femaleName}及配偶${maleSpouseName}）`,
      },
      femaleSpouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: `含女性配偶实时预览（示范：${maleName}及配偶${femaleSpouseName}）`,
      },
    };
    return idMap[effectiveRole];
  }, [effectiveRole, sampleSet]);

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
          childrenPunctuation,
        },
      },
    );
  }, [
    sampleSet,
    previewTarget.personId,
    draft,
    lineageStyle,
    childrenPunctuation,
  ]);

  const handleConfirm = () => {
    onSave({
      splitByGender: draft.splitByGender,
      overrideManualBiography: draft.overrideManualBiography,
      customized: draft.customized,
      member: draft.member,
      spouse: draft.spouse,
      maleMember: draft.maleMember,
      femaleMember: draft.femaleMember,
      maleSpouse: draft.maleSpouse,
      femaleSpouse: draft.femaleSpouse,
    });
    onClose();
  };

  const enabledCount = countEnabledTemplateItems(activeItems);

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="lg"
      ariaLabel="行传设置"
      className="max-w-[920px]"
    >
      <ModalHeader
        title="行传设置"
        subtitle="按项调整顺序、换行、加粗与隐藏，展开可配置专属格式与前/后拼接词（仅作用于当前谱书）"
        icon={<SlidersHorizontal size={18} className="text-primary" />}
        onClose={onClose}
      />

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {/* 顶部 Tab 与可选按性别分栏开关 */}
        <div className="px-5 pt-3.5 pb-2.5 border-b border-border/70 flex flex-wrap items-center justify-between gap-2 bg-card shrink-0">
          <div className="inline-flex items-center gap-1.5" role="tablist">
            {tabs.map((tab) => {
              const active = tab.role === effectiveRole;
              return (
                <button
                  key={tab.role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    setActiveRole(tab.role);
                    setExpandedKey(null);
                  }}
                  className={`h-8 px-3.5 rounded-lg text-[12.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'border border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/40'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3">
            <span className="text-[11.5px] text-muted-foreground tabular-nums">
              已显示 {enabledCount}/{activeItems.length} 项
            </span>
            <label className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={draft.splitByGender}
                onChange={(e) => handleToggleSplitByGender(e.target.checked)}
                className="rounded border-border accent-primary cursor-pointer"
              />
              <span>按性别分别配置</span>
            </label>
          </div>
        </div>

        {/* 字段配置列表 */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-3 space-y-2 bg-[var(--surface-subtle)]/50">
          {activeItems.map((item, idx) => (
            <BiographyTemplateItemRow
              key={item.key}
              item={item}
              idx={idx}
              totalCount={activeItems.length}
              isDragging={dragIndex === idx}
              isDragOver={dragOverIndex === idx && dragIndex !== idx}
              isExpanded={expandedKey === item.key}
              onDragStart={() => setDragIndex(idx)}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverIndex(idx);
              }}
              onDragLeave={() => {
                if (dragOverIndex === idx) setDragOverIndex(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragIndex !== null) {
                  handleMove(dragIndex, idx);
                }
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDragOverIndex(null);
              }}
              onMove={handleMove}
              onPatchItem={handlePatchItem}
              onPatchFormat={handlePatchFormat}
              onToggleExpand={() =>
                setExpandedKey((prev) =>
                  prev === item.key ? null : item.key,
                )
              }
            />
          ))}
        </div>

        {/* 底部实时富文本预览区 */}
        <div className="px-5 py-3 border-t border-border/80 bg-card shrink-0">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-[11.5px] font-semibold text-muted-foreground">
              {previewTarget.title}
            </span>
            <span className="text-[11px] text-muted-foreground/80">
              空字段自动跳过，不会残留多余标点
            </span>
          </div>
          <div className="rounded-lg border border-border/75 bg-[var(--surface-subtle)]/60 px-3.5 py-2.5 text-[13px] leading-[1.8] text-foreground whitespace-pre-line max-h-[112px] overflow-y-auto">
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
              <span className="text-muted-foreground">
                （当前配置下无输出内容）
              </span>
            )}
          </div>
        </div>
      </div>

      <ModalFooter>
        <div className="flex items-center gap-2 mr-auto">
          <button
            type="button"
            onClick={() => handleResetPreset('classical')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted/60 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>恢复文言默认</span>
          </button>
          <button
            type="button"
            onClick={() => handleResetPreset('vernacular')}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted/60 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>恢复白话默认</span>
          </button>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="h-9 px-4 rounded-lg border border-border bg-background hover:bg-muted/60 text-[13px] font-medium text-foreground transition-colors cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground text-[13px] font-medium transition-colors cursor-pointer"
        >
          保存并应用
        </button>
      </ModalFooter>
    </ModalShell>
  );
};

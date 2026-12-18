import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
} from 'lucide-react';
import type {
  BookBiographyItemConfig,
  BookBiographyTemplate,
  BookBirthDateFormat,
  BookDeathDateFormat,
  BookLineageStyle,
  BookPunctuationStyle,
} from '@yunpu/shared';
import {
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import {
  BIOGRAPHY_ITEM_META,
  countEnabledTemplateItems,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  isBiographyItemPrefixable,
  type BiographyProfileRole,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiography } from '../../lineage/domain/personBiographyGenerator';

export interface BiographyTemplateModalProps {
  open: boolean;
  onClose: () => void;
  lineageStyle: BookLineageStyle;
  initialTemplate: ResolvedBiographyTemplate;
  biographyPunctuation: BookPunctuationStyle;
  childrenPunctuation: BookPunctuationStyle;
  birthDateFormat: BookBirthDateFormat;
  deathDateFormat: BookDeathDateFormat;
  onSave: (next: BookBiographyTemplate) => void;
}

const TWO_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'member', label: '本宗族人' },
  { role: 'spouse', label: '外姓配偶' },
];

const FOUR_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'maleMember', label: '男性族人' },
  { role: 'femaleMember', label: '女性族人' },
  { role: 'maleSpouse', label: '男性配偶' },
  { role: 'femaleSpouse', label: '女性配偶' },
];

function cloneTemplate(tpl: ResolvedBiographyTemplate): ResolvedBiographyTemplate {
  return {
    splitByGender: tpl.splitByGender,
    overrideManualBiography: tpl.overrideManualBiography,
    customized: tpl.customized,
    member: tpl.member.map((i) => ({ ...i })),
    spouse: tpl.spouse.map((i) => ({ ...i })),
    maleMember: tpl.maleMember.map((i) => ({ ...i })),
    femaleMember: tpl.femaleMember.map((i) => ({ ...i })),
    maleSpouse: tpl.maleSpouse.map((i) => ({ ...i })),
    femaleSpouse: tpl.femaleSpouse.map((i) => ({ ...i })),
  };
}

export const BiographyTemplateModal: React.FC<BiographyTemplateModalProps> = ({
  open,
  onClose,
  lineageStyle,
  initialTemplate,
  biographyPunctuation,
  childrenPunctuation,
  birthDateFormat,
  deathDateFormat,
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
      const nextItems = updater(prev[effectiveRole].map((i) => ({ ...i })));
      if (!prev.splitByGender) {
        if (effectiveRole === 'member') {
          return {
            ...prev,
            customized: true,
            member: nextItems,
            maleMember: nextItems.map((i) => ({ ...i })),
            femaleMember: nextItems.map((i) => ({ ...i })),
          };
        }
        return {
          ...prev,
          customized: true,
          spouse: nextItems,
          maleSpouse: nextItems.map((i) => ({ ...i })),
          femaleSpouse: nextItems.map((i) => ({ ...i })),
        };
      }
      return {
        ...prev,
        customized: true,
        [effectiveRole]: nextItems,
      };
    });
  };

  const handleToggleSplitByGender = (checked: boolean) => {
    setDraft((prev) => {
      if (checked) {
        return {
          ...prev,
          splitByGender: true,
          customized: true,
          maleMember: prev.maleMember.length
            ? prev.maleMember.map((i) => ({ ...i }))
            : prev.member.map((i) => ({ ...i })),
          femaleMember: prev.femaleMember.length
            ? prev.femaleMember.map((i) => ({ ...i }))
            : prev.member.map((i) => ({ ...i })),
          maleSpouse: prev.maleSpouse.length
            ? prev.maleSpouse.map((i) => ({ ...i }))
            : prev.spouse.map((i) => ({ ...i })),
          femaleSpouse: prev.femaleSpouse.length
            ? prev.femaleSpouse.map((i) => ({ ...i }))
            : prev.spouse.map((i) => ({ ...i })),
        };
      }
      return {
        ...prev,
        splitByGender: false,
        customized: true,
        member: prev.maleMember.map((i) => ({ ...i })),
        spouse: prev.femaleSpouse.map((i) => ({ ...i })),
      };
    });
    setActiveRole(checked ? 'maleMember' : 'member');
  };

  const handleMove = (fromIndex: number, toIndex: number) => {
    if (
      fromIndex === toIndex ||
      toIndex < 0 ||
      toIndex >= activeItems.length
    ) {
      return;
    }
    updateActiveItems((list) => {
      const [moved] = list.splice(fromIndex, 1);
      if (moved) list.splice(toIndex, 0, moved);
      return list;
    });
  };

  const handleReset = () => {
    const defaults = getDefaultBiographyTemplate(lineageStyle);
    setDraft({
      ...defaults,
      overrideManualBiography: draft.overrideManualBiography,
    });
    setActiveRole('member');
  };

  const sampleSet = useMemo(() => getBiographyPreviewSampleSet(), []);

  const previewText = useMemo(() => {
    const targetId = sampleSet.rolePersonIds[effectiveRole];
    const target = sampleSet.persons.find((p) => p.id === targetId);
    if (!target) return '';

    // 配偶标签页：展示作为配偶嵌入主脉族人时的实际传记片段，同时预览其独立条目效果
    const previewTargetId =
      effectiveRole === 'spouse' || effectiveRole === 'femaleSpouse'
        ? sampleSet.rolePersonIds.maleMember
        : effectiveRole === 'maleSpouse'
          ? sampleSet.rolePersonIds.femaleMember
          : target.id;
    const previewPerson =
      sampleSet.persons.find((p) => p.id === previewTargetId) ?? target;

    return generatePersonBiography(
      previewPerson,
      sampleSet.persons,
      sampleSet.graphIndex,
      {
        clanSurname: sampleSet.clanSurname,
        format: {
          template: draft,
          lineageStyle,
          biographyPunctuation,
          childrenPunctuation,
          birthDateFormat,
          deathDateFormat,
        },
      },
    );
  }, [
    sampleSet,
    effectiveRole,
    draft,
    lineageStyle,
    biographyPunctuation,
    childrenPunctuation,
    birthDateFormat,
    deathDateFormat,
  ]);

  const isSpouseTab =
    effectiveRole === 'spouse' ||
    effectiveRole === 'maleSpouse' ||
    effectiveRole === 'femaleSpouse';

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

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      size="3xl"
      ariaLabel="调整传记内容与顺序"
    >
      <ModalHeader
        icon={<SlidersHorizontal size={16} />}
        title="调整传记内容与顺序"
        subtitle="勾选需要展示的条目，拖拽或点上下移调整先后顺序，可为纯值项定制前缀（≤6字）"
        onClose={onClose}
      />

      {/* 顶栏：角色 Tab + 按性别拆分 + 重置 */}
      <div className="px-6 py-2.5 border-b border-border bg-[var(--surface-subtle)] flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div role="tablist" aria-label="传记角色模板" className="inline-flex items-center gap-1 p-0.5 rounded-lg border border-border bg-card">
          {tabs.map((tab) => {
            const active = tab.role === effectiveRole;
            const enabledCount = countEnabledTemplateItems(draft[tab.role]);
            return (
              <button
                key={tab.role}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveRole(tab.role)}
                className={`h-7 px-3 rounded-md text-[12px] font-medium transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-2xs'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`text-[11px] tabular-nums ${
                    active ? 'text-primary-foreground/85' : 'text-muted-foreground/80'
                  }`}
                >
                  {enabledCount}/{draft[tab.role].length}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-[12px] text-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={draft.splitByGender}
              onChange={(e) => handleToggleSplitByGender(e.target.checked)}
              className="rounded border-border text-primary focus:ring-primary"
            />
            <span>按性别分别配置</span>
          </label>
          <button
            type="button"
            onClick={handleReset}
            className="h-7 px-2.5 rounded-md border border-border bg-card text-[12px] text-muted-foreground hover:text-foreground hover:border-foreground/30 transition-colors cursor-pointer inline-flex items-center gap-1"
          >
            <RotateCcw size={12} />
            <span>重置为当前体例默认</span>
          </button>
        </div>
      </div>

      {/* 主体：左侧条目配置列表 + 右侧实时样张预览 */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
        {/* 左侧配置列表 */}
        <div className="flex-[1.35] min-w-0 min-h-0 flex flex-col border-b md:border-b-0 md:border-r border-border">
          <div className="grid grid-cols-[24px_24px_1fr_116px_76px] items-center gap-2 px-4 py-2 text-[11px] font-medium text-muted-foreground border-b border-border/70 bg-[var(--surface-subtle)]/50 shrink-0">
            <span />
            <span>启用</span>
            <span>条目内容</span>
            <span>前缀（≤6字）</span>
            <span className="text-right">排序</span>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-border/50 px-2 py-1">
            {activeItems.map((item, idx) => {
              const meta = BIOGRAPHY_ITEM_META[item.key];
              const prefixable = isBiographyItemPrefixable(item.key);
              const isDragOver = dragOverIndex === idx && dragIndex !== idx;
              return (
                <div
                  key={item.key}
                  draggable
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragOverIndex !== idx) setDragOverIndex(idx);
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
                  className={`grid grid-cols-[24px_24px_1fr_116px_76px] items-center gap-2 px-2 py-1.5 rounded-md transition-colors ${
                    isDragOver
                      ? 'bg-primary/10 ring-1 ring-primary/40'
                      : 'hover:bg-[var(--surface-subtle)]/70'
                  } ${!item.enabled ? 'opacity-60' : ''}`}
                >
                  <span
                    title="拖拽排序"
                    className="inline-flex items-center justify-center text-muted-foreground/60 hover:text-foreground cursor-grab active:cursor-grabbing"
                  >
                    <GripVertical size={14} />
                  </span>

                  <input
                    type="checkbox"
                    aria-label={`启用${meta.label}`}
                    checked={item.enabled}
                    onChange={(e) =>
                      updateActiveItems((list) => {
                        list[idx].enabled = e.target.checked;
                        return list;
                      })
                    }
                    className="rounded border-border text-primary focus:ring-primary cursor-pointer"
                  />

                  <div className="min-w-0">
                    <div className="text-[13px] font-medium text-foreground truncate">
                      {meta.label}
                    </div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {meta.description}
                    </div>
                  </div>

                  <div>
                    {prefixable ? (
                      <input
                        type="text"
                        maxLength={6}
                        value={item.prefix ?? ''}
                        disabled={!item.enabled}
                        placeholder="无前缀"
                        aria-label={`${meta.label}前缀`}
                        onChange={(e) => {
                          const val = e.target.value.slice(0, 6);
                          updateActiveItems((list) => {
                            list[idx].prefix = val;
                            return list;
                          });
                        }}
                        className="w-full h-7 px-2 rounded-md border border-border bg-background text-[12px] text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
                      />
                    ) : (
                      <span className="inline-block px-2 py-0.5 rounded bg-[var(--surface-subtle)] text-[11px] text-muted-foreground">
                        {meta.fixedFormatHint ?? '固定格式'}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-1">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, idx - 1)}
                      aria-label={`上移${meta.label}`}
                      title="上移"
                      className="w-6 h-6 rounded border border-border/80 bg-card inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground/30 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowUp size={12} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeItems.length - 1}
                      onClick={() => handleMove(idx, idx + 1)}
                      aria-label={`下移${meta.label}`}
                      title="下移"
                      className="w-6 h-6 rounded border border-border/80 bg-card inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-foreground/30 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowDown size={12} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* 右侧实时样张预览 */}
        <aside className="flex-1 min-w-0 bg-[var(--surface-subtle)]/40 p-4 flex flex-col gap-3 overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12px] font-semibold text-foreground">
              实时样张预览
            </span>
            <span className="text-[11px] text-muted-foreground">
              {isSpouseTab ? '展示配偶嵌入主脉时的效果' : '展示典型族人成书效果'}
            </span>
          </div>

          <div
            data-testid="biography-template-live-preview"
            className="rounded-xl border border-border bg-card p-4 shadow-2xs"
          >
            <div className="text-[14px] leading-[1.85] text-foreground font-serif tracking-[0.02em] break-words">
              {previewText || '（当前未启用任何可输出条目）'}
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-background/80 p-3 text-[11.5px] leading-relaxed text-muted-foreground space-y-1.5">
            <div className="font-medium text-foreground/90">生成保护说明</div>
            <p>
              • 在世未成年人（&lt;18岁）始终仅输出身份头与出生年份，不受模板配置覆盖。
            </p>
            <p>
              • 手机、微信、邮箱与联系地址属于敏感字段，默认不进入谱书传记。
            </p>
            <p>
              • 缺项自动省略且不产生空括号；绝不因无子女记录自动推断「无嗣」。
            </p>
          </div>
        </aside>
      </div>

      <ModalFooter>
        <button
          type="button"
          onClick={onClose}
          className="h-8 px-3.5 rounded-lg border border-border bg-card text-[13px] text-foreground hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="h-8 px-4 rounded-lg bg-primary text-primary-foreground text-[13px] font-medium hover:bg-primary/90 transition-colors cursor-pointer"
        >
          确定应用
        </button>
      </ModalFooter>
    </ModalShell>
  );
};

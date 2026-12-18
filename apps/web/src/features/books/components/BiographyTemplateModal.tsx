import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  RotateCcw,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import type {
  BookBiographyItemConfig,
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
  BIOGRAPHY_ITEM_META,
  countEnabledTemplateItems,
  getBiographyPreviewSampleSet,
  getDefaultBiographyTemplate,
  type BiographyProfileRole,
  type ResolvedBiographyTemplate,
} from '../../lineage/domain/biographyTemplate';
import { generatePersonBiographyRuns } from '../../lineage/domain/personBiographyGenerator';

export interface BiographyTemplateModalProps {
  open: boolean;
  onClose: () => void;
  lineageStyle: BookLineageStyle;
  initialTemplate: ResolvedBiographyTemplate;
  childrenPunctuation: BookPunctuationStyle;
  onSave: (next: BookBiographyTemplate) => void;
}

const TWO_ROLE_TABS: ReadonlyArray<{
  role: BiographyProfileRole;
  label: string;
}> = [
  { role: 'member', label: '人物行传设置' },
  { role: 'spouse', label: '配偶行传设置' },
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

const QUICK_AFFIX_PRESETS: Record<'prefix' | 'suffix', readonly string[]> = {
  prefix: ['字', '号', '常用名', '出生地', '生于', '殁于', '卒', '享年', '谥', '葬', '安葬于'],
  suffix: ['生', '殁', '卒', '岁', '，', '。', '；', '：'],
};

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

const CompactToggle: React.FC<{
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}> = ({ label, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="inline-flex items-center gap-1.5 text-[11.5px] text-muted-foreground hover:text-foreground cursor-pointer select-none shrink-0"
  >
    <span>{label}：</span>
    <span
      className={`relative inline-flex h-[18px] w-[34px] items-center rounded-full transition-colors ${
        checked ? 'bg-primary' : 'bg-muted-foreground/30'
      }`}
    >
      <span
        className={`text-[9.5px] font-medium leading-none select-none ${
          checked
            ? 'ml-1.5 text-primary-foreground'
            : 'ml-auto mr-1.5 text-white'
        }`}
      >
        {checked ? '是' : '否'}
      </span>
      <span
        className={`absolute top-[2px] h-[14px] w-[14px] rounded-full bg-white shadow-2xs transition-transform ${
          checked ? 'translate-x-[18px]' : 'translate-x-[2px]'
        }`}
      />
    </span>
  </button>
);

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
  const [editingAffix, setEditingAffix] = useState<{
    key: BookBiographyItemConfig['key'];
    side: 'prefix' | 'suffix';
  } | null>(null);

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

  const handleToggleSplitByGender = (nextSplit: boolean) => {
    setDraft((prev) => {
      if (nextSplit) {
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
        spouse: prev.maleSpouse.map((i) => ({ ...i })),
      };
    });
    setActiveRole(nextSplit ? 'maleMember' : 'member');
    setEditingAffix(null);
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

  const handleReset = () => {
    const fresh = getDefaultBiographyTemplate(lineageStyle);
    fresh.overrideManualBiography = draft.overrideManualBiography;
    setDraft(fresh);
    setActiveRole('member');
    setEditingAffix(null);
  };

  const sampleSet = useMemo(() => getBiographyPreviewSampleSet(), []);

  const previewTarget = useMemo(() => {
    const idMap: Record<BiographyProfileRole, { personId: string; title: string }> = {
      member: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: '人物行传实时预览（示范：陈贵文）',
      },
      spouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: '含配偶行传实时预览（示范：陈贵文及配偶李秀兰）',
      },
      maleMember: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: '男性族人实时预览（示范：陈贵文）',
      },
      femaleMember: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: '女性族人实时预览（示范：陈明兰）',
      },
      maleSpouse: {
        personId: sampleSet.rolePersonIds.femaleMember,
        title: '含男性配偶实时预览（示范：陈明兰及配偶张建国）',
      },
      femaleSpouse: {
        personId: sampleSet.rolePersonIds.maleMember,
        title: '含女性配偶实时预览（示范：陈贵文及配偶李秀兰）',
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
  }, [sampleSet, previewTarget.personId, draft, lineageStyle, childrenPunctuation]);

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
      className="max-w-[880px]"
    >
      <ModalHeader
        title="行传设置"
        subtitle="按项调整顺序、前/后拼接词及换行、空格、加粗、隐藏开关（仅作用于当前谱书）"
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
                    setEditingAffix(null);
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
          {activeItems.map((item, idx) => {
            const meta = BIOGRAPHY_ITEM_META[item.key];
            const isDragging = dragIndex === idx;
            const isDragOver = dragOverIndex === idx && dragIndex !== idx;
            const isHidden = !item.enabled;
            const hasPrefix = Boolean(item.prefix?.trim());
            const hasSuffix = Boolean(item.suffix?.trim());
            const editingSide =
              editingAffix?.key === item.key ? editingAffix.side : null;

            return (
              <div
                key={item.key}
                draggable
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
                className={`rounded-lg border transition-colors ${
                  isDragOver
                    ? 'border-primary bg-primary/[0.06]'
                    : isHidden
                      ? 'border-border/50 bg-muted/30 opacity-65'
                      : 'border-border/75 bg-card'
                } ${isDragging ? 'opacity-40' : ''}`}
              >
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2">
                  {/* 拖拽手柄 + 上下箭头 */}
                  <div className="flex items-center gap-0.5 shrink-0">
                    <GripVertical
                      size={14}
                      className="text-muted-foreground/50 cursor-grab shrink-0 mr-0.5"
                    />
                    <button
                      type="button"
                      disabled={idx === 0}
                      aria-label={`上移${meta.label}`}
                      onClick={() => handleMove(idx, idx - 1)}
                      className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ArrowUp size={13} />
                    </button>
                    <button
                      type="button"
                      disabled={idx === activeItems.length - 1}
                      aria-label={`下移${meta.label}`}
                      onClick={() => handleMove(idx, idx + 1)}
                      className="p-1 rounded text-primary/80 hover:text-primary hover:bg-primary/10 disabled:opacity-25 disabled:pointer-events-none cursor-pointer"
                    >
                      <ArrowDown size={13} />
                    </button>
                  </div>

                  {/* 字段名 + 行内前后拼接词实时预览 */}
                  <div
                    className="min-w-[140px] flex-1 flex items-center gap-1 text-[13px] truncate"
                    title={meta.description}
                  >
                    {hasPrefix && (
                      <span className="text-muted-foreground/80 font-normal">
                        {item.prefix} +
                      </span>
                    )}
                    <span
                      className={`truncate ${
                        item.bold ? 'font-bold text-foreground' : 'font-semibold text-foreground'
                      }`}
                    >
                      {meta.label}
                    </span>
                    {hasSuffix && (
                      <span className="text-muted-foreground/80 font-normal">
                        + {item.suffix}
                      </span>
                    )}
                  </div>

                  {/* 四个排版/显隐开关 */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <CompactToggle
                      label="换行"
                      checked={Boolean(item.newline)}
                      onChange={(next) => handlePatchItem(idx, { newline: next })}
                    />
                    <CompactToggle
                      label="空格"
                      checked={Boolean(item.space)}
                      onChange={(next) => handlePatchItem(idx, { space: next })}
                    />
                    <CompactToggle
                      label="加粗"
                      checked={Boolean(item.bold)}
                      onChange={(next) => handlePatchItem(idx, { bold: next })}
                    />
                    <CompactToggle
                      label="隐藏"
                      checked={isHidden}
                      onChange={(hide) => handlePatchItem(idx, { enabled: !hide })}
                    />
                  </div>

                  {/* 前拼接词 / 后拼接词 按钮 */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setEditingAffix((prev) =>
                          prev?.key === item.key && prev.side === 'prefix'
                            ? null
                            : { key: item.key, side: 'prefix' },
                        )
                      }
                      className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer ${
                        editingSide === 'prefix'
                          ? 'bg-primary text-primary-foreground ring-2 ring-primary/30'
                          : hasPrefix
                            ? 'bg-primary/90 text-primary-foreground hover:bg-primary'
                            : 'bg-primary/12 text-primary hover:bg-primary/20'
                      }`}
                    >
                      前拼接词
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setEditingAffix((prev) =>
                          prev?.key === item.key && prev.side === 'suffix'
                            ? null
                            : { key: item.key, side: 'suffix' },
                        )
                      }
                      className={`h-7 px-2.5 rounded-md text-[11.5px] font-medium transition-colors cursor-pointer ${
                        editingSide === 'suffix'
                          ? 'bg-primary text-primary-foreground ring-2 ring-primary/30'
                          : hasSuffix
                            ? 'bg-primary/90 text-primary-foreground hover:bg-primary'
                            : 'bg-primary/12 text-primary hover:bg-primary/20'
                      }`}
                    >
                      后拼接词
                    </button>
                  </div>
                </div>

                {/* 展开的前/后拼接词行内编辑条 */}
                {editingSide && (
                  <div className="px-3 pb-2.5 pt-2 border-t border-border/60 bg-[var(--surface-subtle)]/70 rounded-b-lg flex flex-wrap items-center gap-2">
                    <span className="text-[11.5px] font-medium text-foreground shrink-0">
                      {editingSide === 'prefix' ? '前拼接词：' : '后拼接词：'}
                    </span>
                    <input
                      type="text"
                      autoFocus
                      maxLength={12}
                      value={(editingSide === 'prefix' ? item.prefix : item.suffix) ?? ''}
                      onChange={(e) =>
                        handlePatchItem(idx, {
                          [editingSide]: e.target.value.slice(0, 12),
                        })
                      }
                      placeholder={
                        editingSide === 'prefix'
                          ? '如：字、出生地、生于、享年'
                          : '如：生、殁、岁、，、。'
                      }
                      className="h-7 w-44 px-2 rounded-md border border-border bg-card text-[12px] text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <div className="flex flex-wrap items-center gap-1">
                      {QUICK_AFFIX_PRESETS[editingSide].map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() =>
                            handlePatchItem(idx, { [editingSide]: chip })
                          }
                          className="h-6 px-2 rounded border border-border/80 bg-card hover:bg-primary/10 hover:border-primary/40 text-[11px] text-foreground cursor-pointer"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => handlePatchItem(idx, { [editingSide]: '' })}
                      className="h-6 px-2 rounded text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer ml-auto"
                    >
                      清空
                    </button>
                    <button
                      type="button"
                      aria-label="收起拼接词编辑"
                      onClick={() => setEditingAffix(null)}
                      className="p-1 rounded text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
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
              <span className="text-muted-foreground">（当前配置下无输出内容）</span>
            )}
          </div>
        </div>
      </div>

      <ModalFooter>
        <button
          type="button"
          onClick={handleReset}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border bg-background hover:bg-muted/60 text-[12.5px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer mr-auto"
        >
          <RotateCcw size={13} />
          <span>恢复默认规范序</span>
        </button>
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

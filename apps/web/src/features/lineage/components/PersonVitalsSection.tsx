import React from 'react';
import type { PersonDto } from '../api';
import {
  formatVitalGenderText,
  getPersonDateDisplay,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
} from '../utils/personDisplay';
import { PersonEditableItem } from './PersonEditableItem';
import { PersonSectionCard } from './PersonSectionCard';

interface PersonVitalsSectionProps {
  person: PersonDto;
  displayName: string;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onEditName: () => void;
  onEditGender: () => void;
  onEditBirth: () => void;
  onEditDeath: () => void;
  onEditBurial: () => void;
  readOnly?: boolean;
}

function formatGenerationWordSubline(word?: string | null): string {
  const trimmed = word?.trim();
  if (!trimmed) return '';
  return trimmed.endsWith('字辈') ? trimmed : `${trimmed}字辈`;
}

function formatEventSummary(
  dateText: string,
  placeText: string,
  descText: string,
): string {
  return [dateText, placeText, descText].filter(Boolean).join(' · ');
}

/**
 * `[基本资料]` 分区卡片（原「重要资料」）：
 * 采用与设置页/小程序一致的单行模式（左标签 + 右纯文本，点击整行弹窗编辑）。
 * 在世人物隐藏安葬；已故人物展示姓名、性别、出生、死亡、安葬共 5 行。
 */
export const PersonVitalsSection: React.FC<PersonVitalsSectionProps> = ({
  person,
  displayName,
  collapsed,
  onToggleCollapse,
  onEditName,
  onEditGender,
  onEditBirth,
  onEditDeath,
  onEditBurial,
  readOnly = false,
}) => {
  const generationWordText = formatGenerationWordSubline(person.generationWord);
  const nameSummary = [displayName || '未填写', generationWordText]
    .filter(Boolean)
    .join(' · ');

  const birthEv = getPersonVitalEvent(person, 'birth');
  const birthSummary = formatEventSummary(
    getPersonDateDisplay(person, 'birth').trim(),
    getPersonPlaceDisplay(person, 'birth').trim(),
    birthEv?.description?.trim() || '',
  );

  const deathEv = getPersonVitalEvent(person, 'death');
  const deathSummary = formatEventSummary(
    getPersonDateDisplay(person, 'death').trim(),
    getPersonPlaceDisplay(person, 'death').trim(),
    deathEv?.cause?.trim() || deathEv?.description?.trim() || '',
  );

  const burialEv = getPersonVitalEvent(person, 'burial');
  const burialSummary = formatEventSummary(
    getPersonDateDisplay(person, 'burial').trim(),
    getPersonPlaceDisplay(person, 'burial').trim(),
    burialEv?.description?.trim() || '',
  );

  const renderRow = ({
    testId,
    label,
    value,
    emptyText = '未填写',
    ariaLabel,
    onClick,
  }: {
    testId: string;
    label: string;
    value: string;
    emptyText?: string;
    ariaLabel: string;
    onClick: () => void;
  }) => {
    const isEmpty = !value;
    return (
      <PersonEditableItem
        testId={testId}
        readOnly={readOnly}
        onClick={onClick}
        ariaLabel={ariaLabel}
      >
        <div className="flex items-baseline gap-2.5 min-w-0">
          <span className="w-12 shrink-0 text-[12px] text-muted-foreground truncate">
            {label}
          </span>
          <span
            className={
              isEmpty
                ? 'min-w-0 flex-1 text-[14px] text-muted-foreground/70 truncate'
                : 'min-w-0 flex-1 text-[14px] font-medium text-foreground truncate tabular-nums'
            }
          >
            {isEmpty ? emptyText : value}
          </span>
        </div>
      </PersonEditableItem>
    );
  };

  return (
    <PersonSectionCard
      testId="section-card-vitals"
      title="基本资料"
      collapsed={collapsed}
      onToggleCollapse={onToggleCollapse}
    >
      <div className="space-y-0.5">
        {renderRow({
          testId: 'vital-cell-name',
          label: '姓名',
          value: displayName ? nameSummary : '',
          ariaLabel: '编辑姓名',
          onClick: onEditName,
        })}

        {renderRow({
          testId: 'vital-cell-gender',
          label: '性别',
          value: formatVitalGenderText(person.sex),
          ariaLabel: '编辑性别',
          onClick: onEditGender,
        })}

        {renderRow({
          testId: 'vital-cell-birth',
          label: '出生',
          value: birthSummary,
          ariaLabel: '编辑出生信息',
          onClick: onEditBirth,
        })}

        {person.isLiving
          ? renderRow({
              testId: 'vital-cell-death',
              label: '状态',
              value: '在世',
              ariaLabel: '编辑在世状态或录入去世信息',
              onClick: onEditDeath,
            })
          : renderRow({
              testId: 'vital-cell-death',
              label: '死亡',
              value: deathSummary,
              ariaLabel: '编辑死亡信息',
              onClick: onEditDeath,
            })}

        {!person.isLiving &&
          renderRow({
            testId: 'vital-cell-burial',
            label: '安葬',
            value: burialSummary,
            ariaLabel: '编辑安葬信息',
            onClick: onEditBurial,
          })}
      </div>
    </PersonSectionCard>
  );
};

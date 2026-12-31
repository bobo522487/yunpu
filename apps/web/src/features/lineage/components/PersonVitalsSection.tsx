import React, { useEffect, useId, useRef, useState } from 'react';
import type { PersonDto } from '../api';
import {
  isAttachedSpouseNode,
  type LineageGraphIndex,
} from '../domain/lineageGraphIndex';
import type { PersonAggregateMutation } from '../domain/lineageSession';
import {
  buildVitalGenderMutation,
  buildVitalNameMutation,
} from '../domain/personVitalMutations';
import type { PersonGender } from '../types';
import { composeDisplayName } from '../utils/nameUtils';
import {
  getPersonDateDisplay,
  getPersonGender,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
  resolvePersonDisplayName,
} from '../utils/personDisplay';
import {
  INSPECTOR_INPUT_CLASS,
  InspectorDrillButton,
  InspectorPropertyRow,
  InspectorSection,
  InspectorSegmentedControl,
} from './PersonInspectorPrimitives';

interface PersonVitalsSectionProps {
  person: PersonDto;
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  onSaveVitalMutation: (
    mutation: PersonAggregateMutation,
  ) => Promise<boolean> | void;
  onEditBirth: () => void;
  onEditDeath: () => void;
  onEditBurial: () => void;
  readOnly?: boolean;
}

const GENDER_OPTIONS: ReadonlyArray<{ value: PersonGender; label: string }> = [
  { value: 'male', label: '男' },
  { value: 'female', label: '女' },
];

type LivingStatus = 'living' | 'deceased';

const LIVING_OPTIONS: ReadonlyArray<{ value: LivingStatus; label: string }> = [
  { value: 'living', label: '在世' },
  { value: 'deceased', label: '已故' },
];

function formatEventSummary(
  dateText: string,
  placeText: string,
  descText: string,
): string {
  return [dateText, placeText, descText].filter(Boolean).join(' · ');
}

/**
 * NocoDB 风格「基本资料」扁平属性分组（ADR-0198）：
 * - 姓名默认合并展示，点击原地展开「姓氏」「名字」两框，失焦离开整体或回车保存收起，Escape 回滚；
 * - 个人详情隐藏「字辈」（后端/搜索/书稿/GEDCOM 字段保持兼容不清除）；
 * - 性别仅提供「男 / 女」两项，存量 unknown/other 呈未选中态；
 * - 出生、死亡、安葬采用右侧下钻触发按钮，点击原地进入面板子视图。
 */
export const PersonVitalsSection: React.FC<PersonVitalsSectionProps> = ({
  person,
  clanSurname = '',
  graphIndex,
  onSaveVitalMutation,
  onEditBirth,
  onEditDeath,
  onEditBurial,
  readOnly = false,
}) => {
  const surnameId = useId();
  const givenNameId = useId();
  const nameGroupRef = useRef<HTMLDivElement | null>(null);
  const surnameInputRef = useRef<HTMLInputElement | null>(null);
  const skipNextBlurCommitRef = useRef(false);

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const mergedDisplayName = graphIndex
    ? resolvePersonDisplayName(person, clanSurname, graphIndex)
    : composeDisplayName(
        resolvedInitialSurname || undefined,
        resolvedInitialGivenName,
      ) || '未命名';

  const [isEditingName, setIsEditingName] = useState(false);
  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
    setIsEditingName(false);
    skipNextBlurCommitRef.current = false;
  }, [person.id, resolvedInitialSurname, resolvedInitialGivenName]);

  useEffect(() => {
    if (isEditingName) {
      surnameInputRef.current?.focus();
    }
  }, [isEditingName]);

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
  }): Promise<boolean> => {
    if (readOnly || saving) return false;
    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      setIsEditingName(false);
      return true;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
    });
    if (!built.ok) {
      setNameError(built.error);
      skipNextBlurCommitRef.current = false;
      return false;
    }

    setNameError(null);
    setSaving(true);
    try {
      const result = await onSaveVitalMutation(built.mutation);
      if (result === false) {
        skipNextBlurCommitRef.current = false;
        return false;
      }
      setIsEditingName(false);
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleEnterNameEdit = () => {
    if (readOnly || saving) return;
    skipNextBlurCommitRef.current = false;
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
    setIsEditingName(true);
  };

  const handleNameGroupBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    const nextFocused = e.relatedTarget as Node | null;
    if (nextFocused && nameGroupRef.current?.contains(nextFocused)) {
      return;
    }
    if (skipNextBlurCommitRef.current) {
      skipNextBlurCommitRef.current = false;
      return;
    }
    void commitNameFields();
  };

  const handleGenderChange = async (nextGender: PersonGender) => {
    if (readOnly || saving || nextGender === currentGender) return;
    setSaving(true);
    try {
      await onSaveVitalMutation(buildVitalGenderMutation(nextGender));
    } finally {
      setSaving(false);
    }
  };

  const handleLivingChange = async (nextStatus: LivingStatus) => {
    if (readOnly || saving || nextStatus === currentLiving) return;
    setSaving(true);
    try {
      await onSaveVitalMutation({
        person: { isLiving: nextStatus === 'living' },
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      skipNextBlurCommitRef.current = true;
      void commitNameFields();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skipNextBlurCommitRef.current = true;
      setSurname(resolvedInitialSurname);
      setGivenName(resolvedInitialGivenName);
      setNameError(null);
      setIsEditingName(false);
    }
  };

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

  return (
    <InspectorSection testId="section-vitals" title="基本资料">
      {isEditingName ? (
        <div
          ref={nameGroupRef}
          data-testid="vital-name-editor"
          onBlur={handleNameGroupBlur}
          className="flex flex-col gap-2 min-w-0"
        >
          <InspectorPropertyRow label="姓氏" htmlFor={surnameId}>
            <input
              ref={surnameInputRef}
              id={surnameId}
              type="text"
              data-testid="vital-input-surname"
              value={surname}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setSurname(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow label="名字" htmlFor={givenNameId}>
            <input
              id={givenNameId}
              type="text"
              data-testid="vital-input-name"
              value={givenName}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setGivenName(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </InspectorPropertyRow>
        </div>
      ) : (
        <InspectorPropertyRow label="姓名">
          {readOnly ? (
            <div
              data-testid="vital-name-display"
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground"
            >
              <span className="truncate">{mergedDisplayName}</span>
            </div>
          ) : (
            <button
              type="button"
              data-testid="vital-name-display"
              aria-label="编辑姓名"
              disabled={saving}
              onClick={handleEnterNameEdit}
              className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground text-left transition-colors cursor-text hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:opacity-60 disabled:cursor-not-allowed"
            >
              <span className="truncate">{mergedDisplayName}</span>
            </button>
          )}
        </InspectorPropertyRow>
      )}

      {nameError && (
        <p role="alert" className="text-[12px] text-destructive pl-[80px]">
          {nameError}
        </p>
      )}

      <InspectorPropertyRow label="性别">
        <InspectorSegmentedControl
          testId="vital-segment-gender"
          ariaLabel="性别"
          value={currentGender}
          options={GENDER_OPTIONS}
          disabled={readOnly || saving}
          onChange={(next) => void handleGenderChange(next)}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow label="状态">
        <InspectorSegmentedControl
          testId="vital-segment-living"
          ariaLabel="在世状态"
          value={currentLiving}
          options={LIVING_OPTIONS}
          disabled={readOnly || saving}
          onChange={(next) => void handleLivingChange(next)}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow label="出生">
        <InspectorDrillButton
          testId="vital-cell-birth"
          value={birthSummary}
          placeholder="未填写"
          ariaLabel="编辑出生信息"
          readOnly={readOnly}
          onClick={onEditBirth}
        />
      </InspectorPropertyRow>

      {!person.isLiving && (
        <>
          <InspectorPropertyRow label="死亡">
            <InspectorDrillButton
              testId="vital-cell-death"
              value={deathSummary}
              placeholder="未填写"
              ariaLabel="编辑死亡信息"
              readOnly={readOnly}
              onClick={onEditDeath}
            />
          </InspectorPropertyRow>

          <InspectorPropertyRow label="安葬">
            <InspectorDrillButton
              testId="vital-cell-burial"
              value={burialSummary}
              placeholder="未填写"
              ariaLabel="编辑安葬信息"
              readOnly={readOnly}
              onClick={onEditBurial}
            />
          </InspectorPropertyRow>
        </>
      )}
    </InspectorSection>
  );
};

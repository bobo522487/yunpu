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
 * - 姓名默认合并显示，点击原地展开「姓氏 / 名字」双输入框，整体失焦或回车保存收起，Escape 回滚收起；
 * - 性别（仅男 / 女，存量未知或其它呈未选中）与在世状态采用紧凑分段控件，点选即保存；
 * - 出生、死亡、安葬采用右侧下钻触发按钮，点击原地进入面板子视图；
 * - 在世人物隐藏死亡与安葬行，切为已故后自动显露。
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
  const nameEditorRef = useRef<HTMLDivElement>(null);
  const surnameInputRef = useRef<HTMLInputElement>(null);
  const skipBlurCommitRef = useRef(false);

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const mergedDisplayName = graphIndex
    ? resolvePersonDisplayName(person, clanSurname, graphIndex)
    : composeDisplayName(resolvedInitialSurname, resolvedInitialGivenName);
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const [isEditingName, setIsEditingName] = useState(false);
  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setNameError(null);
  }, [person.id, resolvedInitialSurname, resolvedInitialGivenName]);

  useEffect(() => {
    setIsEditingName(false);
    skipBlurCommitRef.current = false;
  }, [person.id]);

  useEffect(() => {
    if (isEditingName) {
      skipBlurCommitRef.current = false;
      surnameInputRef.current?.focus();
    }
  }, [isEditingName]);

  const commitNameFields = async (closeOnSuccess: boolean) => {
    if (readOnly || saving) return;
    const nextSurname = surname.trim();
    const nextGivenName = givenName.trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim()
    ) {
      setNameError(null);
      if (closeOnSuccess) {
        skipBlurCommitRef.current = true;
        setIsEditingName(false);
      }
      return;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
    });
    if (!built.ok) {
      setNameError(built.error);
      return;
    }

    setNameError(null);
    setSaving(true);
    try {
      const result = await onSaveVitalMutation(built.mutation);
      if (closeOnSuccess && result !== false) {
        skipBlurCommitRef.current = true;
        setIsEditingName(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleNameGroupBlur = (e: React.FocusEvent<HTMLDivElement>) => {
    if (skipBlurCommitRef.current) {
      skipBlurCommitRef.current = false;
      return;
    }
    const nextTarget = e.relatedTarget as Node | null;
    if (nextTarget && nameEditorRef.current?.contains(nextTarget)) {
      return;
    }
    void commitNameFields(true);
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
      void commitNameFields(true);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      skipBlurCommitRef.current = true;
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
      <InspectorPropertyRow
        label="姓名"
        htmlFor={isEditingName ? surnameId : undefined}
      >
        {isEditingName ? (
          <div
            ref={nameEditorRef}
            data-testid="vital-name-editor"
            onBlur={handleNameGroupBlur}
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-1.5 min-w-0"
          >
            <input
              ref={surnameInputRef}
              id={surnameId}
              type="text"
              data-testid="vital-input-surname"
              aria-label="姓氏"
              placeholder="姓氏"
              value={surname}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setSurname(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
            <input
              id={givenNameId}
              type="text"
              data-testid="vital-input-name"
              aria-label="名字"
              placeholder="名字"
              value={givenName}
              disabled={readOnly || saving}
              maxLength={64}
              onChange={(e) => setGivenName(e.target.value)}
              onKeyDown={handleInputKeyDown}
              className={INSPECTOR_INPUT_CLASS}
            />
          </div>
        ) : readOnly ? (
          <div
            data-testid="vital-cell-name"
            className="h-8 w-full rounded-[8px] border border-[#E7E7E9]/70 dark:border-border/70 bg-[#FAFAFB] dark:bg-muted/30 px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground"
          >
            <span className="truncate">{mergedDisplayName}</span>
          </div>
        ) : (
          <button
            type="button"
            data-testid="vital-cell-name"
            aria-label="编辑姓名"
            disabled={saving}
            onClick={() => {
              setSurname(resolvedInitialSurname);
              setGivenName(resolvedInitialGivenName);
              setNameError(null);
              setIsEditingName(true);
            }}
            className="h-8 w-full rounded-[8px] border border-[#E7E7E9] dark:border-border bg-white dark:bg-card px-2.5 flex items-center min-w-0 text-[13px] font-medium text-[#1F293A] dark:text-foreground text-left transition-colors cursor-pointer hover:border-[#D1D5DB] hover:bg-[#FAFAFB] dark:hover:bg-[var(--surface-hover)] focus-visible:outline-none focus-visible:border-primary focus-visible:ring-1 focus-visible:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-55"
          >
            <span className="truncate">{mergedDisplayName}</span>
          </button>
        )}
      </InspectorPropertyRow>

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

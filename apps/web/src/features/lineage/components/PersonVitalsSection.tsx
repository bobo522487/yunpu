import React, { useEffect, useId, useState } from 'react';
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
import {
  getPersonDateDisplay,
  getPersonGender,
  getPersonGivenName,
  getPersonPlaceDisplay,
  getPersonVitalEvent,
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
  { value: 'unknown', label: '未知' },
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
 * - 姓氏、名字、字辈采用 32px 行内输入框，失焦或回车自动保存；
 * - 性别与状态采用紧凑分段控件，点选即保存；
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
  const genWordId = useId();

  const resolvedInitialSurname =
    graphIndex && isAttachedSpouseNode(graphIndex, person.id)
      ? person.surname || ''
      : person.surname || clanSurname || '';
  const resolvedInitialGivenName = getPersonGivenName(person);
  const resolvedInitialGenWord = person.generationWord ?? '';
  const currentGender = getPersonGender(person);
  const currentLiving: LivingStatus = person.isLiving ? 'living' : 'deceased';

  const [surname, setSurname] = useState(resolvedInitialSurname);
  const [givenName, setGivenName] = useState(resolvedInitialGivenName);
  const [generationWord, setGenerationWord] = useState(resolvedInitialGenWord);
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setSurname(resolvedInitialSurname);
    setGivenName(resolvedInitialGivenName);
    setGenerationWord(resolvedInitialGenWord);
    setNameError(null);
  }, [
    person.id,
    resolvedInitialSurname,
    resolvedInitialGivenName,
    resolvedInitialGenWord,
  ]);

  const commitNameFields = async (overrides?: {
    surname?: string;
    givenName?: string;
    generationWord?: string;
  }) => {
    if (readOnly || saving) return;
    const nextSurname = (overrides?.surname ?? surname).trim();
    const nextGivenName = (overrides?.givenName ?? givenName).trim();
    const nextGenWord = (overrides?.generationWord ?? generationWord).trim();

    if (
      nextSurname === resolvedInitialSurname.trim() &&
      nextGivenName === resolvedInitialGivenName.trim() &&
      nextGenWord === resolvedInitialGenWord.trim()
    ) {
      setNameError(null);
      return;
    }

    const built = buildVitalNameMutation(person, {
      surname: nextSurname,
      name: nextGivenName,
      generationWord: nextGenWord,
    });
    if (!built.ok) {
      setNameError(built.error);
      return;
    }

    setNameError(null);
    setSaving(true);
    try {
      await onSaveVitalMutation(built.mutation);
    } finally {
      setSaving(false);
    }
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
      e.currentTarget.blur();
    } else if (e.key === 'Escape') {
      setSurname(resolvedInitialSurname);
      setGivenName(resolvedInitialGivenName);
      setGenerationWord(resolvedInitialGenWord);
      setNameError(null);
      e.currentTarget.blur();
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
      <InspectorPropertyRow label="姓氏" htmlFor={surnameId}>
        <input
          id={surnameId}
          type="text"
          data-testid="vital-input-surname"
          value={surname}
          disabled={readOnly || saving}
          placeholder="未填写"
          maxLength={64}
          onChange={(e) => setSurname(e.target.value)}
          onBlur={() => void commitNameFields()}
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
          placeholder="未填写"
          maxLength={64}
          onChange={(e) => setGivenName(e.target.value)}
          onBlur={() => void commitNameFields()}
          onKeyDown={handleInputKeyDown}
          className={INSPECTOR_INPUT_CLASS}
        />
      </InspectorPropertyRow>

      <InspectorPropertyRow label="字辈" htmlFor={genWordId}>
        <input
          id={genWordId}
          type="text"
          data-testid="vital-input-generation-word"
          value={generationWord}
          disabled={readOnly || saving}
          placeholder="未填写"
          maxLength={32}
          onChange={(e) => setGenerationWord(e.target.value)}
          onBlur={() => void commitNameFields()}
          onKeyDown={handleInputKeyDown}
          className={INSPECTOR_INPUT_CLASS}
        />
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

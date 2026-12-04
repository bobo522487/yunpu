import React, { useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  ModalBody,
  ModalFooter,
  ModalHeader,
  ModalShell,
} from '@/components/ui/modal';
import { cn } from '../../../lib/utils';
import type { PersonDto } from '../api';
import { isAttachedSpouseNode, type LineageGraphIndex } from '../domain/lineageGraphIndex';
import type { PersonGender } from '../types';
import { toGivenNamePinyin, toSurnamePinyin } from '../utils/nameUtils';
import {
  getPersonGender,
  getPersonGivenName,
  getPrimaryName,
} from '../utils/personDisplay';

import {
  buildVitalGenderMutation,
  buildVitalNameMutation,
  type PersonAggregateMutation,
  type VitalQuickEditField,
} from '../domain/personVitalMutations';

export type { VitalQuickEditField };

interface PersonVitalEditModalProps {
  field: VitalQuickEditField;
  person: PersonDto | null;
  clanSurname?: string;
  graphIndex?: LineageGraphIndex;
  errorMessage?: string | null;
  onClose: () => void;
  onSave: (mutation: PersonAggregateMutation) => Promise<boolean> | boolean | void;
}

interface VitalRadioOptionProps {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: () => void;
}

const VitalRadioOption: React.FC<VitalRadioOptionProps> = ({
  name,
  value,
  checked,
  label,
  onChange,
}) => (
  <label
    className={cn(
      'inline-flex items-center gap-2.5 cursor-pointer select-none py-1.5 pr-4 text-[14px] transition-colors',
      checked
        ? 'text-foreground font-medium'
        : 'text-muted-foreground hover:text-foreground'
    )}
  >
    <input
      type="radio"
      name={name}
      value={value}
      checked={checked}
      onChange={onChange}
      className="peer sr-only"
    />
    <span
      aria-hidden="true"
      className={cn(
        'w-[18px] h-[18px] rounded-full border-2 flex items-center justify-center transition-[border-color,box-shadow] duration-150 shrink-0 bg-card peer-focus-visible:border-primary peer-focus-visible:shadow-[var(--shadow-field-focus)]',
        checked ? 'border-primary' : 'border-[var(--border-strong)]'
      )}
    >
      {checked && <span className="w-[9px] h-[9px] rounded-full bg-primary" />}
    </span>
    <span>{label}</span>
  </label>
);

const MODAL_TITLES: Record<Exclude<VitalQuickEditField, null>, string> = {
  name: '编辑姓名',
  gender: '编辑性别',
};

export const PersonVitalEditModal: React.FC<PersonVitalEditModalProps> = ({
  field,
  person,
  clanSurname = '',
  graphIndex,
  errorMessage = null,
  onClose,
  onSave,
}) => {
  const titleId = useId();
  const surnameInputId = useId();
  const givenNameInputId = useId();
  const surnamePinyinInputId = useId();
  const givenNamePinyinInputId = useId();

  const isSurnameComposingRef = useRef(false);
  const isGivenNameComposingRef = useRef(false);

  const [surname, setSurname] = useState('');
  const [name, setName] = useState('');
  const [romSurname, setRomSurname] = useState('');
  const [romName, setRomName] = useState('');
  const [gender, setGender] = useState<PersonGender>('male');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const isOpen = Boolean(field && person);

  useEffect(() => {
    if (!field || !person) return;
    isSurnameComposingRef.current = false;
    isGivenNameComposingRef.current = false;
    const primary = getPrimaryName(person);

    setSurname(
      graphIndex && isAttachedSpouseNode(graphIndex, person.id)
        ? person.surname || ''
        : person.surname || clanSurname || ''
    );
    setName(getPersonGivenName(person));
    setRomSurname(primary?.romanizedSurname || '');
    setRomName(primary?.romanizedName || '');
    setGender(getPersonGender(person));
    setNameError(null);
    setSaving(false);
  }, [field, person, clanSurname, graphIndex]);

  if (!isOpen || !person || !field) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    if (field === 'name') {
      const result = buildVitalNameMutation(person, {
        surname,
        name,
        romSurname,
        romName,
        existingSuffix: getPrimaryName(person)?.romanizedSuffix ?? undefined,
        sex: gender,
      });
      if (!result.ok) {
        setNameError(result.error);
        return;
      }
      setSaving(true);
      try {
        const ok = await onSave(result.mutation);
        if (ok !== false) onClose();
      } catch {
        // Error state is handled by caller
      } finally {
        setSaving(false);
      }
      return;
    }

    if (field === 'gender') {
      setSaving(true);
      try {
        const ok = await onSave(buildVitalGenderMutation(gender));
        if (ok !== false) onClose();
      } catch {
        // Error state is handled by caller
      } finally {
        setSaving(false);
      }
    }
  };

  const labelClass = 'block text-[13px] font-medium text-foreground/90 mb-1.5';

  return (
    <ModalShell
      open={isOpen}
      onClose={onClose}
      size="lg"
      zIndexClass="z-[96]"
      ariaLabelledBy={titleId}
    >
      <ModalHeader
        titleId={titleId}
        title={MODAL_TITLES[field]}
        onClose={onClose}
      />

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="flex-1 flex flex-col min-h-0 overflow-hidden"
        noValidate
      >
        <ModalBody className="space-y-5">
          {field === 'name' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor={surnameInputId} className={labelClass}>
                    姓氏
                  </label>
                  <Input
                    id={surnameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={surname}
                    onCompositionStart={() => {
                      isSurnameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isSurnameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setSurname(nextValue);
                      setRomSurname(toSurnamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setSurname(nextValue);
                      if (!isSurnameComposingRef.current) {
                        setRomSurname(toSurnamePinyin(nextValue));
                      }
                      if (nameError) setNameError(null);
                    }}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNameInputId} className={labelClass}>
                    名字 <span aria-hidden="true" className="text-destructive ml-0.5">*</span>
                  </label>
                  <Input
                    id={givenNameInputId}
                    data-lang="zh"
                    autoComplete="off"
                    maxLength={256}
                    value={name}
                    onCompositionStart={() => {
                      isGivenNameComposingRef.current = true;
                    }}
                    onCompositionEnd={(e) => {
                      isGivenNameComposingRef.current = false;
                      const nextValue = e.currentTarget.value;
                      setName(nextValue);
                      setRomName(toGivenNamePinyin(nextValue));
                    }}
                    onChange={(e) => {
                      const nextValue = e.target.value;
                      setName(nextValue);
                      if (!isGivenNameComposingRef.current) {
                        setRomName(toGivenNamePinyin(nextValue));
                      }
                      if (nameError) setNameError(null);
                    }}
                  />
                </div>
              </div>

              {nameError && (
                <p className="-mt-2 text-[12px] text-destructive font-medium">
                  {nameError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="min-w-0">
                  <label htmlFor={surnamePinyinInputId} className={labelClass}>
                    姓氏拼音
                  </label>
                  <Input
                    id={surnamePinyinInputId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={romSurname}
                    onChange={(e) => setRomSurname(e.target.value)}
                  />
                </div>
                <div className="min-w-0">
                  <label htmlFor={givenNamePinyinInputId} className={labelClass}>
                    名字拼音
                  </label>
                  <Input
                    id={givenNamePinyinInputId}
                    data-lang="zh-Latn"
                    autoComplete="off"
                    maxLength={256}
                    value={romName}
                    onChange={(e) => setRomName(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {(field === 'name' || field === 'gender') && (
            <div>
              <div className={labelClass}>性别</div>
              <div
                role="radiogroup"
                aria-label="性别"
                className="flex flex-wrap items-center gap-4 pt-1"
              >
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="male"
                  checked={gender === 'male'}
                  label="男"
                  onChange={() => setGender('male')}
                />
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="female"
                  checked={gender === 'female'}
                  label="女"
                  onChange={() => setGender('female')}
                />
                <VitalRadioOption
                  name="vital-edit-gender"
                  value="unknown"
                  checked={gender === 'unknown'}
                  label="未知"
                  onChange={() => setGender('unknown')}
                />
              </div>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="rounded-md bg-destructive/10 border border-destructive/25 px-3 py-2 text-[12px] text-destructive"
            >
              {errorMessage}
            </div>
          )}
        </ModalBody>

        <ModalFooter>
          <Button type="button" variant="outline" disabled={saving} onClick={onClose}>
            取消
          </Button>
          <Button type="submit" disabled={saving}>
            保存
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
};

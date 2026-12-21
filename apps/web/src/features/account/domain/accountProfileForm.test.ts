import { describe, expect, it } from 'vitest';
import {
  buildAccountProfileDraft,
  isAccountProfileDirty,
  toUpdateAccountPayload,
  validateAccountProfileDraft,
} from './accountProfileForm';

describe('accountProfileForm (ADR-0140)', () => {
  it('prefills contact phone and email from account login bindings when profile fields are absent', () => {
    const draft = buildAccountProfileDraft({
      id: 'u1',
      name: '陈大明',
      email: 'chen@example.com',
      phoneNumber: '13800138000',
      profile: null,
    });
    expect(draft.name).toBe('陈大明');
    expect(draft.phone).toBe('13800138000');
    expect(draft.email).toBe('chen@example.com');
    expect(draft.sex).toBe('');
    expect(draft.birthDate).toBe('');
  });

  it('requires 姓名、性别、出生日期 when validating', () => {
    const base = buildAccountProfileDraft({
      id: 'u1',
      name: '',
      email: '',
      profile: null,
    });
    expect(validateAccountProfileDraft(base)).toBe('请输入姓名');
    expect(
      validateAccountProfileDraft({ ...base, name: '陈大明' }),
    ).toBe('请选择性别');
    expect(
      validateAccountProfileDraft({ ...base, name: '陈大明', sex: 'male' }),
    ).toBe('请选择出生日期');
    expect(
      validateAccountProfileDraft({
        ...base,
        name: '陈大明',
        sex: 'male',
        birthDate: '1990-05-12',
      }),
    ).toBeNull();
  });

  it('tracks dirty state and trims optional fields to null in update payload', () => {
    const baseline = buildAccountProfileDraft({
      id: 'u1',
      name: '陈大明',
      email: 'chen@example.com',
      phoneNumber: '13800138000',
      profile: {
        sex: 'male',
        birthDate: '1990-05-12',
        birthPlace: '贵州桐梓',
      },
    });
    expect(isAccountProfileDirty(baseline, baseline)).toBe(false);

    const edited = {
      ...baseline,
      occupation: '  工程师  ',
      alias: '   ',
    };
    expect(isAccountProfileDirty(edited, baseline)).toBe(true);
    expect(toUpdateAccountPayload(edited)).toEqual({
      name: '陈大明',
      profile: {
        sex: 'male',
        birthDate: '1990-05-12',
        birthPlace: '贵州桐梓',
        alias: null,
        education: null,
        occupation: '工程师',
        phone: '13800138000',
        email: 'chen@example.com',
        currentResidence: null,
        biography: null,
      },
    });
  });
});

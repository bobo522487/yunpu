import { describe, expect, it } from 'vitest';
import {
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection', () => {
  it('parses valid sections and falls back to info', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('collaborators')).toBe('collaborators');
    expect(parseFamilyManagementSection('clan')).toBe('clan');
    expect(parseFamilyManagementSection('danger')).toBe('danger');
    expect(parseFamilyManagementSection(undefined)).toBe('info');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params by omitting default info section', () => {
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'clan' })).toEqual({
      section: 'clan',
    });
    expect(parseFamilyManagementSearch({ section: 'danger' })).toEqual({
      section: 'danger',
    });
  });

  it('hides danger section when user cannot delete project', () => {
    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe('danger');
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('clan', false)).toBe('clan');
  });
});

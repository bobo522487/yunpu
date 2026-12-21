import { describe, expect, it } from 'vitest';
import {
  isClanManagementSection,
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection', () => {
  it('parses valid sections, maps legacy clan to clan-requests, and falls back to info', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('collaborators')).toBe('collaborators');
    expect(parseFamilyManagementSection('clan')).toBe('clan-requests');
    expect(parseFamilyManagementSection('clan-requests')).toBe('clan-requests');
    expect(parseFamilyManagementSection('clan-bindings')).toBe('clan-bindings');
    expect(parseFamilyManagementSection('announcements')).toBe('announcements');
    expect(parseFamilyManagementSection('danger')).toBe('danger');
    expect(parseFamilyManagementSection(undefined)).toBe('info');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params by omitting default info section', () => {
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'clan' })).toEqual({
      section: 'clan-requests',
    });
    expect(parseFamilyManagementSearch({ section: 'clan-bindings' })).toEqual({
      section: 'clan-bindings',
    });
    expect(parseFamilyManagementSearch({ section: 'danger' })).toEqual({
      section: 'danger',
    });
  });

  it('identifies clan folder children and hides danger section when user cannot delete project', () => {
    expect(isClanManagementSection('clan-requests')).toBe(true);
    expect(isClanManagementSection('clan-bindings')).toBe(true);
    expect(isClanManagementSection('info')).toBe(false);
    expect(isClanManagementSection('collaborators')).toBe(false);
    expect(isClanManagementSection('danger')).toBe(false);

    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe('danger');
    expect(resolveVisibleFamilyManagementSection('announcements', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('announcements', true)).toBe('announcements');
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('clan-bindings', false)).toBe(
      'clan-bindings',
    );
  });
});

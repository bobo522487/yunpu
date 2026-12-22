import { describe, expect, it } from 'vitest';
import {
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection (ADR-0143 / ADR-0157)', () => {
  it('supports 7 canonical sections and maps legacy front_matter/layout/clan sections cleanly', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('members')).toBe('members');
    expect(parseFamilyManagementSection('requests')).toBe('requests');
    expect(parseFamilyManagementSection('collaborators')).toBe('collaborators');
    expect(parseFamilyManagementSection('announcements')).toBe('announcements');
    expect(parseFamilyManagementSection('stats')).toBe('stats');
    expect(parseFamilyManagementSection('danger')).toBe('danger');

    // Legacy compatibility (ADR-0157: front_matter & layout merged into unified info workbench)
    expect(parseFamilyManagementSection('front_matter')).toBe('info');
    expect(parseFamilyManagementSection('layout')).toBe('info');
    expect(parseFamilyManagementSection('clan')).toBe('requests');
    expect(parseFamilyManagementSection('clan-requests')).toBe('requests');
    expect(parseFamilyManagementSection('clan-bindings')).toBe('requests');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params including legacy front_matter/layout focus and requests workbench tabs', () => {
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'front_matter' })).toEqual({
      focus: 'front_matter',
    });
    expect(parseFamilyManagementSearch({ section: 'layout' })).toEqual({
      focus: 'layout',
    });
    expect(parseFamilyManagementSearch({ focus: 'layout' })).toEqual({
      focus: 'layout',
    });
    expect(parseFamilyManagementSearch({ section: 'stats' })).toEqual({
      section: 'stats',
    });
    expect(parseFamilyManagementSearch({ section: 'clan-requests' })).toEqual({
      section: 'requests',
    });
    expect(parseFamilyManagementSearch({ section: 'clan-bindings' })).toEqual({
      section: 'requests',
      tab: 'bindings',
    });
    expect(
      parseFamilyManagementSearch({ section: 'requests', tab: 'invites' }),
    ).toEqual({
      section: 'requests',
      tab: 'invites',
    });
  });

  it('restricts danger to owner while allowing info, announcements, and stats for editors', () => {
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe(
      'danger',
    );
    expect(resolveVisibleFamilyManagementSection('info', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('announcements', false)).toBe(
      'announcements',
    );
    expect(resolveVisibleFamilyManagementSection('stats', false)).toBe('stats');
  });

  it('uses wide container for unified info workbench/tables/dashboards and narrow container for danger', () => {
    expect(isWideFamilyManagementSection('info')).toBe(true);
    expect(isWideFamilyManagementSection('danger')).toBe(false);
    expect(isWideFamilyManagementSection('members')).toBe(true);
    expect(isWideFamilyManagementSection('requests')).toBe(true);
    expect(isWideFamilyManagementSection('collaborators')).toBe(true);
    expect(isWideFamilyManagementSection('announcements')).toBe(true);
    expect(isWideFamilyManagementSection('stats')).toBe(true);
  });
});

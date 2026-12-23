import { describe, expect, it } from 'vitest';
import {
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection (ADR-0143 / ADR-0157 / ADR-0168 / ADR-0180)', () => {
  it('supports 8 canonical sections (including census) and maps legacy sections cleanly', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('settings')).toBe('settings');
    expect(parseFamilyManagementSection('members')).toBe('members');
    expect(parseFamilyManagementSection('requests')).toBe('requests');
    expect(parseFamilyManagementSection('census')).toBe('census');
    expect(parseFamilyManagementSection('announcements')).toBe('announcements');
    expect(parseFamilyManagementSection('stats')).toBe('stats');
    expect(parseFamilyManagementSection('danger')).toBe('danger');

    // Legacy compatibility: collaborators -> info; front_matter & layout -> settings
    expect(parseFamilyManagementSection('collaborators')).toBe('info');
    expect(parseFamilyManagementSection('front_matter')).toBe('settings');
    expect(parseFamilyManagementSection('layout')).toBe('settings');
    expect(parseFamilyManagementSection('clan')).toBe('requests');
    expect(parseFamilyManagementSection('clan-requests')).toBe('requests');
    expect(parseFamilyManagementSection('clan-bindings')).toBe('requests');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params including settings focus, census, and requests workbench tabs', () => {
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'settings' })).toEqual({
      section: 'settings',
    });
    expect(parseFamilyManagementSearch({ section: 'census' })).toEqual({
      section: 'census',
    });
    expect(parseFamilyManagementSearch({ section: 'front_matter' })).toEqual({
      section: 'settings',
      focus: 'front_matter',
    });
    expect(parseFamilyManagementSearch({ section: 'layout' })).toEqual({
      section: 'settings',
      focus: 'layout',
    });
    expect(parseFamilyManagementSearch({ focus: 'layout' })).toEqual({
      section: 'settings',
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

  it('restricts danger to owner while allowing info, settings, census, announcements, and stats for editors', () => {
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe(
      'danger',
    );
    expect(resolveVisibleFamilyManagementSection('info', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('settings', false)).toBe(
      'settings',
    );
    expect(resolveVisibleFamilyManagementSection('census', false)).toBe(
      'census',
    );
    expect(resolveVisibleFamilyManagementSection('announcements', false)).toBe(
      'announcements',
    );
    expect(resolveVisibleFamilyManagementSection('stats', false)).toBe('stats');
  });

  it('uses wide container for info/settings/census/tables/dashboards and narrow container for danger', () => {
    expect(isWideFamilyManagementSection('info')).toBe(true);
    expect(isWideFamilyManagementSection('settings')).toBe(true);
    expect(isWideFamilyManagementSection('census')).toBe(true);
    expect(isWideFamilyManagementSection('danger')).toBe(false);
    expect(isWideFamilyManagementSection('members')).toBe(true);
    expect(isWideFamilyManagementSection('requests')).toBe(true);
    expect(isWideFamilyManagementSection('announcements')).toBe(true);
    expect(isWideFamilyManagementSection('stats')).toBe(true);
  });
});

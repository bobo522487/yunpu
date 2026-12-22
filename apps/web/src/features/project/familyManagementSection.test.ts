import { describe, expect, it } from 'vitest';
import {
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection (ADR-0143 / ADR-0154 / ADR-0155)', () => {
  it('supports all 9 sections including front_matter and layout and maps legacy clan sections to requests workbench', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('front_matter')).toBe('front_matter');
    expect(parseFamilyManagementSection('layout')).toBe('layout');
    expect(parseFamilyManagementSection('members')).toBe('members');
    expect(parseFamilyManagementSection('requests')).toBe('requests');
    expect(parseFamilyManagementSection('collaborators')).toBe('collaborators');
    expect(parseFamilyManagementSection('announcements')).toBe('announcements');
    expect(parseFamilyManagementSection('stats')).toBe('stats');
    expect(parseFamilyManagementSection('danger')).toBe('danger');

    // Legacy compatibility
    expect(parseFamilyManagementSection('clan')).toBe('requests');
    expect(parseFamilyManagementSection('clan-requests')).toBe('requests');
    expect(parseFamilyManagementSection('clan-bindings')).toBe('requests');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params including front_matter, layout, and requests workbench tabs', () => {
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'front_matter' })).toEqual({
      section: 'front_matter',
    });
    expect(parseFamilyManagementSearch({ section: 'layout' })).toEqual({
      section: 'layout',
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

  it('restricts danger to owner while allowing front_matter, layout, announcements, and stats for editors', () => {
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe(
      'danger',
    );
    expect(resolveVisibleFamilyManagementSection('front_matter', false)).toBe(
      'front_matter',
    );
    expect(resolveVisibleFamilyManagementSection('layout', false)).toBe('layout');
    expect(resolveVisibleFamilyManagementSection('announcements', false)).toBe(
      'announcements',
    );
    expect(resolveVisibleFamilyManagementSection('stats', false)).toBe('stats');
  });

  it('uses narrow container for form/danger sections and wide container for front_matter/layout/tables/dashboards', () => {
    expect(isWideFamilyManagementSection('info')).toBe(false);
    expect(isWideFamilyManagementSection('danger')).toBe(false);
    expect(isWideFamilyManagementSection('front_matter')).toBe(true);
    expect(isWideFamilyManagementSection('layout')).toBe(true);
    expect(isWideFamilyManagementSection('members')).toBe(true);
    expect(isWideFamilyManagementSection('requests')).toBe(true);
    expect(isWideFamilyManagementSection('collaborators')).toBe(true);
    expect(isWideFamilyManagementSection('announcements')).toBe(true);
    expect(isWideFamilyManagementSection('stats')).toBe(true);
  });
});

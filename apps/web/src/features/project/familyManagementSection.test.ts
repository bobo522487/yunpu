import { describe, expect, it } from 'vitest';
import {
  GENERATION_SETTINGS_FOCUS_LIST,
  isWideFamilyManagementSection,
  parseFamilyManagementSearch,
  parseFamilyManagementSection,
  resolveVisibleFamilyManagementSection,
} from './familyManagementSection';

describe('familyManagementSection (ADR-0143 / ADR-0157 / ADR-0180 / ADR-0194)', () => {
  it('supports 9 canonical sections (including style and settings) and maps legacy sections cleanly', () => {
    expect(parseFamilyManagementSection('info')).toBe('info');
    expect(parseFamilyManagementSection('style')).toBe('style');
    expect(parseFamilyManagementSection('settings')).toBe('settings');
    expect(parseFamilyManagementSection('members')).toBe('members');
    expect(parseFamilyManagementSection('requests')).toBe('requests');
    expect(parseFamilyManagementSection('census')).toBe('requests');
    expect(parseFamilyManagementSection('announcements')).toBe('announcements');
    expect(parseFamilyManagementSection('stats')).toBe('stats');
    expect(parseFamilyManagementSection('danger')).toBe('danger');

    // Legacy compatibility: collaborators -> info; layout -> style; front_matter -> settings
    expect(parseFamilyManagementSection('collaborators')).toBe('info');
    expect(parseFamilyManagementSection('layout')).toBe('style');
    expect(parseFamilyManagementSection('front_matter')).toBe('settings');
    expect(parseFamilyManagementSection('clan')).toBe('requests');
    expect(parseFamilyManagementSection('clan-requests')).toBe('requests');
    expect(parseFamilyManagementSection('clan-bindings')).toBe('requests');
    expect(parseFamilyManagementSection('unknown')).toBe('info');
  });

  it('normalizes search params including preset, generation focus, census, and requests workbench tabs', () => {
    expect(GENERATION_SETTINGS_FOCUS_LIST).toEqual([
      'general',
      'cover',
      'cover_inside',
      'title_page',
      'copyright',
      'toc',
      'index',
      'lineage_tree',
      'lineage_table',
      'back_cover_inside',
      'back_cover',
    ]);
    expect(parseFamilyManagementSearch({})).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'info' })).toEqual({});
    expect(parseFamilyManagementSearch({ section: 'style' })).toEqual({
      section: 'style',
    });
    expect(
      parseFamilyManagementSearch({ section: 'style', preset: 'euler_vertical' }),
    ).toEqual({
      section: 'style',
      preset: 'euler_vertical',
    });
    expect(
      parseFamilyManagementSearch({ section: 'style', preset: 'invalid' }),
    ).toEqual({
      section: 'style',
    });
    expect(parseFamilyManagementSearch({ section: 'settings' })).toEqual({
      section: 'settings',
    });
    expect(
      parseFamilyManagementSearch({ section: 'settings', focus: 'lineage_tree' }),
    ).toEqual({
      section: 'settings',
      focus: 'lineage_tree',
    });
    expect(parseFamilyManagementSearch({ section: 'census' })).toEqual({
      section: 'requests',
      tab: 'invites',
    });
    expect(parseFamilyManagementSearch({ section: 'front_matter' })).toEqual({
      section: 'settings',
      focus: 'cover',
    });
    expect(
      parseFamilyManagementSearch({ section: 'settings', focus: 'toc' }),
    ).toEqual({
      section: 'settings',
      focus: 'toc',
    });
    expect(
      parseFamilyManagementSearch({ section: 'settings', focus: 'back_cover' }),
    ).toEqual({
      section: 'settings',
      focus: 'back_cover',
    });
    expect(parseFamilyManagementSearch({ section: 'layout' })).toEqual({
      section: 'style',
    });
    expect(parseFamilyManagementSearch({ focus: 'layout' })).toEqual({
      section: 'settings',
      focus: 'general',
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

  it('restricts danger to owner while allowing info, style, settings, census, announcements, and stats for editors', () => {
    expect(resolveVisibleFamilyManagementSection('danger', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('danger', true)).toBe(
      'danger',
    );
    expect(resolveVisibleFamilyManagementSection('info', false)).toBe('info');
    expect(resolveVisibleFamilyManagementSection('style', false)).toBe('style');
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

  it('uses wide container for info/style/settings/census/tables/dashboards and narrow container for danger', () => {
    expect(isWideFamilyManagementSection('info')).toBe(true);
    expect(isWideFamilyManagementSection('style')).toBe(true);
    expect(isWideFamilyManagementSection('settings')).toBe(true);
    expect(isWideFamilyManagementSection('requests')).toBe(true);
    expect(isWideFamilyManagementSection('danger')).toBe(false);
    expect(isWideFamilyManagementSection('members')).toBe(true);
    expect(isWideFamilyManagementSection('requests')).toBe(true);
    expect(isWideFamilyManagementSection('announcements')).toBe(true);
    expect(isWideFamilyManagementSection('stats')).toBe(true);
  });
});

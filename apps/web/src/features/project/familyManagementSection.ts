export type FamilyManagementSection =
  | 'info'
  | 'settings'
  | 'members'
  | 'requests'
  | 'census'
  | 'announcements'
  | 'stats'
  | 'danger';

export type RequestsWorkbenchTab = 'pending' | 'invites' | 'bindings';

export type UnifiedSettingsFocus = 'front_matter' | 'layout';

export interface FamilyManagementSearch {
  section?: FamilyManagementSection;
  tab?: RequestsWorkbenchTab;
  focus?: UnifiedSettingsFocus;
}

export const DEFAULT_FAMILY_MANAGEMENT_SECTION: FamilyManagementSection = 'info';
export const DEFAULT_REQUESTS_TAB: RequestsWorkbenchTab = 'pending';

export function isWideFamilyManagementSection(
  section: FamilyManagementSection,
): boolean {
  return section !== 'danger';
}

export function parseRequestsWorkbenchTab(raw: unknown): RequestsWorkbenchTab {
  if (raw === 'pending' || raw === 'invites' || raw === 'bindings') {
    return raw;
  }
  return DEFAULT_REQUESTS_TAB;
}

export function parseFamilyManagementSection(
  raw: unknown,
): FamilyManagementSection {
  if (raw === 'clan' || raw === 'clan-requests' || raw === 'clan-bindings') {
    return 'requests';
  }
  // 历史深链兼容：协作管理归口「家族信息 (info)」，封面扉页与版式设置归口「家族设置 (settings)」
  if (raw === 'collaborators') {
    return 'info';
  }
  if (raw === 'front_matter' || raw === 'layout') {
    return 'settings';
  }
  if (
    raw === 'info' ||
    raw === 'settings' ||
    raw === 'members' ||
    raw === 'requests' ||
    raw === 'census' ||
    raw === 'announcements' ||
    raw === 'stats' ||
    raw === 'danger'
  ) {
    return raw;
  }
  return DEFAULT_FAMILY_MANAGEMENT_SECTION;
}

export function parseFamilyManagementSearch(
  search: Record<string, unknown>,
): FamilyManagementSearch {
  const rawSection = search.section;
  const section = parseFamilyManagementSection(rawSection);
  const rawFocus =
    search.focus === 'front_matter' || search.focus === 'layout'
      ? search.focus
      : undefined;

  if (section === 'settings') {
    const inferredFocus =
      rawSection === 'front_matter' || rawSection === 'layout'
        ? rawSection
        : rawFocus;
    return inferredFocus
      ? { section: 'settings', focus: inferredFocus }
      : { section: 'settings' };
  }

  if (section === DEFAULT_FAMILY_MANAGEMENT_SECTION) {
    if (rawFocus) {
      return { section: 'settings', focus: rawFocus };
    }
    return {};
  }

  if (section === 'requests') {
    const inferredTab: RequestsWorkbenchTab =
      rawSection === 'clan-bindings'
        ? 'bindings'
        : parseRequestsWorkbenchTab(search.tab);
    return inferredTab === DEFAULT_REQUESTS_TAB
      ? { section }
      : { section, tab: inferredTab };
  }
  return { section };
}

export function resolveVisibleFamilyManagementSection(
  section: FamilyManagementSection,
  canDeleteProject: boolean,
): FamilyManagementSection {
  if (section === 'danger' && !canDeleteProject) {
    return DEFAULT_FAMILY_MANAGEMENT_SECTION;
  }
  return section;
}

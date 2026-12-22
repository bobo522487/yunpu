export type FamilyManagementSection =
  | 'info'
  | 'members'
  | 'requests'
  | 'collaborators'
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
  // 历史深链兼容：原独立「封面与扉页」「版式设置」已融合至「家族与版式 (info)」（ADR-0157）
  if (raw === 'front_matter' || raw === 'layout') {
    return 'info';
  }
  if (
    raw === 'info' ||
    raw === 'members' ||
    raw === 'requests' ||
    raw === 'collaborators' ||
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
  if (section === DEFAULT_FAMILY_MANAGEMENT_SECTION) {
    if (rawSection === 'front_matter' || rawSection === 'layout') {
      return { focus: rawSection };
    }
    if (search.focus === 'front_matter' || search.focus === 'layout') {
      return { focus: search.focus };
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

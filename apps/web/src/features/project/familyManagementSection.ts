export type FamilyManagementSection =
  | 'info'
  | 'front_matter'
  | 'layout'
  | 'members'
  | 'requests'
  | 'collaborators'
  | 'announcements'
  | 'stats'
  | 'danger';

export type RequestsWorkbenchTab = 'pending' | 'invites' | 'bindings';

export interface FamilyManagementSearch {
  section?: FamilyManagementSection;
  tab?: RequestsWorkbenchTab;
}

export const DEFAULT_FAMILY_MANAGEMENT_SECTION: FamilyManagementSection = 'info';
export const DEFAULT_REQUESTS_TAB: RequestsWorkbenchTab = 'pending';

export function isWideFamilyManagementSection(
  section: FamilyManagementSection,
): boolean {
  return section !== 'info' && section !== 'danger';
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
  if (
    raw === 'info' ||
    raw === 'front_matter' ||
    raw === 'layout' ||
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

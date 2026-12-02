export interface ProjectTreeUiSlice {
  selectedNodeIdByProject: Record<string, string>;
  collapsedFoldersByProject: Record<string, Record<string, boolean>>;

  selectNode: (projectId: string, nodeId: string) => void;
  setFolderCollapsed: (
    projectId: string,
    folderId: string,
    collapsed: boolean,
  ) => void;
  setCollapsedFolders: (
    projectId: string,
    collapsedMap: Record<string, boolean>,
  ) => void;
}

type SetState<T> = (
  partial: T | Partial<T> | ((state: T) => T | Partial<T>),
) => void;

export function createProjectTreeUiSlice<T extends ProjectTreeUiSlice>(
  set: SetState<T>,
): ProjectTreeUiSlice {
  return {
    selectedNodeIdByProject: {},
    collapsedFoldersByProject: {},

    selectNode: (projectId, nodeId) =>
      set((state) => ({
        selectedNodeIdByProject: {
          ...state.selectedNodeIdByProject,
          [projectId]: nodeId,
        },
      }) as Partial<T>),

    setFolderCollapsed: (projectId, folderId, collapsed) =>
      set((state) => ({
        collapsedFoldersByProject: {
          ...state.collapsedFoldersByProject,
          [projectId]: {
            ...(state.collapsedFoldersByProject[projectId] ?? {}),
            [folderId]: collapsed,
          },
        },
      }) as Partial<T>),

    setCollapsedFolders: (projectId, collapsedMap) =>
      set((state) => ({
        collapsedFoldersByProject: {
          ...state.collapsedFoldersByProject,
          [projectId]: collapsedMap,
        },
      }) as Partial<T>),
  };
}

import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAppStorage } from './storageAdapter';

export function migrateWorkspaceState(persisted: unknown, version: number): unknown {
  const state = (persisted ?? {}) as Record<string, unknown>;

  if (version < 2) {
    return {
      activeProjectId: '',
    };
  }

  return {
    activeProjectId:
      typeof state.activeProjectId === 'string' ? state.activeProjectId : '',
  };
}

interface WorkspaceState {
  /** 当前工作台激活的「当前家族」ID（ADR-0078，持久化存储）。 */
  activeProjectId: string;

  setActiveProjectId: (projectId: string) => void;
  resetWorkspaceSession: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeProjectId: '',

      setActiveProjectId: (activeProjectId) => set({ activeProjectId }),

      resetWorkspaceSession: () =>
        set({
          activeProjectId: '',
        }),
    }),
    {
      name: 'yunpu:workspace',
      version: 5,
      storage: createAppStorage(),
      migrate: migrateWorkspaceState,
      partialize: (state) => ({
        activeProjectId: state.activeProjectId,
      }),
    },
  ),
);

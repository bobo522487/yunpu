import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { createAppStorage } from './storageAdapter';

export function migrateWorkspaceState(persisted: unknown, version: number): unknown {
  const state = (persisted ?? {}) as Record<string, unknown>;
  const zibeiByProject =
    state.zibeiByProject && typeof state.zibeiByProject === 'object'
      ? (state.zibeiByProject as Record<string, string[]>)
      : {};

  if (version < 2) {
    return {
      activeProjectId: '',
      zibeiByProject,
    };
  }

  return {
    activeProjectId:
      typeof state.activeProjectId === 'string' ? state.activeProjectId : '',
    zibeiByProject,
  };
}

interface WorkspaceState {
  /** 当前工作台激活的「当前家族」ID（ADR-0078，持久化存储）。 */
  activeProjectId: string;
  /** 本机字辈草稿，非服务端 ProjectRecord 字段。 */
  zibeiByProject: Record<string, string[]>;

  setActiveProjectId: (projectId: string) => void;
  setProjectZibei: (projectId: string, words: string[]) => void;
  resetWorkspaceSession: () => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set) => ({
      activeProjectId: '',
      zibeiByProject: {},

      setActiveProjectId: (activeProjectId) => set({ activeProjectId }),

      setProjectZibei: (projectId, words) =>
        set((state) => ({
          zibeiByProject: { ...(state.zibeiByProject || {}), [projectId]: words },
        })),

      resetWorkspaceSession: () =>
        set({
          activeProjectId: '',
          zibeiByProject: {},
        }),
    }),
    {
      name: 'yunpu:workspace',
      version: 4,
      storage: createAppStorage(),
      migrate: migrateWorkspaceState,
      partialize: (state) => ({
        activeProjectId: state.activeProjectId,
        zibeiByProject: state.zibeiByProject,
      }),
    },
  ),
);

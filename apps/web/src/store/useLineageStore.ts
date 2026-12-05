import { create } from 'zustand';
import type { TreeItem } from '../components/common/Tree/types';
import { findFirstTreeNodeByType } from '../lib/treeOps';
import type { LineageViewMode } from '../features/lineage/types';
import type { GenealogyPlace } from '../features/place-input';
import {
  createProjectTreeUiSlice,
  type ProjectTreeUiSlice,
} from './createProjectTreeUiSlice';

export function resolveChartSurname(
  node: TreeItem | undefined,
  projectSurname?: string,
): string {
  if (node?.data?.surname !== undefined) {
    return node.data.surname;
  }
  return projectSurname?.trim() ?? '';
}

export function findFirstChartId(items: TreeItem[]): string | null {
  const hit = findFirstTreeNodeByType(items, 'chart');
  return hit ? String(hit.id) : null;
}

export function makeChartStorageKey(projectId: string, chartId: string): string {
  return `${projectId}::${chartId}`;
}

export interface LineageChartMeta {
  name: string;
  surname?: string;
  hallName?: string;
  progenitor?: string;
  startGeneration?: number;
  region?: GenealogyPlace | null;
}

export interface LineageUiState extends ProjectTreeUiSlice {
  selectedPersonIdByChart: Record<string, string | null>;
  viewModeByProject: Record<string, LineageViewMode>;

  selectPerson: (
    projectId: string,
    chartId: string,
    personId: string | null,
  ) => void;
  setViewMode: (projectId: string, mode: LineageViewMode) => void;
}

export const useLineageStore = create<LineageUiState>()((set) => ({
  ...createProjectTreeUiSlice(set),
  selectedPersonIdByChart: {},
  viewModeByProject: {},

  selectPerson: (projectId, chartId, personId) =>
    set((state) => ({
      selectedPersonIdByChart: {
        ...state.selectedPersonIdByChart,
        [makeChartStorageKey(projectId, chartId)]: personId,
      },
    })),

  setViewMode: (projectId, mode) =>
    set((state) => ({
      viewModeByProject: { ...state.viewModeByProject, [projectId]: mode },
    })),
}));

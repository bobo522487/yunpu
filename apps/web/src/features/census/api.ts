import type {
  CensusTaskDto,
  CensusTaskQrDto,
  CreateCensusTaskInput,
  UpdateCensusTaskInput,
} from '@yunpu/shared';
import { apiRequest } from '../../lib/api';

export type {
  CensusTaskDto,
  CensusTaskQrDto,
  CreateCensusTaskInput,
  UpdateCensusTaskInput,
};

export function fetchCensusTasks(projectId: string) {
  return apiRequest<{ tasks: CensusTaskDto[] }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/tasks`,
  ).then((data) => data.tasks);
}

export function createCensusTask(
  projectId: string,
  input: CreateCensusTaskInput,
) {
  return apiRequest<{ task: CensusTaskDto; qr: CensusTaskQrDto }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/tasks`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function updateCensusTask(
  projectId: string,
  taskId: string,
  input: UpdateCensusTaskInput,
) {
  return apiRequest<{ task: CensusTaskDto }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/tasks/${encodeURIComponent(taskId)}`,
    {
      method: 'PATCH',
      body: input,
    },
  ).then((data) => data.task);
}

export function fetchCensusTaskQr(projectId: string, taskId: string) {
  return apiRequest<{ qr: CensusTaskQrDto }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/tasks/${encodeURIComponent(taskId)}/qr`,
  ).then((data) => data.qr);
}

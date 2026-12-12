import type {
  ApproveCensusSubmissionInput,
  ApproveCensusSubmissionResult,
  CensusPendingCountDto,
  CensusSubmissionDetailDto,
  CensusSubmissionStatus,
  CensusSubmissionSummaryDto,
  CensusTaskDto,
  CensusTaskQrDto,
  CreateCensusTaskInput,
  RejectCensusSubmissionInput,
  UpdateCensusTaskInput,
} from '@yunpu/shared';
import { apiRequest } from '../../lib/api';

export type {
  ApproveCensusSubmissionInput,
  ApproveCensusSubmissionResult,
  CensusPendingCountDto,
  CensusSubmissionDetailDto,
  CensusSubmissionStatus,
  CensusSubmissionSummaryDto,
  CensusTaskDto,
  CensusTaskQrDto,
  CreateCensusTaskInput,
  RejectCensusSubmissionInput,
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

export function fetchCensusPendingCount(projectId: string) {
  return apiRequest<CensusPendingCountDto>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/pending-count`,
  );
}

export function fetchCensusSubmissions(
  projectId: string,
  filters?: { taskId?: string; status?: CensusSubmissionStatus },
) {
  const params = new URLSearchParams();
  if (filters?.taskId) params.set('taskId', filters.taskId);
  if (filters?.status) params.set('status', filters.status);
  const qs = params.toString();
  return apiRequest<{
    submissions: CensusSubmissionSummaryDto[];
    pendingTotal: number;
  }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/submissions${qs ? `?${qs}` : ''}`,
  );
}

export function fetchCensusSubmissionDetail(
  projectId: string,
  submissionId: string,
) {
  return apiRequest<{ submission: CensusSubmissionDetailDto }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/submissions/${encodeURIComponent(submissionId)}`,
  ).then((data) => data.submission);
}

export function approveCensusSubmission(
  projectId: string,
  submissionId: string,
  input: ApproveCensusSubmissionInput,
) {
  return apiRequest<ApproveCensusSubmissionResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/submissions/${encodeURIComponent(submissionId)}/approve`,
    {
      method: 'POST',
      body: input,
    },
  );
}

export function rejectCensusSubmission(
  projectId: string,
  submissionId: string,
  input: RejectCensusSubmissionInput,
) {
  return apiRequest<{
    submissionId: string;
    status: 'rejected';
    rejectReason: string;
    reviewedAt: string;
  }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/census/submissions/${encodeURIComponent(submissionId)}/reject`,
    {
      method: 'POST',
      body: input,
    },
  );
}

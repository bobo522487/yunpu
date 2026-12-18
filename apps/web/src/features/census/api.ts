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
import { contractRequest } from '../../lib/contract-client';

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
  return contractRequest('GET', '/api/v1/projects/{projectId}/census/tasks', {
    params: { projectId },
  }).then((data) => data.tasks);
}

export function createCensusTask(
  projectId: string,
  input: CreateCensusTaskInput,
) {
  return contractRequest('POST', '/api/v1/projects/{projectId}/census/tasks', {
    params: { projectId },
    body: input,
  });
}

export function updateCensusTask(
  projectId: string,
  taskId: string,
  input: UpdateCensusTaskInput,
) {
  return contractRequest(
    'PATCH',
    '/api/v1/projects/{projectId}/census/tasks/{taskId}',
    {
      params: { projectId, taskId },
      body: input,
    },
  ).then((data) => data.task);
}

export function fetchCensusTaskQr(projectId: string, taskId: string) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/census/tasks/{taskId}/qr',
    {
      params: { projectId, taskId },
    },
  ).then((data) => data.qr);
}

export function fetchCensusPendingCount(projectId: string) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/census/pending-count',
    {
      params: { projectId },
    },
  );
}

export function fetchCensusSubmissions(
  projectId: string,
  filters?: { taskId?: string; status?: CensusSubmissionStatus },
) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/census/submissions',
    {
      params: { projectId },
      ...(filters
        ? {
            query: {
              taskId: filters.taskId,
              status: filters.status,
            },
          }
        : {}),
    },
  );
}

export function fetchCensusSubmissionDetail(
  projectId: string,
  submissionId: string,
) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/census/submissions/{submissionId}',
    {
      params: { projectId, submissionId },
    },
  ).then((data) => data.submission);
}

export function approveCensusSubmission(
  projectId: string,
  submissionId: string,
  input: ApproveCensusSubmissionInput,
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/census/submissions/{submissionId}/approve',
    {
      params: { projectId, submissionId },
      body: input,
    },
  );
}

export function rejectCensusSubmission(
  projectId: string,
  submissionId: string,
  input: RejectCensusSubmissionInput,
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/census/submissions/{submissionId}/reject',
    {
      params: { projectId, submissionId },
      body: input,
    },
  );
}

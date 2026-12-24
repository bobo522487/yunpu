import type {
  BoundPersonSummary,
  MyPendingPersonBindingRequest,
  MyPersonBindingPayload,
  PersonBindingRequestRecord,
} from '@yunpu/shared'
import { contractRequest } from '../../lib/contract-client'

export type {
  BoundPersonSummary,
  MyPendingPersonBindingRequest,
  MyPersonBindingPayload,
  PersonBindingRequestRecord,
}

export function fetchMyPersonBinding(projectId: string) {
  return contractRequest('GET', '/api/v1/projects/{projectId}/person-binding', {
    params: { projectId },
  })
}

export function selfBindPerson(projectId: string, personId: string) {
  return contractRequest(
    'PUT',
    '/api/v1/projects/{projectId}/person-binding/self',
    {
      params: { projectId },
      body: { personId },
    }
  )
}

export function fetchPersonBindingRequests(projectId: string) {
  return contractRequest(
    'GET',
    '/api/v1/projects/{projectId}/person-binding-requests',
    {
      params: { projectId },
    }
  )
}

export function createPersonBindingRequest(
  projectId: string,
  personId: string
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/person-binding-requests',
    {
      params: { projectId },
      body: { personId },
    }
  )
}

export function withdrawPersonBindingRequest(
  projectId: string,
  requestId: string
) {
  return contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/person-binding-requests/{requestId}',
    {
      params: { projectId, requestId },
    }
  )
}

export function approvePersonBindingRequest(
  projectId: string,
  requestId: string
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/person-binding-requests/{requestId}/approve',
    {
      params: { projectId, requestId },
    }
  )
}

export function rejectPersonBindingRequest(
  projectId: string,
  requestId: string
) {
  return contractRequest(
    'POST',
    '/api/v1/projects/{projectId}/person-binding-requests/{requestId}/reject',
    {
      params: { projectId, requestId },
    }
  )
}

export function adminBindMemberPerson(
  projectId: string,
  userId: string,
  personId: string
) {
  return contractRequest(
    'PUT',
    '/api/v1/projects/{projectId}/members/{userId}/person-binding',
    {
      params: { projectId, userId },
      body: { personId },
    }
  )
}

export function adminUnbindMemberPerson(projectId: string, userId: string) {
  return contractRequest(
    'DELETE',
    '/api/v1/projects/{projectId}/members/{userId}/person-binding',
    {
      params: { projectId, userId },
    }
  )
}

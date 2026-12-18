import type {
  BoundPersonSummary,
  MyPersonBindingPayload,
} from '@yunpu/shared'
import { contractRequest } from '../../lib/contract-client'

export type { BoundPersonSummary, MyPersonBindingPayload }

export function fetchMyPersonBinding(projectId: string) {
  return contractRequest('GET', '/api/v1/projects/{projectId}/person-binding', {
    params: { projectId },
  })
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

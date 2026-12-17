import type {
  BoundPersonSummary,
  MyPersonBindingPayload,
} from '@yunpu/shared'
import { apiRequest } from '../../lib/api'

export type { BoundPersonSummary, MyPersonBindingPayload }

export function fetchMyPersonBinding(projectId: string) {
  return apiRequest<MyPersonBindingPayload>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding`
  )
}

export function adminBindMemberPerson(
  projectId: string,
  userId: string,
  personId: string
) {
  return apiRequest<{ boundPerson: BoundPersonSummary }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/person-binding`,
    {
      method: 'PUT',
      body: { personId },
    }
  )
}

export function adminUnbindMemberPerson(projectId: string, userId: string) {
  return apiRequest<{ unbound: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/person-binding`,
    {
      method: 'DELETE',
    }
  )
}

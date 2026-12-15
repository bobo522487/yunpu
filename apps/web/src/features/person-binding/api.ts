import type {
  BoundPersonSummary,
  MyPersonBindingPayload,
  PersonBindingCandidate,
  PersonBindingCandidatesPayload,
  PersonBindingCandidatesQuery,
  SendPersonBindingSmsInput,
  SmsSendResult,
  VerifyPersonBindingSmsInput,
} from '@yunpu/shared'
import { apiRequest } from '../../lib/api'

export type { BoundPersonSummary, MyPersonBindingPayload, PersonBindingCandidate, PersonBindingCandidatesPayload }

export function fetchMyPersonBinding(projectId: string) {
  return apiRequest<MyPersonBindingPayload>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding`
  )
}

export function bindSelfPersonDirect(projectId: string, personId: string) {
  return apiRequest<{ boundPerson: BoundPersonSummary }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding`,
    {
      method: 'PUT',
      body: { personId },
    }
  )
}

export function unbindSelfPerson(projectId: string) {
  return apiRequest<{ unbound: true }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding`,
    {
      method: 'DELETE',
    }
  )
}

export function sendPersonBindingSms(
  projectId: string,
  input: SendPersonBindingSmsInput
) {
  return apiRequest<SmsSendResult>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding/sms/send`,
    {
      method: 'POST',
      body: input,
    }
  )
}

export function verifyPersonBindingSms(
  projectId: string,
  input: VerifyPersonBindingSmsInput
) {
  return apiRequest<{ boundPerson: BoundPersonSummary }>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding/sms/verify`,
    {
      method: 'POST',
      body: input,
    }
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

export function fetchPersonBindingCandidates(
  projectId: string,
  query: Partial<PersonBindingCandidatesQuery>
) {
  const params = new URLSearchParams()
  if (query.q) params.set('q', query.q)
  if (query.sex) params.set('sex', query.sex)
  if (typeof query.birthYear === 'number') params.set('birthYear', String(query.birthYear))
  if (query.fatherName) params.set('fatherName', query.fatherName)
  if (query.lineageId) params.set('lineageId', query.lineageId)
  if (query.parentId) params.set('parentId', query.parentId)
  if (typeof query.limit === 'number') params.set('limit', String(query.limit))
  const qs = params.toString()
  return apiRequest<PersonBindingCandidatesPayload>(
    `/api/v1/projects/${encodeURIComponent(projectId)}/person-binding/candidates${qs ? `?${qs}` : ''}`
  )
}

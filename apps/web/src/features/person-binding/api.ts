import type {
  BoundPersonSummary,
  MyPersonBindingPayload,
  SendPersonBindingSmsInput,
  SmsSendResult,
  VerifyPersonBindingSmsInput,
} from '@yunpu/shared'
import { apiRequest } from '../../lib/api'

export type { BoundPersonSummary, MyPersonBindingPayload }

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

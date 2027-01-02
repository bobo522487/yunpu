import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type {
  ConfirmPersonBindingSmsInput,
  CreatePersonBindingRequestInput,
  SendPersonBindingSmsInput,
} from '@yunpu/shared'
import {
  adminBindMemberPerson,
  adminUnbindMemberPerson,
  approvePersonBindingRequest,
  confirmPersonBindingVerifySms,
  createPersonBindingRequest,
  fetchMyPersonBinding,
  fetchPersonBindingRequests,
  rejectPersonBindingRequest,
  selfBindPerson,
  sendPersonBindingVerifySms,
  withdrawPersonBindingRequest,
} from './api'

export function personBindingQueryKey(projectId: string | null | undefined) {
  return ['person-binding', projectId ?? ''] as const
}

export function personBindingRequestsQueryKey(
  projectId: string | null | undefined
) {
  return ['person-binding-requests', projectId ?? ''] as const
}

export function useMyPersonBinding(projectId: string | null | undefined) {
  return useQuery({
    queryKey: personBindingQueryKey(projectId),
    queryFn: () => fetchMyPersonBinding(projectId!),
    enabled: Boolean(projectId),
    staleTime: 30_000,
  })
}

export function usePersonBindingRequestsQuery(
  projectId: string | null | undefined,
  options?: { enabled?: boolean }
) {
  return useQuery({
    queryKey: personBindingRequestsQueryKey(projectId),
    queryFn: () => fetchPersonBindingRequests(projectId!),
    enabled: Boolean(projectId) && (options?.enabled ?? true),
    staleTime: 15_000,
  })
}

export function usePersonBindingMutations(
  projectId: string | null | undefined
) {
  const queryClient = useQueryClient()

  const invalidateAll = () => {
    if (!projectId) return
    void queryClient.invalidateQueries({
      queryKey: personBindingQueryKey(projectId),
    })
    void queryClient.invalidateQueries({
      queryKey: personBindingRequestsQueryKey(projectId),
    })
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
    void queryClient.invalidateQueries({
      queryKey: ['project-members', projectId],
    })
  }

  const selfBindMutation = useMutation({
    mutationFn: (personId: string) => selfBindPerson(projectId!, personId),
    onSuccess: invalidateAll,
  })

  const requestBindMutation = useMutation({
    mutationFn: (input: CreatePersonBindingRequestInput) =>
      createPersonBindingRequest(projectId!, input),
    onSuccess: invalidateAll,
  })

  const sendBindSmsMutation = useMutation({
    mutationFn: (input: SendPersonBindingSmsInput) =>
      sendPersonBindingVerifySms(projectId!, input),
  })

  const confirmBindSmsMutation = useMutation({
    mutationFn: (input: ConfirmPersonBindingSmsInput) =>
      confirmPersonBindingVerifySms(projectId!, input),
    onSuccess: invalidateAll,
  })

  const withdrawRequestMutation = useMutation({
    mutationFn: (requestId: string) =>
      withdrawPersonBindingRequest(projectId!, requestId),
    onSuccess: invalidateAll,
  })

  const approveRequestMutation = useMutation({
    mutationFn: (requestId: string) =>
      approvePersonBindingRequest(projectId!, requestId),
    onSuccess: invalidateAll,
  })

  const rejectRequestMutation = useMutation({
    mutationFn: ({
      requestId,
      reason,
    }: {
      requestId: string
      reason?: string
    }) => rejectPersonBindingRequest(projectId!, requestId, reason),
    onSuccess: invalidateAll,
  })

  const adminBindMutation = useMutation({
    mutationFn: ({ userId, personId }: { userId: string; personId: string }) =>
      adminBindMemberPerson(projectId!, userId, personId),
    onSuccess: invalidateAll,
  })

  const adminUnbindMutation = useMutation({
    mutationFn: (userId: string) => adminUnbindMemberPerson(projectId!, userId),
    onSuccess: invalidateAll,
  })

  return {
    selfBindMutation,
    requestBindMutation,
    sendBindSmsMutation,
    confirmBindSmsMutation,
    withdrawRequestMutation,
    approveRequestMutation,
    rejectRequestMutation,
    adminBindMutation,
    adminUnbindMutation,
  }
}

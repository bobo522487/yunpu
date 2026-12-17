import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  adminBindMemberPerson,
  adminUnbindMemberPerson,
  fetchMyPersonBinding,
} from './api'

export function personBindingQueryKey(projectId: string | null | undefined) {
  return ['person-binding', projectId ?? ''] as const
}

export function useMyPersonBinding(projectId: string | null | undefined) {
  return useQuery({
    queryKey: personBindingQueryKey(projectId),
    queryFn: () => fetchMyPersonBinding(projectId!),
    enabled: Boolean(projectId),
    staleTime: 30_000,
  })
}

export function usePersonBindingMutations(projectId: string | null | undefined) {
  const queryClient = useQueryClient()

  const invalidateAll = () => {
    if (!projectId) return
    void queryClient.invalidateQueries({
      queryKey: personBindingQueryKey(projectId),
    })
    void queryClient.invalidateQueries({ queryKey: ['projects'] })
    void queryClient.invalidateQueries({ queryKey: ['project', projectId] })
    void queryClient.invalidateQueries({
      queryKey: ['project-members', projectId],
    })
  }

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
    adminBindMutation,
    adminUnbindMutation,
  }
}

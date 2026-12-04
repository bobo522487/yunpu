import { useMemo } from 'react';
import { useAuthStore } from '../features/auth/useAuthStore';
import { usePreferencesStore } from '../store/usePreferencesStore';
import type { UserProfile } from '../types';

export function useCurrentUserProfile(): UserProfile {
  const authUser = useAuthStore((s) => s.user);
  const profileBio = usePreferencesStore((s) => s.profileBio);

  return useMemo(
    () => ({
      name: authUser ? authUser.name || authUser.email : '',
      email: authUser?.email || '',
      role: authUser ? '家族成员' : '',
      bio: authUser ? profileBio : '',
    }),
    [authUser, profileBio],
  );
}

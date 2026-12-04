import { create } from 'zustand';
import { errorMessage } from '../../lib/api';
import { useWorkspaceStore } from '../../store/useWorkspaceStore';
import {
  fetchSession,
  signInRequest,
  signInWithSmsRequest,
  signOutRequest,
  signUpRequest,
  type AuthUser,
  type SignInPayload,
  type SignUpPayload,
} from './api';

type AuthStatus = 'loading' | 'authenticated' | 'anonymous';

interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  bootstrapped: boolean;

  bootstrap: () => Promise<void>;
  refreshSession: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<SignInPayload>;
  signInWithSms: (
    phone: string,
    code: string,
    inviteToken?: string,
  ) => Promise<SignInPayload>;
  completeExternalAuth: (payload: SignInPayload) => void;
  signUp: (
    email: string,
    password: string,
    inviteToken?: string,
  ) => Promise<SignUpPayload>;
  signOut: () => Promise<void>;
  markUnauthorized: () => void;
  setUserName: (name: string) => void;
  patchUser: (partial: Partial<AuthUser>) => void;
  clearError: () => void;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  status: 'loading',
  user: null,
  error: null,
  bootstrapped: false,

  bootstrap: async () => {
    if (get().bootstrapped) return;
    set({ bootstrapped: true });
    await get().refreshSession();
  },

  refreshSession: async () => {
    try {
      const session = await fetchSession();
      if (!session.user) {
        set({ status: 'anonymous', user: null, error: null });
        return;
      }
      set({ status: 'authenticated', user: session.user, error: null });
    } catch (error) {
      set({ status: 'anonymous', user: null, error: errorMessage(error) });
    }
  },

  signIn: async (email, password) => {
    set({ error: null });
    try {
      const payload = await signInRequest(email, password);
      set({ status: 'authenticated', user: payload.user, error: null });
      return payload;
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    }
  },

  signInWithSms: async (phone, code, inviteToken) => {
    set({ error: null });
    try {
      const payload = await signInWithSmsRequest(phone, code, inviteToken);
      set({ status: 'authenticated', user: payload.user, error: null });
      return payload;
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    }
  },

  completeExternalAuth: (payload) => {
    set({ status: 'authenticated', user: payload.user, error: null });
  },

  signUp: async (email, password, inviteToken) => {
    set({ error: null });
    try {
      const payload = await signUpRequest(email, password, inviteToken);
      set({ status: 'authenticated', user: payload.user, error: null });
      return payload;
    } catch (error) {
      set({ error: errorMessage(error) });
      throw error;
    }
  },

  signOut: async () => {
    try {
      await signOutRequest();
    } finally {
      useWorkspaceStore.getState().resetWorkspaceSession();
      set({ status: 'anonymous', user: null, error: null });
    }
  },

  markUnauthorized: () => {
    const { status } = get();
    if (status === 'anonymous') return;
    const wasAuthenticated = status === 'authenticated';
    useWorkspaceStore.getState().resetWorkspaceSession();
    set({
      status: 'anonymous',
      user: null,
      error: wasAuthenticated
        ? '登录状态已失效或浏览器未保存会话 Cookie，请重新登录'
        : null,
    });
  },

  setUserName: (name) =>
    set((state) => ({
      user: state.user ? { ...state.user, name } : null,
    })),

  patchUser: (partial) =>
    set((state) => ({
      user: state.user ? { ...state.user, ...partial } : null,
    })),

  clearError: () => set({ error: null }),
}));

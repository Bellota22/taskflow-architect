import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  AUTH_EXPIRED_EVENT,
  authEvents,
  request,
} from '../lib/api-client';
import { clearAuth, loadAuth, saveAuth } from '../lib/auth-storage';
import type { StoredAuth } from '../lib/auth-storage';
import type { AuthResponse, LoginInput, RegisterInput, User } from '../lib/types';

interface AuthContextValue {
  token: string | null;
  email: string | null;
  isAuthenticated: boolean;
  login: (input: LoginInput) => Promise<void>;
  register: (input: RegisterInput) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<StoredAuth | null>(() => loadAuth());
  const queryClient = useQueryClient();

  const clearSession = useCallback(() => {
    clearAuth();
    setAuth(null);
    queryClient.clear();
  }, [queryClient]);

  useEffect(() => {
    authEvents.addEventListener(AUTH_EXPIRED_EVENT, clearSession);
    return () => authEvents.removeEventListener(AUTH_EXPIRED_EVENT, clearSession);
  }, [clearSession]);

  const login = useCallback(async (input: LoginInput) => {
    const response = await request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: input,
    });
    const nextAuth = { token: response.accessToken, email: input.email };
    queryClient.clear();
    saveAuth(nextAuth);
    setAuth(nextAuth);
  }, [queryClient]);

  const register = useCallback(async (input: RegisterInput) => {
    await request<User>('/auth/register', { method: 'POST', body: input });
    await login({ email: input.email, password: input.password });
  }, [login]);

  const value = useMemo<AuthContextValue>(() => ({
    token: auth?.token ?? null,
    email: auth?.email ?? null,
    isAuthenticated: auth !== null,
    login,
    register,
    logout: clearSession,
  }), [auth, login, register, clearSession]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe usarse dentro de AuthProvider.');
  return context;
}

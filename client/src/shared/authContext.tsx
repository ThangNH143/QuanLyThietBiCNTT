/**
 * client/src/shared/authContext.tsx
 * Live SSO Session Authentication Context for QuanLyThietBiCNTT v3.0 SPA.
 * Reference: docs/ARCHITECTURE.md Section 2.2, docs/API-CONTRACTS.md Section 1.3 & 2.1,
 *            docs/UI-DESIGN.md Section 4.1.
 *
 * Security Rules:
 *  - ZERO auth/session/CSRF tokens stored in localStorage or sessionStorage.
 *  - Bootstraps session on mount via `GET /api/v1/core/auth/csrf` & `GET /api/v1/core/auth/me`.
 *  - Synchronizes `activeRole` into `<RoleProvider>` from `design-system/components/RequireRole.tsx`.
 *  - Handles `401 UNAUTHENTICATED` (with `?next=` mobile QR redirect), `403 PASSWORD_CHANGE_REQUIRED`
 *    (opens non-closable forced ChangePasswordModal), and `409 CONCURRENT_MODIFICATION`.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { RoleProvider } from '../design-system/components/RequireRole';
import {
  apiClient,
  ApiClientError,
  clearCsrfToken,
  fetchCsrfToken,
  registerApiClientHandlers,
  setCsrfToken
} from './apiClient';
import type { AuthAccount, UserRole } from './types';

export interface AuthContextValue {
  account: AuthAccount | null;
  activeRole: UserRole;
  isLoadingSession: boolean;
  isAuthenticated: boolean;
  mustChangePasswordRequired: boolean;
  setMustChangePasswordRequired: (required: boolean) => void;
  concurrentModificationError: string | null;
  clearConcurrentModificationError: () => void;
  lastUnauthorizedRedirectUrl: string | null;
  refreshSession: () => Promise<AuthAccount | null>;
  login: (username: string, password: string) => Promise<AuthAccount>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<AuthAccount>;
  setAccountSession: (account: AuthAccount | null, csrfToken?: string | null) => void;
  logoutLocal: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  initialAccount?: AuthAccount | null;
  onNavigateLogin?: (loginRedirectUrl: string) => void;
  children: React.ReactNode;
}

export function AuthProvider({
  initialAccount = null,
  onNavigateLogin,
  children
}: AuthProviderProps): React.ReactElement {
  const [account, setAccount] = useState<AuthAccount | null>(initialAccount);
  const [isLoadingSession, setIsLoadingSession] = useState<boolean>(initialAccount === null);
  const [mustChangePasswordRequired, setMustChangePasswordRequired] = useState<boolean>(
    Boolean(initialAccount?.mustChangePassword)
  );
  const [concurrentModificationError, setConcurrentModificationError] = useState<string | null>(
    null
  );
  const [lastUnauthorizedRedirectUrl, setLastUnauthorizedRedirectUrl] = useState<string | null>(
    null
  );

  const activeRole: UserRole = account?.role ?? 'viewer';

  const setAccountSession = useCallback(
    (nextAccount: AuthAccount | null, csrfToken?: string | null) => {
      setAccount(nextAccount);
      setMustChangePasswordRequired(Boolean(nextAccount?.mustChangePassword));
      if (csrfToken !== undefined) {
        setCsrfToken(csrfToken);
      }
    },
    []
  );

  const logoutLocal = useCallback(() => {
    setAccount(null);
    setMustChangePasswordRequired(false);
    clearCsrfToken();
  }, []);

  const clearConcurrentModificationError = useCallback(() => {
    setConcurrentModificationError(null);
  }, []);

  const refreshSession = useCallback(async (): Promise<AuthAccount | null> => {
    setIsLoadingSession(true);
    try {
      await fetchCsrfToken().catch(() => '');
      const data = await apiClient.get<{ account: AuthAccount; csrfToken?: string | null }>(
        '/api/v1/core/auth/me'
      );
      setAccountSession(data.account, data.csrfToken);
      return data.account;
    } catch {
      setAccount(null);
      setMustChangePasswordRequired(false);
      return null;
    } finally {
      setIsLoadingSession(false);
    }
  }, [setAccountSession]);

  const login = useCallback(
    async (username: string, password: string): Promise<AuthAccount> => {
      const data = await apiClient.post<{ account: AuthAccount; csrfToken: string }>(
        '/api/v1/core/auth/login',
        { username, password }
      );
      setAccountSession(data.account, data.csrfToken);
      return data.account;
    },
    [setAccountSession]
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiClient.post('/api/v1/core/auth/logout');
    } catch {
      // Clear client state even if session already expired on server
    } finally {
      logoutLocal();
    }
  }, [logoutLocal]);

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<AuthAccount> => {
      const data = await apiClient.post<{ account: AuthAccount; csrfToken?: string | null }>(
        '/api/v1/core/auth/change-password',
        { currentPassword, newPassword }
      );
      setAccountSession(data.account, data.csrfToken);
      return data.account;
    },
    [setAccountSession]
  );

  useEffect(() => {
    if (initialAccount === null) {
      void refreshSession();
    }
  }, [initialAccount, refreshSession]);

  useEffect(() => {
    const unregister = registerApiClientHandlers({
      onUnauthorized: ({ loginRedirectUrl }) => {
        setAccount(null);
        setMustChangePasswordRequired(false);
        setLastUnauthorizedRedirectUrl(loginRedirectUrl);
        onNavigateLogin?.(loginRedirectUrl);
      },
      onPasswordChangeRequired: () => {
        setMustChangePasswordRequired(true);
      },
      onConcurrentModification: (error: ApiClientError) => {
        setConcurrentModificationError(
          error.message ||
            'Dữ liệu vừa được người dùng khác cập nhật. Vui lòng tải lại trước khi lưu.'
        );
      }
    });
    return unregister;
  }, [onNavigateLogin]);

  const value = useMemo<AuthContextValue>(
    () => ({
      account,
      activeRole,
      isLoadingSession,
      isAuthenticated: Boolean(account),
      mustChangePasswordRequired,
      setMustChangePasswordRequired,
      concurrentModificationError,
      clearConcurrentModificationError,
      lastUnauthorizedRedirectUrl,
      refreshSession,
      login,
      logout,
      changePassword,
      setAccountSession,
      logoutLocal
    }),
    [
      account,
      activeRole,
      isLoadingSession,
      mustChangePasswordRequired,
      concurrentModificationError,
      clearConcurrentModificationError,
      lastUnauthorizedRedirectUrl,
      refreshSession,
      login,
      logout,
      changePassword,
      setAccountSession,
      logoutLocal
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      <RoleProvider role={activeRole}>{children}</RoleProvider>
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an <AuthProvider>.');
  }
  return ctx;
}

export { apiClient };
export default AuthProvider;

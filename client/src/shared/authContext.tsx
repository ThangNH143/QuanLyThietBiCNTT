/**
 * client/src/shared/authContext.tsx
 * Centralized Authentication & SSO Session Context + Phase 2B Dev Role Switcher state.
 * Reference: docs/ARCHITECTURE.md Section 2.2, docs/API-CONTRACTS.md Section 1.3 & 2.1,
 *            docs/UI-DESIGN.md Section 3.
 *
 * Security Rules:
 *  - ZERO auth/session/CSRF tokens stored in localStorage or sessionStorage.
 *  - Bridges `activeRole` into `<RoleProvider>` from `design-system/components/RequireRole.tsx`.
 *  - Connects `apiClient` global error handlers for `401 UNAUTHENTICATED` (with `?next=` mobile QR support),
 *    `403 PASSWORD_CHANGE_REQUIRED`, and `409 CONCURRENT_MODIFICATION`.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { RoleProvider } from '../design-system/components/RequireRole';
import {
  apiClient,
  ApiClientError,
  clearCsrfToken,
  registerApiClientHandlers,
  setCsrfToken
} from './apiClient';
import type { AuthAccount, UserRole } from './types';

export interface AuthContextValue {
  account: AuthAccount | null;
  activeRole: UserRole;
  devRole: UserRole;
  setDevRole: (role: UserRole) => void;
  isAuthenticated: boolean;
  mustChangePasswordRequired: boolean;
  setMustChangePasswordRequired: (required: boolean) => void;
  concurrentModificationError: string | null;
  clearConcurrentModificationError: () => void;
  lastUnauthorizedRedirectUrl: string | null;
  setAccountSession: (account: AuthAccount | null, csrfToken?: string | null) => void;
  logoutLocal: () => void;
}

const DEFAULT_DEV_ACCOUNTS: Record<UserRole, AuthAccount> = {
  admin: {
    id: 1,
    username: 'admin',
    fullName: 'Nguyễn Hoàng Thắng',
    role: 'admin',
    deptName: 'Phòng Công Nghệ Thông Tin',
    mustChangePassword: false,
    apps: ['itam', 'reports']
  },
  technician: {
    id: 2,
    username: 'kythuat.cntt',
    fullName: 'Trần Minh Khoa',
    role: 'technician',
    deptName: 'Phòng Công Nghệ Thông Tin',
    mustChangePassword: false,
    apps: ['itam']
  },
  viewer: {
    id: 3,
    username: 'xem.khoanoi',
    fullName: 'BS. Lê Thị Hồng Hạnh',
    role: 'viewer',
    deptName: 'Khoa Nội Tổng Hợp',
    mustChangePassword: false,
    apps: ['itam']
  }
};

const AuthContext = createContext<AuthContextValue | null>(null);

export interface AuthProviderProps {
  initialRole?: UserRole;
  initialAccount?: AuthAccount | null;
  onNavigateLogin?: (loginRedirectUrl: string) => void;
  children: React.ReactNode;
}

export function AuthProvider({
  initialRole = 'admin',
  initialAccount = null,
  onNavigateLogin,
  children
}: AuthProviderProps): React.ReactElement {
  const [devRole, setDevRoleState] = useState<UserRole>(initialRole);
  const [account, setAccount] = useState<AuthAccount | null>(initialAccount);
  const [mustChangePasswordRequired, setMustChangePasswordRequired] = useState<boolean>(
    Boolean(initialAccount?.mustChangePassword)
  );
  const [concurrentModificationError, setConcurrentModificationError] = useState<string | null>(
    null
  );
  const [lastUnauthorizedRedirectUrl, setLastUnauthorizedRedirectUrl] = useState<string | null>(
    null
  );

  const activeAccount = account ?? DEFAULT_DEV_ACCOUNTS[devRole];
  const activeRole: UserRole = activeAccount.role;

  const setDevRole = useCallback((nextRole: UserRole) => {
    setDevRoleState(nextRole);
    setAccount((prev) => (prev ? { ...prev, role: nextRole } : null));
  }, []);

  const setAccountSession = useCallback(
    (nextAccount: AuthAccount | null, csrfToken?: string | null) => {
      setAccount(nextAccount);
      if (nextAccount) {
        setDevRoleState(nextAccount.role);
        setMustChangePasswordRequired(Boolean(nextAccount.mustChangePassword));
      } else {
        setMustChangePasswordRequired(false);
      }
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
      account: activeAccount,
      activeRole,
      devRole,
      setDevRole,
      isAuthenticated: Boolean(activeAccount),
      mustChangePasswordRequired,
      setMustChangePasswordRequired,
      concurrentModificationError,
      clearConcurrentModificationError,
      lastUnauthorizedRedirectUrl,
      setAccountSession,
      logoutLocal
    }),
    [
      activeAccount,
      activeRole,
      devRole,
      setDevRole,
      mustChangePasswordRequired,
      concurrentModificationError,
      clearConcurrentModificationError,
      lastUnauthorizedRedirectUrl,
      setAccountSession,
      logoutLocal
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      <RoleProvider role={activeRole} onRoleChange={setDevRole}>
        {children}
      </RoleProvider>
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

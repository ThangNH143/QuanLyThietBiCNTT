/**
 * client/src/design-system/components/RequireRole.tsx
 * Role-Based Access Control (RBAC) visual guard component and Role Context for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 3 & docs/PROJECT-RULES.md Section 5.4.
 *
 * Strictly independent of `client/src/features/` so it can be reused across all hospital WebApps.
 */

import React, { createContext, useContext } from 'react';

export type DesignSystemRole = 'admin' | 'technician' | 'viewer';

const ROLE_WEIGHT: Record<DesignSystemRole, number> = {
  viewer: 1,
  technician: 2,
  admin: 3
};

export interface RoleContextValue {
  role: DesignSystemRole;
  setRole?: (nextRole: DesignSystemRole) => void;
}

const RoleContext = createContext<RoleContextValue>({
  role: 'viewer'
});

export interface RoleProviderProps {
  role: DesignSystemRole;
  onRoleChange?: (nextRole: DesignSystemRole) => void;
  children: React.ReactNode;
}

export function RoleProvider({ role, onRoleChange, children }: RoleProviderProps): React.ReactElement {
  return (
    <RoleContext.Provider value={{ role, setRole: onRoleChange }}>
      {children}
    </RoleContext.Provider>
  );
}

export function useCurrentRole(): RoleContextValue {
  return useContext(RoleContext);
}

/**
 * Checks if `currentRole` is authorized against `allowedRoles` or `minRole`.
 */
export function hasRequiredRole(
  currentRole: DesignSystemRole,
  allowedRoles?: readonly DesignSystemRole[],
  minRole?: DesignSystemRole
): boolean {
  if (allowedRoles && allowedRoles.length > 0) {
    return allowedRoles.includes(currentRole);
  }
  if (minRole) {
    return (ROLE_WEIGHT[currentRole] ?? 0) >= (ROLE_WEIGHT[minRole] ?? 999);
  }
  return true;
}

export interface RequireRoleProps {
  /** Explicit list of roles allowed to see `children` (e.g. `['admin']` or `['admin', 'technician']`). */
  allowedRoles?: readonly DesignSystemRole[];
  /** Optional minimum hierarchical role (`'viewer' | 'technician' | 'admin'`). */
  minRole?: DesignSystemRole;
  /** Optional explicit role override (falls back to `RoleContext`). */
  currentRole?: DesignSystemRole;
  /** Optional fallback element when unauthorized (defaults to `null` — completely hidden). */
  fallback?: React.ReactNode;
  children: React.ReactNode;
}

/**
 * Completely hides unauthorized buttons, tabs, or sections when the active user role
 * is not in `allowedRoles` (server always enforces RBAC independently).
 */
export function RequireRole({
  allowedRoles,
  minRole,
  currentRole,
  fallback = null,
  children
}: RequireRoleProps): React.ReactElement | null {
  const ctx = useCurrentRole();
  const effectiveRole = currentRole ?? ctx.role;

  if (!hasRequiredRole(effectiveRole, allowedRoles, minRole)) {
    return fallback ? <>{fallback}</> : null;
  }

  return <>{children}</>;
}

export default RequireRole;

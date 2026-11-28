/**
 * client/src/app/providers.tsx
 * Global Application Providers (AppErrorBoundary, TanStack QueryClientProvider, AuthProvider, ToastProvider).
 * Reference: docs/ARCHITECTURE.md Section 3.1, 3.2, 5.
 */

import React, { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AppErrorBoundary } from '../design-system/components/AppErrorBoundary';
import { ToastProvider } from '../design-system/components/Toast';
import { AuthProvider } from '../shared/authContext';

export function AppProviders({ children }: { children: React.ReactNode }): React.ReactElement {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            refetchOnWindowFocus: false,
            retry: 1
          }
        }
      })
  );

  return (
    <AppErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <AuthProvider initialRole="admin">
          <ToastProvider>{children}</ToastProvider>
        </AuthProvider>
      </QueryClientProvider>
    </AppErrorBoundary>
  );
}

export default AppProviders;

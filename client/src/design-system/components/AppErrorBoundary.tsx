/**
 * client/src/design-system/components/AppErrorBoundary.tsx
 * Global React Render Error Boundary styled with BVĐKKV Long Khánh visual identity.
 * Prevents white screens across 200 LAN workstations and pairs with `vite:preloadError` in `main.tsx`.
 * Reference: docs/UI-DESIGN.md Section 3 & docs/ARCHITECTURE.md Section 3.2.
 */

import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export interface AppErrorBoundaryProps {
  children: React.ReactNode;
  fallbackTitle?: string;
  onReset?: () => void;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: ''
    };
  }

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const message =
      error instanceof Error ? error.message : 'Đã xảy ra lỗi hiển thị giao diện không mong muốn.';
    return {
      hasError: true,
      errorMessage: message
    };
  }

  componentDidCatch(error: unknown, errorInfo: React.ErrorInfo): void {
    console.error('[AppErrorBoundary] Caught UI rendering exception:', error, errorInfo);
  }

  handleReload = (): void => {
    if (this.props.onReset) {
      this.setState({ hasError: false, errorMessage: '' });
      this.props.onReset();
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        role="alert"
        className="flex min-h-[320px] w-full items-center justify-center bg-[#F4F7FA] p-6"
      >
        <div className="bvlk-card max-w-lg border-t-4 border-t-[#00548F] p-6 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FEE2E2] text-[#DC2626]">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="mt-3 text-base font-bold text-[#0F172A]">
            {this.props.fallbackTitle ||
              'Hệ thống vừa được cập nhật hoặc gặp sự cố hiển thị tạm thời'}
          </h2>
          <p className="mt-1.5 text-xs text-[#475569]">
            Bệnh viện ĐKKV Long Khánh — Phòng Công Nghệ Thông Tin. Vui lòng bấm nút tải lại ứng
            dụng bên dưới để đồng bộ phiên bản mới nhất.
          </p>
          {this.state.errorMessage ? (
            <p className="mt-2 rounded-lg bg-[#F1F5F9] px-3 py-2 font-mono text-xs text-[#475569]">
              {this.state.errorMessage}
            </p>
          ) : null}
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-2 rounded-lg bg-[#0B8A5C] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
            >
              <RefreshCw className="h-4 w-4" />
              <span>Tải lại ứng dụng</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}

export default AppErrorBoundary;

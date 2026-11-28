/**
 * client/src/features/auth/LoginPage.tsx
 * Hospital SSO Login Screen (`/login`) supporting `?next=` deep-link redirect (mobile QR scan).
 * Reference: docs/UI-DESIGN.md Section 4.1, docs/API-CONTRACTS.md Section 2.1 & 3.3.
 */

import React, { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Activity, AlertCircle, Eye, EyeOff, Loader2, Lock, LogIn, User } from 'lucide-react';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';

/**
 * Validates `?next=` parameter so only safe internal relative SPA paths are followed.
 */
function sanitizeNextPath(rawNext: string | null): string {
  if (!rawNext) return '/';
  const trimmed = rawNext.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.startsWith('/login')) {
    return '/';
  }
  return trimmed;
}

export function LoginPage(): React.ReactElement {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, isAuthenticated } = useAuth();

  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [isPending, setIsPending] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [logoFailed, setLogoFailed] = useState<boolean>(false);

  const nextPath = sanitizeNextPath(searchParams.get('next'));
  const logoUrl = `${import.meta.env.BASE_URL || '/QuanLyThietBiCNTT/'}logo-benhvien.png`;

  React.useEffect(() => {
    if (isAuthenticated) {
      navigate(nextPath, { replace: true });
    }
  }, [isAuthenticated, navigate, nextPath]);

  const handleSubmit = async (event: React.FormEvent): Promise<void> => {
    event.preventDefault();
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setErrorMessage('Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu.');
      return;
    }

    setErrorMessage('');
    setIsPending(true);
    try {
      await login(trimmedUser, password);
      navigate(nextPath, { replace: true });
    } catch (err) {
      if (err instanceof ApiClientError) {
        setErrorMessage(err.message);
      } else {
        setErrorMessage('Không thể kết nối máy chủ xác thực. Vui lòng thử lại.');
      }
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#F4F7FA] text-[#0F172A]">
      {/* Medical Blue Top Header Band (#00548F) */}
      <div className="h-2 w-full bg-[#00548F]" />

      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">
          <div className="bvlk-card overflow-hidden border-[#CBD5E1] shadow-lg">
            {/* Hospital Identity Header */}
            <div className="bg-[#00548F] px-6 py-6 text-center text-white">
              <div className="mx-auto flex h-16 w-16 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-md">
                {!logoFailed ? (
                  <img
                    src={logoUrl}
                    alt="Logo Bệnh viện ĐKKV Long Khánh"
                    onError={() => setLogoFailed(true)}
                    className="h-full w-full object-contain"
                  />
                ) : (
                  <Activity className="h-9 w-9 text-[#00548F]" />
                )}
              </div>

              <p className="mt-3 text-[11px] font-bold tracking-widest text-sky-200 uppercase">
                Sở Y Tế Đồng Nai
              </p>
              <h1 className="mt-1 text-base font-extrabold tracking-wide text-white uppercase">
                BỆNH VIỆN ĐA KHOA KHU VỰC LONG KHÁNH
              </h1>
              <p className="mt-1 text-xs font-medium text-sky-100">
                Hệ thống Quản lý Thiết bị CNTT · Đăng nhập SSO Nội bộ
              </p>
            </div>

            {/* Login Form Body */}
            <form onSubmit={handleSubmit} className="space-y-4 p-6" noValidate>
              {nextPath !== '/' ? (
                <div className="rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3 py-2 text-xs text-[#075985]">
                  Đăng nhập để tiếp tục truy cập: <strong className="font-mono">{nextPath}</strong>
                </div>
              ) : null}

              {errorMessage ? (
                <div
                  role="alert"
                  data-testid="login-error-alert"
                  className="flex items-start gap-2.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
                  <span>{errorMessage}</span>
                </div>
              ) : null}

              <div className="space-y-1">
                <label
                  htmlFor="login-username"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Tên đăng nhập <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                  <input
                    id="login-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    autoFocus
                    disabled={isPending}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="Nhập tên tài khoản (VD: admin)"
                    className="bvlk-input w-full pl-9"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-semibold text-[#475569]"
                >
                  Mật khẩu <span className="text-[#DC2626]">*</span>
                </label>
                <div className="relative">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                  <input
                    id="login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    disabled={isPending}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Nhập mật khẩu"
                    className="bvlk-input w-full pr-10 pl-9"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute top-1/2 right-2.5 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                data-testid="login-submit-btn"
                disabled={isPending}
                className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#0B8A5C] px-4 text-sm font-bold text-white shadow-sm transition hover:bg-[#09704A] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <LogIn className="h-4 w-4" />
                )}
                <span>{isPending ? 'Đang xác thực...' : 'Đăng nhập'}</span>
              </button>

              <p className="pt-2 text-center text-[11px] text-[#64748B]">
                Phòng Công Nghệ Thông Tin — BVĐKKV Long Khánh © 2026
                <br />
                Vận hành 100% mạng LAN nội bộ · Bảo mật phiên HttpOnly SSO
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;

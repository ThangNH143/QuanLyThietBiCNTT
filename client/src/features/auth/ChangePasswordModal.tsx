/**
 * client/src/features/auth/ChangePasswordModal.tsx
 * Mandatory First-Login / Voluntary Personal Change Password Modal.
 * Reference: docs/UI-DESIGN.md Section 4.1, docs/API-CONTRACTS.md Section 2.1.
 *
 * When `forced = true` (`account.mustChangePassword === true`):
 *  - Sets `<Modal preventClose={true}>` so there is NO close (X) button, NO Cancel button,
 *    and Escape/backdrop click cannot bypass the mandatory password change!
 */

import React, { useEffect, useState } from 'react';
import { AlertCircle, KeyRound, Loader2, LogOut, ShieldAlert } from 'lucide-react';
import { Modal, useToast } from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';

export interface ChangePasswordModalProps {
  isOpen: boolean;
  /** True when `account.mustChangePassword === true` -> locks modal with zero close buttons. */
  forced?: boolean;
  onClose: () => void;
}

export function ChangePasswordModal({
  isOpen,
  forced = false,
  onClose
}: ChangePasswordModalProps): React.ReactElement {
  const { changePassword, logout, account } = useAuth();
  const { showToast } = useToast();

  const [currentPassword, setCurrentPassword] = useState<string>('');
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [isPending, setIsPending] = useState<boolean>(false);
  const [generalError, setGeneralError] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (isOpen) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setGeneralError('');
      setFieldErrors({});
      setIsPending(false);
    }
  }, [isOpen]);

  const handleSubmit = async (e?: React.FormEvent): Promise<void> => {
    e?.preventDefault();
    const nextErrors: Record<string, string> = {};

    if (!currentPassword) {
      nextErrors.currentPassword = 'Vui lòng nhập mật khẩu hiện tại.';
    }
    if (newPassword.length < 8) {
      nextErrors.newPassword = 'Mật khẩu mới phải có tối thiểu 8 ký tự.';
    } else if (newPassword === currentPassword) {
      nextErrors.newPassword = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    }
    if (confirmPassword !== newPassword) {
      nextErrors.confirmPassword = 'Mật khẩu xác nhận không khớp.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setGeneralError('');
    setIsPending(true);

    try {
      await changePassword(currentPassword, newPassword);
      showToast({
        title: 'Đổi mật khẩu thành công',
        description: 'Tài khoản của bạn đã sẵn sàng sử dụng hệ thống.',
        variant: 'success'
      });
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setFieldErrors(err.fieldErrors);
        } else {
          setGeneralError(err.message);
        }
      } else {
        setGeneralError('Không thể đổi mật khẩu lúc này. Vui lòng thử lại.');
      }
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      preventClose={forced}
      size="md"
      title={
        forced
          ? 'Bắt buộc Đổi mật khẩu Lần đầu Đăng nhập'
          : 'Đổi mật khẩu Cá nhân'
      }
      subtitle={
        forced
          ? `Tài khoản "${account?.username || ''}" đang sử dụng mật khẩu tạm. Vui lòng đặt mật khẩu mới (≥ 8 ký tự) để tiếp tục.`
          : 'Mật khẩu mới tối thiểu 8 ký tự và khác mật khẩu hiện tại.'
      }
      footer={
        <div className="flex items-center justify-between gap-2">
          {forced ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => void logout()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 text-xs font-semibold text-[#DC2626] transition hover:bg-[#FEE2E2] disabled:opacity-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Đăng xuất</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isPending}
              onClick={onClose}
              className="inline-flex h-9 items-center justify-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] transition hover:bg-[#F1F5F9] disabled:opacity-50"
            >
              Đóng
            </button>
          )}

          <button
            type="button"
            data-testid="submit-change-password-btn"
            disabled={isPending}
            onClick={() => void handleSubmit()}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <KeyRound className="h-3.5 w-3.5" />
            )}
            <span>{isPending ? 'Đang lưu...' : 'Lưu mật khẩu mới'}</span>
          </button>
        </div>
      }
    >
      <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
        {forced ? (
          <div
            data-testid="forced-password-banner"
            className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]"
          >
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
            <span>
              Theo quy định bảo mật Bệnh viện, bạn bắt buộc phải đổi mật khẩu tạm trước khi sử dụng
              các chức năng nghiệp vụ. Hộp thoại này không thể bỏ qua.
            </span>
          </div>
        ) : null}

        {generalError ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs font-medium text-[#991B1B]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <span>{generalError}</span>
          </div>
        ) : null}

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[#475569]">
            Mật khẩu hiện tại (hoặc mật khẩu tạm) <span className="text-[#DC2626]">*</span>
          </label>
          <input
            type="password"
            autoComplete="current-password"
            disabled={isPending}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className={`bvlk-input w-full ${fieldErrors.currentPassword ? 'border-[#DC2626]' : ''}`}
          />
          {fieldErrors.currentPassword ? (
            <p className="text-xs font-medium text-[#DC2626]">{fieldErrors.currentPassword}</p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[#475569]">
            Mật khẩu mới (tối thiểu 8 ký tự) <span className="text-[#DC2626]">*</span>
          </label>
          <input
            type="password"
            autoComplete="new-password"
            disabled={isPending}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className={`bvlk-input w-full ${fieldErrors.newPassword ? 'border-[#DC2626]' : ''}`}
          />
          {fieldErrors.newPassword ? (
            <p className="text-xs font-medium text-[#DC2626]">{fieldErrors.newPassword}</p>
          ) : null}
        </div>

        <div className="space-y-1">
          <label className="block text-xs font-semibold text-[#475569]">
            Xác nhận mật khẩu mới <span className="text-[#DC2626]">*</span>
          </label>
          <input
            type="password"
            autoComplete="new-password"
            disabled={isPending}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className={`bvlk-input w-full ${fieldErrors.confirmPassword ? 'border-[#DC2626]' : ''}`}
          />
          {fieldErrors.confirmPassword ? (
            <p className="text-xs font-medium text-[#DC2626]">{fieldErrors.confirmPassword}</p>
          ) : null}
        </div>
      </form>
    </Modal>
  );
}

export default ChangePasswordModal;

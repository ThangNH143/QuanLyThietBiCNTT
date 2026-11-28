/**
 * client/src/features/admin/AccountsPage.tsx
 * Admin-only Accounts Management Page (`/admin/accounts`).
 * Reference: docs/PRD.md Section 3.1 (FR-ACC-01..02), docs/API-CONTRACTS.md Section 2.2,
 *            docs/UI-DESIGN.md Section 4.4.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  Copy,
  Edit3,
  KeyRound,
  Lock,
  Plus,
  ShieldAlert,
  Unlock
} from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  FilterCard,
  Modal,
  PageHeader,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import { formatDateTimeVi } from '../../shared/formatters';
import type { UserRole } from '../../shared/types';
import {
  createAccountApi,
  fetchAccountsPaged,
  fetchUsersDropdown,
  resetAccountPasswordApi,
  toggleLockAccountApi,
  unlockAccountApi,
  updateAccountApi,
  type AdminAccountRow
} from './api';

const ROLE_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả vai trò' },
  { value: 'admin', label: 'Quản trị viên (Admin)' },
  { value: 'technician', label: 'Kỹ thuật viên CNTT (Technician)' },
  { value: 'viewer', label: 'Người xem / Tra cứu (Viewer)' }
];

const FORM_ROLE_OPTIONS: readonly SearchableSelectOption[] = ROLE_OPTIONS.slice(1);

const LOCK_FILTER_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'false', label: 'Đang hoạt động' },
  { value: 'true', label: 'Đã khóa' }
];

export function AccountsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const { account: currentAccount } = useAuth();
  const { showToast } = useToast();

  // Filter & Pagination State
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [roleFilter, setRoleFilter] = useState<string | number | null>('all');
  const [lockFilter, setLockFilter] = useState<string | number | null>('all');

  // Create/Edit Modal State
  const [editingAccount, setEditingAccount] = useState<AdminAccountRow | null>(null);
  const [isFormOpen, setIsFormOpen] = useState<boolean>(false);
  const [formUsername, setFormUsername] = useState<string>('');
  const [formFullName, setFormFullName] = useState<string>('');
  const [formRole, setFormRole] = useState<UserRole>('technician');
  const [formUserId, setFormUserId] = useState<string | number | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // One-Time Temporary Password Display Modal
  const [tempPasswordInfo, setTempPasswordInfo] = useState<{
    username: string;
    fullName: string;
    temporaryPassword: string;
    mode: 'create' | 'reset';
  } | null>(null);
  const [copiedTempPass, setCopiedTempPass] = useState<boolean>(false);

  // Confirm Dialog State (Toggle Lock / Reset Password)
  const [confirmAction, setConfirmAction] = useState<{
    type: 'toggle-lock' | 'reset-password' | 'unlock';
    target: AdminAccountRow;
  } | null>(null);

  const accountsQuery = useQuery({
    queryKey: ['admin-accounts', page, limit, debouncedSearch, roleFilter, lockFilter],
    queryFn: () =>
      fetchAccountsPaged({
        page,
        limit,
        search: debouncedSearch || undefined,
        role: roleFilter && roleFilter !== 'all' ? String(roleFilter) : undefined,
        isLocked: lockFilter && lockFilter !== 'all' ? String(lockFilter) : undefined
      })
  });

  const usersDropdownQuery = useQuery({
    queryKey: ['core-users-dropdown'],
    queryFn: fetchUsersDropdown
  });

  const userSelectOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (usersDropdownQuery.data || []).map((u) => ({
        value: u.id,
        label: `${u.name}`,
        sublabel: `${u.code}${u.deptName ? ` · ${u.deptName}` : ''}`
      })),
    [usersDropdownQuery.data]
  );

  const openCreateModal = (): void => {
    setEditingAccount(null);
    setFormUsername('');
    setFormFullName('');
    setFormRole('technician');
    setFormUserId(null);
    setFormErrors({});
    setIsFormOpen(true);
  };

  const openEditModal = (row: AdminAccountRow): void => {
    setEditingAccount(row);
    setFormUsername(row.username);
    setFormFullName(row.fullName);
    setFormRole(row.role);
    setFormUserId(row.userId);
    setFormErrors({});
    setIsFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (editingAccount) {
        return {
          mode: 'edit' as const,
          res: await updateAccountApi(editingAccount.id, {
            fullName: formFullName.trim(),
            role: formRole,
            userId: formUserId ? Number(formUserId) : null
          })
        };
      }
      return {
        mode: 'create' as const,
        res: await createAccountApi({
          username: formUsername.trim(),
          fullName: formFullName.trim(),
          role: formRole,
          userId: formUserId ? Number(formUserId) : null
        })
      };
    },
    onSuccess: (outcome) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-accounts'] });
      setIsFormOpen(false);
      if (outcome.mode === 'create') {
        setCopiedTempPass(false);
        setTempPasswordInfo({
          username: outcome.res.account.username,
          fullName: outcome.res.account.fullName,
          temporaryPassword: outcome.res.temporaryPassword,
          mode: 'create'
        });
        showToast({
          title: 'Tạo tài khoản thành công',
          description: `Đã tạo "${outcome.res.account.username}" với mật khẩu tạm 1 lần.`,
          variant: 'success'
        });
      } else {
        showToast({
          title: 'Cập nhật tài khoản thành công',
          description: `Đã cập nhật thông tin "${outcome.res.account.username}".`,
          variant: 'success'
        });
      }
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        if (Object.keys(err.fieldErrors).length > 0) {
          setFormErrors(err.fieldErrors);
        } else {
          showToast({ title: 'Không thể lưu tài khoản', description: err.message, variant: 'error' });
        }
      }
    }
  });

  const actionMutation = useMutation({
    mutationFn: async (act: NonNullable<typeof confirmAction>) => {
      if (act.type === 'toggle-lock') {
        return { type: act.type, data: await toggleLockAccountApi(act.target.id) };
      }
      if (act.type === 'unlock') {
        return { type: act.type, data: await unlockAccountApi(act.target.id) };
      }
      return { type: act.type, data: await resetAccountPasswordApi(act.target.id) };
    },
    onSuccess: (result) => {
      void queryClient.invalidateQueries({ queryKey: ['admin-accounts'] });
      setConfirmAction(null);
      if (result.type === 'reset-password') {
        const resData = result.data as { account: AdminAccountRow; temporaryPassword: string };
        setCopiedTempPass(false);
        setTempPasswordInfo({
          username: resData.account.username,
          fullName: resData.account.fullName,
          temporaryPassword: resData.temporaryPassword,
          mode: 'reset'
        });
        showToast({
          title: 'Đã đặt lại mật khẩu tạm',
          description: `Tài khoản "${resData.account.username}" sẽ bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp.`,
          variant: 'success'
        });
      } else {
        const resData = result.data as { account: AdminAccountRow };
        showToast({
          title: resData.account.isLocked ? 'Đã khóa tài khoản' : 'Đã mở khóa tài khoản',
          description: `Tài khoản "${resData.account.username}" đã được cập nhật hiệu lực tức thì.`,
          variant: 'success'
        });
      }
    },
    onError: (err) => {
      setConfirmAction(null);
      showToast({
        title: 'Thao tác thất bại',
        description: err instanceof ApiClientError ? err.message : 'Vui lòng thử lại.',
        variant: 'error'
      });
    }
  });

  const handleCopyTempPass = async (): Promise<void> => {
    if (!tempPasswordInfo) return;
    try {
      await navigator.clipboard.writeText(tempPasswordInfo.temporaryPassword);
      setCopiedTempPass(true);
      showToast({ title: 'Đã sao chép mật khẩu tạm vào bộ nhớ tạm', variant: 'info' });
    } catch {
      showToast({
        title: 'Hãy bôi đen và sao chép thủ công mật khẩu tạm',
        variant: 'warning'
      });
    }
  };

  const columns: readonly DataTableColumn<AdminAccountRow>[] = useMemo(
    () => [
      {
        key: 'stt',
        header: 'STT',
        width: '56px',
        align: 'center',
        sticky: 'left',
        tabularNums: true,
        render: (_row, idx) => (page - 1) * limit + idx + 1
      },
      {
        key: 'username',
        header: 'TÊN ĐĂNG NHẬP',
        minWidth: '145px',
        render: (row) => (
          <div>
            <p className="font-bold text-[#005A9C]">{row.username}</p>
            {row.mustChangePassword ? (
              <span className="mt-0.5 inline-block rounded bg-[#FEF3C7] px-1.5 py-0.5 text-[10px] font-semibold text-[#92400E]">
                Chờ đổi MK lần đầu
              </span>
            ) : null}
          </div>
        )
      },
      {
        key: 'fullName',
        header: 'HỌ VÀ TÊN',
        minWidth: '200px',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.fullName}</span>
      },
      {
        key: 'role',
        header: 'VAI TRÒ (RBAC)',
        minWidth: '170px',
        align: 'center',
        render: (row) => <StatusBadge group="role" status={row.role} />
      },
      {
        key: 'user',
        header: 'NHÂN SỰ LIÊN KẾT',
        minWidth: '200px',
        render: (row) =>
          row.userName ? (
            <div>
              <p className="text-xs font-semibold text-[#0F172A]">{row.userName}</p>
              <p className="text-[11px] text-[#64748B]">
                {row.userCode} · {row.deptName || 'Phòng CNTT'}
              </p>
            </div>
          ) : (
            <span className="text-xs text-[#64748B]">— Chưa gắn nhân sự —</span>
          )
      },
      {
        key: 'status',
        header: 'TRẠNG THÁI',
        minWidth: '150px',
        align: 'center',
        render: (row) => {
          const isTempLocked =
            row.lockedUntil && new Date(row.lockedUntil).getTime() > Date.now();
          if (row.isLocked) {
            return <StatusBadge group="usage" status="inactive" label="Đã khóa" />;
          }
          if (isTempLocked) {
            return <StatusBadge group="usage" status="under_repair" label="Khóa tạm 15p" />;
          }
          return <StatusBadge group="usage" status="in_use" label="Hoạt động" />;
        }
      },
      {
        key: 'lastLogin',
        header: 'ĐĂNG NHẬP CUỐI',
        minWidth: '145px',
        align: 'center',
        tabularNums: true,
        render: (row) => (
          <span className="text-xs text-[#475569]">{formatDateTimeVi(row.lastLoginAt)}</span>
        )
      },
      {
        key: 'actions',
        header: 'TÁC VỤ',
        minWidth: '190px',
        align: 'center',
        sticky: 'right',
        render: (row) => {
          const isSelf = currentAccount?.id === row.id;
          const isTempLocked =
            row.lockedUntil && new Date(row.lockedUntil).getTime() > Date.now();
          return (
            <div className="inline-flex items-center justify-center gap-1">
              <button
                type="button"
                title="Chỉnh sửa thông tin & vai trò"
                onClick={() => openEditModal(row)}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#F0F7FF]"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                title="Reset mật khẩu (tạo mật khẩu tạm 1 lần)"
                onClick={() => setConfirmAction({ type: 'reset-password', target: row })}
                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] hover:bg-[#FEF3C7]"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>

              {isTempLocked ? (
                <button
                  type="button"
                  title="Gỡ khóa tạm 15 phút"
                  onClick={() => setConfirmAction({ type: 'unlock', target: row })}
                  className="inline-flex h-7 items-center gap-1 rounded-md border border-[#BBF7D0] bg-[#DCFCE7] px-2 text-[11px] font-semibold text-[#166534] hover:bg-[#BBF7D0]"
                >
                  <Unlock className="h-3 w-3" />
                  <span>Gỡ khóa</span>
                </button>
              ) : null}

              <button
                type="button"
                disabled={isSelf}
                title={
                  isSelf
                    ? 'Không thể tự khóa tài khoản đang đăng nhập'
                    : row.isLocked
                      ? 'Mở khóa tài khoản'
                      : 'Khóa tài khoản tức thì'
                }
                onClick={() => setConfirmAction({ type: 'toggle-lock', target: row })}
                className={`inline-flex h-7 w-7 items-center justify-center rounded-md border transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  row.isLocked
                    ? 'border-[#BBF7D0] bg-[#DCFCE7] text-[#166534] hover:bg-[#BBF7D0]'
                    : 'border-[#FECACA] bg-[#FEF2F2] text-[#DC2626] hover:bg-[#FEE2E2]'
                }`}
              >
                {row.isLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
              </button>
            </div>
          );
        }
      }
    ],
    [page, limit, currentAccount?.id]
  );

  const rows = accountsQuery.data?.data || [];
  const totalItems = accountsQuery.data?.meta?.pagination?.totalItems ?? rows.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quản lý Tài khoản Đăng nhập SSO"
        subtitle="Phân quyền 3 vai trò (Admin / Kỹ thuật viên / Người xem), gắn tối đa 1 tài khoản / 1 nhân sự, khóa hiệu lực tức thì và cấp mật khẩu tạm 1 lần."
        actions={
          <button
            type="button"
            data-testid="btn-create-account"
            onClick={openCreateModal}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Tạo tài khoản mới</span>
          </button>
        }
      />

      <FilterCard
        columns={3}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tên đăng nhập, họ tên, mã nhân sự..."
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setRoleFilter('all');
          setLockFilter('all');
          setPage(1);
        }}
      >
        <SearchableSelect
          label="Vai trò (RBAC)"
          options={ROLE_OPTIONS}
          value={roleFilter}
          onChange={(val) => {
            setRoleFilter(val);
            setPage(1);
          }}
          clearable={false}
        />

        <SearchableSelect
          label="Trạng thái khóa"
          options={LOCK_FILTER_OPTIONS}
          value={lockFilter}
          onChange={(val) => {
            setLockFilter(val);
            setPage(1);
          }}
          clearable={false}
        />
      </FilterCard>

      <DataTable
        caption="Danh sách tài khoản đăng nhập SSO"
        columns={columns}
        data={rows}
        rowKey={(row) => row.id}
        isLoading={accountsQuery.isLoading}
        emptyTitle="Chưa có tài khoản phù hợp với điều kiện lọc"
        emptyDescription="Thử bỏ bộ lọc hoặc bấm nút Tạo tài khoản mới để cấp quyền cho nhân sự bệnh viện."
        pagination={{
          page,
          limit,
          totalItems,
          onPageChange: setPage,
          onLimitChange: (next) => {
            setLimit(next);
            setPage(1);
          }
        }}
      />

      {/* Create / Edit Account Modal */}
      <Modal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        title={
          editingAccount
            ? `Cập nhật Tài khoản: ${editingAccount.username}`
            : 'Tạo Tài khoản Đăng nhập Mới'
        }
        subtitle={
          editingAccount
            ? 'Thay đổi họ tên, vai trò RBAC hoặc nhân sự liên kết.'
            : 'Hệ thống sẽ tự động sinh mật khẩu tạm ngẫu nhiên (chỉ hiển thị 1 lần) và yêu cầu đổi mật khẩu khi đăng nhập lần đầu.'
        }
        size="md"
        isPending={saveMutation.isPending}
        onConfirm={() => saveMutation.mutate()}
        confirmLabel={editingAccount ? 'Lưu thay đổi' : 'Tạo tài khoản'}
      >
        <div className="space-y-3.5">
          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#475569]">
              Tên đăng nhập <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              disabled={Boolean(editingAccount) || saveMutation.isPending}
              value={formUsername}
              onChange={(e) => setFormUsername(e.target.value)}
              placeholder="VD: kythuat.cntt"
              className={`bvlk-input w-full ${formErrors.username ? 'border-[#DC2626]' : ''}`}
            />
            {formErrors.username ? (
              <p className="text-xs font-medium text-[#DC2626]">{formErrors.username}</p>
            ) : null}
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-semibold text-[#475569]">
              Họ và tên hiển thị <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              disabled={saveMutation.isPending}
              value={formFullName}
              onChange={(e) => setFormFullName(e.target.value)}
              placeholder="VD: Trần Minh Khoa"
              className={`bvlk-input w-full ${formErrors.fullName ? 'border-[#DC2626]' : ''}`}
            />
            {formErrors.fullName ? (
              <p className="text-xs font-medium text-[#DC2626]">{formErrors.fullName}</p>
            ) : null}
          </div>

          <SearchableSelect
            label="Vai trò phân quyền (RBAC) *"
            options={FORM_ROLE_OPTIONS}
            value={formRole}
            onChange={(val) => setFormRole((val as UserRole) || 'viewer')}
            clearable={false}
          />

          <SearchableSelect
            label="Liên kết Nhân sự Bệnh viện (dbo.Users — tùy chọn)"
            options={userSelectOptions}
            value={formUserId}
            onChange={setFormUserId}
            placeholder="— Không gắn nhân sự —"
          />
        </div>
      </Modal>

      {/* One-Time Temporary Password Modal */}
      <Modal
        isOpen={Boolean(tempPasswordInfo)}
        onClose={() => setTempPasswordInfo(null)}
        title={
          tempPasswordInfo?.mode === 'create'
            ? 'Tài khoản Đã Được Tạo — Mật khẩu Tạm (Hiện 1 Lần)'
            : 'Đã Đặt lại Mật khẩu Tạm (Hiện 1 Lần)'
        }
        size="md"
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setTempPasswordInfo(null)}
              className="inline-flex h-9 items-center justify-center rounded-lg bg-[#005A9C] px-4 text-xs font-semibold text-white hover:bg-[#004475]"
            >
              Tôi đã lưu mật khẩu tạm — Đóng
            </button>
          </div>
        }
      >
        {tempPasswordInfo ? (
          <div className="space-y-3.5 text-xs">
            <div className="flex items-start gap-2.5 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3 text-[#92400E]">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
              <span>
                <strong>Cảnh báo bảo mật:</strong> Mật khẩu tạm dưới đây chỉ hiển thị{' '}
                <strong>duy nhất 1 lần</strong> và không bao giờ lưu bản rõ trên cơ sở dữ liệu hay
                Nhật ký hệ thống. Vui lòng sao chép bàn giao trực tiếp cho người dùng.
              </span>
            </div>

            <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-4">
              <p className="text-[#475569]">
                Tài khoản:{' '}
                <strong className="text-[#00548F]">{tempPasswordInfo.username}</strong> (
                {tempPasswordInfo.fullName})
              </p>
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-[#005A9C]/30 bg-white px-3.5 py-2.5">
                <code
                  data-testid="one-time-temp-password"
                  className="text-base font-extrabold tracking-wider text-[#0F172A] select-all"
                >
                  {tempPasswordInfo.temporaryPassword}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyTempPass()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3 text-xs font-semibold text-white hover:bg-[#09704A]"
                >
                  {copiedTempPass ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedTempPass ? 'Đã chép' : 'Sao chép'}</span>
                </button>
              </div>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* Confirm Lock / Unlock / Reset Password Dialog */}
      <ConfirmDialog
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        isPending={actionMutation.isPending}
        variant={
          confirmAction?.type === 'toggle-lock' && !confirmAction.target.isLocked
            ? 'danger'
            : 'primary'
        }
        title={
          confirmAction?.type === 'reset-password'
            ? `Đặt lại mật khẩu tài khoản "${confirmAction.target.username}"?`
            : confirmAction?.type === 'unlock'
              ? `Gỡ khóa tạm 15 phút cho "${confirmAction.target.username}"?`
              : confirmAction?.target.isLocked
                ? `Mở khóa tài khoản "${confirmAction?.target.username}"?`
                : `Khóa tài khoản "${confirmAction?.target.username}" ngay lập tức?`
        }
        description={
          confirmAction?.type === 'reset-password'
            ? 'Hệ thống sẽ tạo mật khẩu tạm mới (hiển thị 1 lần), hủy các phiên đang đăng nhập của tài khoản này và bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp.'
            : confirmAction?.type === 'unlock'
              ? 'Xóa bộ đếm đăng nhập sai và cho phép người dùng đăng nhập lại ngay.'
              : confirmAction?.target.isLocked
                ? 'Cho phép tài khoản này đăng nhập trở lại hệ thống.'
                : 'Tài khoản sẽ bị đăng xuất khỏi mọi phiên hiện hành và không thể truy cập hệ thống ngay lập tức.'
        }
        confirmLabel="Xác nhận"
        onConfirm={() => {
          if (confirmAction) {
            actionMutation.mutate(confirmAction);
          }
        }}
      />
    </div>
  );
}

export default AccountsPage;

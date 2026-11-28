/**
 * client/src/features/master-data/DepartmentsPage.tsx
 * Master Data Page for `/departments` with 2 integrated tabs:
 *  - Tab 1: Danh mục Khoa / Phòng (`dbo.Departments`, filter by `code` / `name` / `status`)
 *  - Tab 2: Danh mục Nhân sự (`dbo.Users`, auto-generate Id when HIS Id is omitted)
 * RBAC: Viewer & Technician = Read-only; Admin = Full CRUD via `<RequireRole allowedRoles={['admin']}>`.
 * Reference: docs/PRD.md Section 2.2 & 3.1, docs/UI-DESIGN.md Section 4.4.
 */

import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Edit3,
  PauseCircle,
  PlayCircle,
  Plus,
  Trash2,
  Users
} from 'lucide-react';
import {
  ConfirmDialog,
  DataTable,
  FilterCard,
  Modal,
  PageHeader,
  RequireRole,
  SearchableSelect,
  StatusBadge,
  useToast,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { useAuth } from '../../shared/authContext';
import {
  createDepartmentApi,
  createUserApi,
  deleteDepartmentApi,
  deleteUserApi,
  fetchDepartmentsDropdown,
  fetchDepartmentsPaged,
  fetchUsersPaged,
  toggleDepartmentApi,
  toggleUserApi,
  updateDepartmentApi,
  updateUserApi,
  type DepartmentRow,
  type StaffUserRow
} from './api';

const STATUS_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả trạng thái' },
  { value: 'active', label: 'Đang hoạt động' },
  { value: 'inactive', label: 'Tạm ngưng' }
];

type ActiveTab = 'departments' | 'users';

export function DepartmentsPage(): React.ReactElement {
  const { activeRole } = useAuth();
  const isAdmin = activeRole === 'admin';
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [activeTab, setActiveTab] = useState<ActiveTab>('departments');

  // ==================== TAB 1: DEPARTMENTS ====================
  const [deptPage, setDeptPage] = useState<number>(1);
  const [deptLimit, setDeptLimit] = useState<number>(20);
  const [deptCodeSearch, setDeptCodeSearch] = useState<string>('');
  const [deptNameInput, setDeptNameInput] = useState<string>('');
  const [debouncedDeptName, setDebouncedDeptName] = useState<string>('');
  const [deptStatus, setDeptStatus] = useState<string | number | null>('all');

  const [isDeptModalOpen, setIsDeptModalOpen] = useState<boolean>(false);
  const [editingDept, setEditingDept] = useState<DepartmentRow | null>(null);
  const [deptCode, setDeptCode] = useState<string>('');
  const [deptName, setDeptName] = useState<string>('');
  const [deptNote, setDeptNote] = useState<string>('');
  const [deptErrors, setDeptErrors] = useState<Record<string, string>>({});
  const [deptConfirm, setDeptConfirm] = useState<{
    type: 'toggle' | 'delete';
    row: DepartmentRow;
  } | null>(null);

  const departmentsQuery = useQuery({
    queryKey: ['core-departments', deptPage, deptLimit, deptCodeSearch, debouncedDeptName, deptStatus],
    queryFn: () =>
      fetchDepartmentsPaged({
        page: deptPage,
        limit: deptLimit,
        code: deptCodeSearch.trim() || undefined,
        name: debouncedDeptName.trim() || undefined,
        status: deptStatus && deptStatus !== 'all' ? String(deptStatus) : undefined
      })
  });

  const deptDropdownQuery = useQuery({
    queryKey: ['core-departments-dropdown'],
    queryFn: () => fetchDepartmentsDropdown()
  });

  const saveDeptMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        code: deptCode.trim(),
        name: deptName.trim(),
        note: deptNote.trim() || null
      };
      if (editingDept) {
        return updateDepartmentApi(editingDept.id, payload);
      }
      return createDepartmentApi(payload);
    },
    onSuccess: (saved) => {
      showToast({
        title: editingDept ? 'Đã cập nhật Khoa/Phòng' : 'Đã thêm Khoa/Phòng mới',
        description: `${saved.code} — ${saved.name}`,
        variant: 'success'
      });
      setIsDeptModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['core-departments'] });
      void queryClient.invalidateQueries({ queryKey: ['core-departments-dropdown'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setDeptErrors(err.fieldErrors);
        showToast({ title: 'Không thể lưu Khoa/Phòng', description: err.message, variant: 'error' });
      }
    }
  });

  const deptActionMutation = useMutation({
    mutationFn: async (action: { type: 'toggle' | 'delete'; row: DepartmentRow }) => {
      if (action.type === 'toggle') {
        return toggleDepartmentApi(action.row.id);
      }
      return deleteDepartmentApi(action.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Khoa/Phòng'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại Khoa/Phòng'
              : 'Đã tạm ngưng Khoa/Phòng',
        description: `${vars.row.code} — ${vars.row.name}`,
        variant: 'success'
      });
      setDeptConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['core-departments'] });
      void queryClient.invalidateQueries({ queryKey: ['core-departments-dropdown'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({ title: 'Thao tác thất bại', description: err.message, variant: 'error' });
      }
    }
  });

  const openCreateDeptModal = (): void => {
    setEditingDept(null);
    setDeptCode('');
    setDeptName('');
    setDeptNote('');
    setDeptErrors({});
    setIsDeptModalOpen(true);
  };

  const openEditDeptModal = (row: DepartmentRow): void => {
    setEditingDept(row);
    setDeptCode(row.code);
    setDeptName(row.name);
    setDeptNote(row.note || '');
    setDeptErrors({});
    setIsDeptModalOpen(true);
  };

  const handleSaveDept = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!deptCode.trim()) errs.code = 'Mã khoa/phòng không được để trống.';
    if (deptCode.trim().length > 10) errs.code = 'Mã khoa/phòng tối đa 10 ký tự.';
    if (!deptName.trim()) errs.name = 'Tên khoa/phòng không được để trống.';
    if (Object.keys(errs).length > 0) {
      setDeptErrors(errs);
      return;
    }
    setDeptErrors({});
    saveDeptMutation.mutate();
  };

  const deptColumns: readonly DataTableColumn<DepartmentRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<DepartmentRow>[] = [
      {
        key: 'stt',
        header: 'STT',
        align: 'center',
        width: '64px',
        sticky: 'left',
        render: (_row, idx) => (
          <span className="tabular-nums text-[#64748B]">
            {(deptPage - 1) * deptLimit + idx + 1}
          </span>
        )
      },
      {
        key: 'code',
        header: 'Mã Khoa/Phòng',
        width: '150px',
        render: (row) => (
          <span className="font-mono text-xs font-bold text-[#00548F]">{row.code}</span>
        )
      },
      {
        key: 'name',
        header: 'Tên Khoa / Phòng',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.name}</span>
      },
      {
        key: 'note',
        header: 'Ghi chú',
        render: (row) => <span className="text-xs text-[#475569]">{row.note || '—'}</span>
      },
      {
        key: 'status',
        header: 'Trạng thái',
        align: 'center',
        width: '150px',
        render: (row) =>
          row.isInactive ? (
            <StatusBadge group="usage" status="inactive" label="Tạm ngưng" />
          ) : (
            <StatusBadge group="usage" status="in_use" label="Hoạt động" />
          )
      }
    ];

    if (isAdmin) {
      baseCols.push({
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: '160px',
        sticky: 'right',
        render: (row) => (
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openEditDeptModal(row)}
              title="Sửa khoa/phòng"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#EFF6FF]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setDeptConfirm({ type: 'toggle', row })}
              title={row.isInactive ? 'Kích hoạt lại' : 'Tạm ngưng'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#B45309] hover:bg-[#FEF3C7]"
            >
              {row.isInactive ? (
                <PlayCircle className="h-3.5 w-3.5 text-[#0B8A5C]" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setDeptConfirm({ type: 'delete', row })}
              title="Xóa khoa/phòng"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      });
    }

    return baseCols;
  }, [deptPage, deptLimit, isAdmin]);

  // ==================== TAB 2: USERS (HR STAFF DIRECTORY) ====================
  const [userPage, setUserPage] = useState<number>(1);
  const [userLimit, setUserLimit] = useState<number>(20);
  const [userSearchInput, setUserSearchInput] = useState<string>('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState<string>('');
  const [userDeptFilter, setUserDeptFilter] = useState<string | number | null>('all');
  const [userStatus, setUserStatus] = useState<string | number | null>('all');

  const [isUserModalOpen, setIsUserModalOpen] = useState<boolean>(false);
  const [editingUser, setEditingUser] = useState<StaffUserRow | null>(null);
  const [userHisId, setUserHisId] = useState<string>('');
  const [userCode, setUserCode] = useState<string>('');
  const [userName, setUserName] = useState<string>('');
  const [userDeptId, setUserDeptId] = useState<string | number | null>(null);
  const [userErrors, setUserErrors] = useState<Record<string, string>>({});
  const [userConfirm, setUserConfirm] = useState<{
    type: 'toggle' | 'delete';
    row: StaffUserRow;
  } | null>(null);

  const usersQuery = useQuery({
    queryKey: ['core-users', userPage, userLimit, debouncedUserSearch, userDeptFilter, userStatus],
    queryFn: () =>
      fetchUsersPaged({
        page: userPage,
        limit: userLimit,
        search: debouncedUserSearch.trim() || undefined,
        deptId: userDeptFilter && userDeptFilter !== 'all' ? Number(userDeptFilter) : undefined,
        status: userStatus && userStatus !== 'all' ? String(userStatus) : undefined
      })
  });

  const deptFilterOptions: readonly SearchableSelectOption[] = useMemo(
    () => [
      { value: 'all', label: 'Tất cả Khoa / Phòng' },
      ...(deptDropdownQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`
      }))
    ],
    [deptDropdownQuery.data]
  );

  const deptFormOptions: readonly SearchableSelectOption[] = useMemo(
    () =>
      (deptDropdownQuery.data || []).map((d) => ({
        value: d.id,
        label: `${d.code} — ${d.name}`
      })),
    [deptDropdownQuery.data]
  );

  const saveUserMutation = useMutation({
    mutationFn: async () => {
      if (editingUser) {
        return updateUserApi(editingUser.id, {
          code: userCode.trim(),
          name: userName.trim(),
          deptId: Number(userDeptId)
        });
      }
      const parsedId = userHisId.trim() ? Number.parseInt(userHisId.trim(), 10) : null;
      return createUserApi({
        id: parsedId && Number.isInteger(parsedId) ? parsedId : null,
        code: userCode.trim(),
        name: userName.trim(),
        deptId: userDeptId ? Number(userDeptId) : null
      });
    },
    onSuccess: (saved) => {
      showToast({
        title: editingUser ? 'Đã cập nhật Nhân sự' : 'Đã thêm Nhân sự mới',
        description: `ID #${saved.id} · ${saved.code} — ${saved.name}`,
        variant: 'success'
      });
      setIsUserModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['core-users'] });
      void queryClient.invalidateQueries({ queryKey: ['core-users-dropdown'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setUserErrors(err.fieldErrors);
        showToast({ title: 'Không thể lưu Nhân sự', description: err.message, variant: 'error' });
      }
    }
  });

  const userActionMutation = useMutation({
    mutationFn: async (action: { type: 'toggle' | 'delete'; row: StaffUserRow }) => {
      if (action.type === 'toggle') {
        return toggleUserApi(action.row.id);
      }
      return deleteUserApi(action.row.id);
    },
    onSuccess: (_res, vars) => {
      showToast({
        title:
          vars.type === 'delete'
            ? 'Đã xóa Nhân sự'
            : vars.row.isInactive
              ? 'Đã kích hoạt lại Nhân sự'
              : 'Đã tạm ngưng Nhân sự',
        description: `${vars.row.code} — ${vars.row.name}`,
        variant: 'success'
      });
      setUserConfirm(null);
      void queryClient.invalidateQueries({ queryKey: ['core-users'] });
      void queryClient.invalidateQueries({ queryKey: ['core-users-dropdown'] });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        showToast({ title: 'Thao tác thất bại', description: err.message, variant: 'error' });
      }
    }
  });

  const openCreateUserModal = (): void => {
    setEditingUser(null);
    setUserHisId('');
    setUserCode('');
    setUserName('');
    setUserDeptId(null);
    setUserErrors({});
    setIsUserModalOpen(true);
  };

  const openEditUserModal = (row: StaffUserRow): void => {
    setEditingUser(row);
    setUserHisId(String(row.id));
    setUserCode(row.code);
    setUserName(row.name);
    setUserDeptId(row.deptId);
    setUserErrors({});
    setIsUserModalOpen(true);
  };

  const handleSaveUser = (e: React.FormEvent): void => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!userCode.trim()) errs.code = 'Mã nhân sự không được để trống.';
    if (userCode.trim().length > 10) errs.code = 'Mã nhân sự tối đa 10 ký tự.';
    if (!userName.trim()) errs.name = 'Họ tên nhân sự không được để trống.';
    if (editingUser && !userDeptId) errs.deptId = 'Vui lòng chọn Khoa/Phòng.';
    if (!editingUser && userHisId.trim()) {
      const n = Number(userHisId.trim());
      if (!Number.isInteger(n) || n <= 0) errs.id = 'Id HIS phải là số nguyên dương hoặc để trống.';
    }
    if (Object.keys(errs).length > 0) {
      setUserErrors(errs);
      return;
    }
    setUserErrors({});
    saveUserMutation.mutate();
  };

  const userColumns: readonly DataTableColumn<StaffUserRow>[] = useMemo(() => {
    const baseCols: DataTableColumn<StaffUserRow>[] = [
      {
        key: 'stt',
        header: 'STT',
        align: 'center',
        width: '60px',
        sticky: 'left',
        render: (_row, idx) => (
          <span className="tabular-nums text-[#64748B]">
            {(userPage - 1) * userLimit + idx + 1}
          </span>
        )
      },
      {
        key: 'id',
        header: 'ID Nhân sự',
        align: 'center',
        width: '100px',
        render: (row) => <span className="font-mono text-xs tabular-nums text-[#475569]">#{row.id}</span>
      },
      {
        key: 'code',
        header: 'Mã NV',
        width: '120px',
        render: (row) => <span className="font-mono text-xs font-bold text-[#00548F]">{row.code}</span>
      },
      {
        key: 'name',
        header: 'Họ và tên Nhân sự',
        render: (row) => <span className="font-semibold text-[#0F172A]">{row.name}</span>
      },
      {
        key: 'deptName',
        header: 'Khoa / Phòng',
        render: (row) => (
          <span className="text-xs text-[#334155]">
            {row.deptCode ? `${row.deptCode} — ${row.deptName}` : row.deptName || '—'}
          </span>
        )
      },
      {
        key: 'account',
        header: 'Tài khoản SSO',
        width: '150px',
        render: (row) =>
          row.accountUsername ? (
            <span className="inline-flex items-center rounded-md bg-[#EFF6FF] px-2 py-0.5 font-mono text-xs font-medium text-[#005A9C]">
              @{row.accountUsername}
            </span>
          ) : (
            <span className="text-xs text-[#94A3B8]">Chưa gắn</span>
          )
      },
      {
        key: 'status',
        header: 'Trạng thái',
        align: 'center',
        width: '140px',
        render: (row) =>
          row.isInactive ? (
            <StatusBadge group="usage" status="inactive" label="Tạm ngưng" />
          ) : (
            <StatusBadge group="usage" status="in_use" label="Hoạt động" />
          )
      }
    ];

    if (isAdmin) {
      baseCols.push({
        key: 'actions',
        header: 'Thao tác',
        align: 'center',
        width: '150px',
        sticky: 'right',
        render: (row) => (
          <div className="flex items-center justify-center gap-1.5">
            <button
              type="button"
              onClick={() => openEditUserModal(row)}
              title="Sửa nhân sự"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#005A9C] hover:bg-[#EFF6FF]"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setUserConfirm({ type: 'toggle', row })}
              title={row.isInactive ? 'Kích hoạt lại' : 'Tạm ngưng'}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#CBD5E1] bg-white text-[#B45309] hover:bg-[#FEF3C7]"
            >
              {row.isInactive ? (
                <PlayCircle className="h-3.5 w-3.5 text-[#0B8A5C]" />
              ) : (
                <PauseCircle className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setUserConfirm({ type: 'delete', row })}
              title="Xóa nhân sự"
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEE2E2]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        )
      });
    }

    return baseCols;
  }, [userPage, userLimit, isAdmin]);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Danh mục Khoa / Phòng & Nhân sự Bệnh viện"
        subtitle="Danh mục lõi dùng chung toàn nền tảng BVĐKKV Long Khánh (Core Platform)"
        actions={
          <RequireRole allowedRoles={['admin']}>
            {activeTab === 'departments' ? (
              <button
                type="button"
                onClick={openCreateDeptModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#09704A]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Khoa / Phòng</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={openCreateUserModal}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white shadow-sm hover:bg-[#09704A]"
              >
                <Plus className="h-4 w-4" />
                <span>Thêm Nhân sự</span>
              </button>
            )}
          </RequireRole>
        }
      />

      {/* Tab Switcher */}
      <div className="flex items-center gap-2 border-b border-[#E2E8F0]">
        <button
          type="button"
          onClick={() => setActiveTab('departments')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
            activeTab === 'departments'
              ? 'border-[#005A9C] text-[#00548F]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>Khoa / Phòng ({departmentsQuery.data?.pagination.totalItems ?? '—'})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('users')}
          className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
            activeTab === 'users'
              ? 'border-[#005A9C] text-[#00548F]'
              : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
          }`}
        >
          <Users className="h-4 w-4" />
          <span>Danh mục Nhân sự ({usersQuery.data?.pagination.totalItems ?? '—'})</span>
        </button>
      </div>

      {/* TAB 1: DEPARTMENTS */}
      {activeTab === 'departments' && (
        <>
          <FilterCard
            columns={4}
            searchValue={deptNameInput}
            onSearchChange={setDeptNameInput}
            onDebouncedSearchChange={(val) => {
              setDebouncedDeptName(val);
              setDeptPage(1);
            }}
            searchPlaceholder="Tìm theo tên Khoa / Phòng..."
            onReset={() => {
              setDeptCodeSearch('');
              setDeptNameInput('');
              setDebouncedDeptName('');
              setDeptStatus('all');
              setDeptPage(1);
            }}
          >
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Mã Khoa / Phòng
              </label>
              <input
                type="text"
                value={deptCodeSearch}
                onChange={(e) => {
                  setDeptCodeSearch(e.target.value);
                  setDeptPage(1);
                }}
                placeholder="VD: PCNTT, KNOI..."
                className="h-9 w-full rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
              />
            </div>

            <SearchableSelect
              label="Trạng thái"
              options={STATUS_OPTIONS}
              value={deptStatus}
              onChange={(v) => {
                setDeptStatus(v);
                setDeptPage(1);
              }}
            />
          </FilterCard>

          <DataTable
            columns={deptColumns}
            data={departmentsQuery.data?.items || []}
            rowKey={(row) => row.id}
            isLoading={departmentsQuery.isLoading}
            emptyTitle="Không tìm thấy Khoa / Phòng phù hợp"
            emptyDescription="Thử thay đổi từ khóa tìm kiếm hoặc xóa bộ lọc để xem toàn bộ danh sách."
            pagination={{
              page: deptPage,
              limit: deptLimit,
              totalItems: departmentsQuery.data?.pagination.totalItems ?? 0,
              onPageChange: setDeptPage,
              onLimitChange: (newLimit) => {
                setDeptLimit(newLimit);
                setDeptPage(1);
              }
            }}
          />
        </>
      )}

      {/* TAB 2: HR USERS */}
      {activeTab === 'users' && (
        <>
          <FilterCard
            columns={4}
            searchValue={userSearchInput}
            onSearchChange={setUserSearchInput}
            onDebouncedSearchChange={(val) => {
              setDebouncedUserSearch(val);
              setUserPage(1);
            }}
            searchPlaceholder="Tìm theo mã NV, họ tên hoặc khoa/phòng..."
            onReset={() => {
              setUserSearchInput('');
              setDebouncedUserSearch('');
              setUserDeptFilter('all');
              setUserStatus('all');
              setUserPage(1);
            }}
          >
            <SearchableSelect
              label="Khoa / Phòng"
              options={deptFilterOptions}
              value={userDeptFilter}
              onChange={(v) => {
                setUserDeptFilter(v);
                setUserPage(1);
              }}
            />

            <SearchableSelect
              label="Trạng thái"
              options={STATUS_OPTIONS}
              value={userStatus}
              onChange={(v) => {
                setUserStatus(v);
                setUserPage(1);
              }}
            />
          </FilterCard>

          <DataTable
            columns={userColumns}
            data={usersQuery.data?.items || []}
            rowKey={(row) => row.id}
            isLoading={usersQuery.isLoading}
            emptyTitle="Không tìm thấy Nhân sự phù hợp"
            emptyDescription="Thử chọn Khoa/Phòng khác hoặc xóa bộ lọc."
            pagination={{
              page: userPage,
              limit: userLimit,
              totalItems: usersQuery.data?.pagination.totalItems ?? 0,
              onPageChange: setUserPage,
              onLimitChange: (newLimit) => {
                setUserLimit(newLimit);
                setUserPage(1);
              }
            }}
          />
        </>
      )}

      {/* Department Create/Edit Modal */}
      <Modal
        isOpen={isDeptModalOpen}
        onClose={() => setIsDeptModalOpen(false)}
        title={editingDept ? `Cập nhật Khoa / Phòng: ${editingDept.code}` : 'Thêm Khoa / Phòng mới'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsDeptModalOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form="dept-form"
              disabled={saveDeptMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveDeptMutation.isPending ? 'Đang lưu...' : 'Lưu Khoa / Phòng'}
            </button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSaveDept} className="space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Mã Khoa / Phòng <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={10}
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
              placeholder="VD: PCNTT, KNOI (tối đa 10 ký tự)"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {deptErrors.code && <p className="mt-1 text-xs text-[#DC2626]">{deptErrors.code}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Tên Khoa / Phòng <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={200}
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="VD: Phòng Công nghệ Thông tin"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {deptErrors.name && <p className="mt-1 text-xs text-[#DC2626]">{deptErrors.name}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">Ghi chú</label>
            <textarea
              rows={2}
              maxLength={200}
              value={deptNote}
              onChange={(e) => setDeptNote(e.target.value)}
              placeholder="Ghi chú thêm (không bắt buộc)..."
              className="w-full rounded-lg border border-[#CBD5E1] p-2.5 text-xs focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </form>
      </Modal>

      {/* User (HR Staff) Create/Edit Modal */}
      <Modal
        isOpen={isUserModalOpen}
        onClose={() => setIsUserModalOpen(false)}
        title={editingUser ? `Cập nhật Nhân sự #${editingUser.id}` : 'Thêm Nhân sự mới (dbo.Users)'}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setIsUserModalOpen(false)}
              className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Hủy bỏ
            </button>
            <button
              type="submit"
              form="user-form"
              disabled={saveUserMutation.isPending}
              className="inline-flex h-9 items-center rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveUserMutation.isPending ? 'Đang lưu...' : 'Lưu Nhân sự'}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSaveUser} className="space-y-3.5">
          {!editingUser && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#334155]">
                ID từ HIS (Tùy chọn — bỏ trống hệ thống tự sinh an toàn)
              </label>
              <input
                type="number"
                min={1}
                value={userHisId}
                onChange={(e) => setUserHisId(e.target.value)}
                placeholder="Để trống để SQL tự sinh Id (UPDLOCK/HOLDLOCK)"
                className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
              />
              {userErrors.id && <p className="mt-1 text-xs text-[#DC2626]">{userErrors.id}</p>}
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Mã Nhân sự <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={10}
              value={userCode}
              onChange={(e) => setUserCode(e.target.value)}
              placeholder="VD: NV001 (tối đa 10 ký tự)"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {userErrors.code && <p className="mt-1 text-xs text-[#DC2626]">{userErrors.code}</p>}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#334155]">
              Họ và tên <span className="text-[#DC2626]">*</span>
            </label>
            <input
              type="text"
              maxLength={50}
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="VD: Nguyễn Văn A"
              className="h-9 w-full rounded-lg border border-[#CBD5E1] px-3 text-xs focus:border-[#005A9C] focus:outline-none"
            />
            {userErrors.name && <p className="mt-1 text-xs text-[#DC2626]">{userErrors.name}</p>}
          </div>

          <div>
            <SearchableSelect
              label={
                editingUser
                  ? 'Khoa / Phòng (*)'
                  : 'Khoa / Phòng (Bỏ trống mặc định gán Phòng CNTT theo SystemSettings)'
              }
              options={deptFormOptions}
              value={userDeptId}
              onChange={setUserDeptId}
              placeholder="Chọn Khoa / Phòng..."
            />
            {userErrors.deptId && (
              <p className="mt-1 text-xs text-[#DC2626]">{userErrors.deptId}</p>
            )}
          </div>
        </form>
      </Modal>

      {/* Confirm Dialog for Department */}
      <ConfirmDialog
        isOpen={Boolean(deptConfirm)}
        onClose={() => setDeptConfirm(null)}
        onConfirm={() => {
          if (deptConfirm) deptActionMutation.mutate(deptConfirm);
        }}
        title={
          deptConfirm?.type === 'delete'
            ? 'Xác nhận xóa Khoa / Phòng'
            : deptConfirm?.row.isInactive
              ? 'Kích hoạt lại Khoa / Phòng'
              : 'Tạm ngưng Khoa / Phòng'
        }
        description={
          deptConfirm?.type === 'delete'
            ? `Bạn chắc chắn muốn xóa "${deptConfirm.row.code} — ${deptConfirm.row.name}"? Hệ thống sẽ tự động chặn nếu đã có nhân sự hoặc lịch sử bàn giao liên kết.`
            : `Xác nhận đổi trạng thái hoạt động của "${deptConfirm?.row.code} — ${deptConfirm?.row.name}"?`
        }
        variant={deptConfirm?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={deptConfirm?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={deptActionMutation.isPending}
      />

      {/* Confirm Dialog for User */}
      <ConfirmDialog
        isOpen={Boolean(userConfirm)}
        onClose={() => setUserConfirm(null)}
        onConfirm={() => {
          if (userConfirm) userActionMutation.mutate(userConfirm);
        }}
        title={
          userConfirm?.type === 'delete'
            ? 'Xác nhận xóa Nhân sự'
            : userConfirm?.row.isInactive
              ? 'Kích hoạt lại Nhân sự'
              : 'Tạm ngưng Nhân sự'
        }
        description={
          userConfirm?.type === 'delete'
            ? `Bạn chắc chắn muốn xóa nhân sự "${userConfirm.row.code} — ${userConfirm.row.name}"? Hệ thống sẽ chặn nếu đã gắn tài khoản SSO hoặc phiếu sửa chữa.`
            : `Xác nhận đổi trạng thái của nhân sự "${userConfirm?.row.code} — ${userConfirm?.row.name}"?`
        }
        variant={userConfirm?.type === 'delete' ? 'danger' : 'primary'}
        confirmLabel={userConfirm?.type === 'delete' ? 'Xóa vĩnh viễn' : 'Xác nhận'}
        isPending={userActionMutation.isPending}
      />
    </div>
  );
}

export default DepartmentsPage;

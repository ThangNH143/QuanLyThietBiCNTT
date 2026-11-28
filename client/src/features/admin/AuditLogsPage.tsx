/**
 * client/src/features/admin/AuditLogsPage.tsx
 * Admin-only Multi-WebApp Audit Logs Page (`/admin/audit-logs`).
 * Reference: docs/PRD.md Section 3.1 (FR-AUDIT-01), docs/API-CONTRACTS.md Section 2.2,
 *            docs/UI-DESIGN.md Section 4.4.
 */

import React, { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Code2 } from 'lucide-react';
import {
  DataTable,
  DateInput,
  Drawer,
  FilterCard,
  PageHeader,
  SearchableSelect,
  type DataTableColumn,
  type SearchableSelectOption
} from '../../design-system';
import { formatDateTimeVi } from '../../shared/formatters';
import { fetchAuditLogsPaged, type AuditLogRow } from './api';

const APP_CODE_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả ứng dụng (Đa-WebApp)' },
  { value: 'core', label: 'core — Lõi SSO / Tài khoản / Cấu hình' },
  { value: 'itam', label: 'itam — Quản lý Thiết bị CNTT' }
];

const ACTION_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'all', label: 'Tất cả hành động' },
  { value: 'LOGIN', label: 'LOGIN — Đăng nhập thành công' },
  { value: 'LOGIN_FAILED', label: 'LOGIN_FAILED — Đăng nhập thất bại' },
  { value: 'LOGOUT', label: 'LOGOUT — Đăng xuất' },
  { value: 'CHANGE_PASSWORD', label: 'CHANGE_PASSWORD — Tự đổi mật khẩu' },
  { value: 'CREATE_ACCOUNT', label: 'CREATE_ACCOUNT — Tạo tài khoản' },
  { value: 'UPDATE_ACCOUNT', label: 'UPDATE_ACCOUNT — Sửa tài khoản' },
  { value: 'LOCK_ACCOUNT', label: 'LOCK_ACCOUNT — Khóa tài khoản' },
  { value: 'RESET_PASSWORD', label: 'RESET_PASSWORD — Đặt lại mật khẩu tạm' },
  { value: 'UPDATE_SETTINGS', label: 'UPDATE_SETTINGS — Cập nhật cấu hình' }
];

function formatPrettyJson(raw: string | null): string {
  if (!raw) return '{}';
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function AuditLogsPage(): React.ReactElement {
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(20);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [appCode, setAppCode] = useState<string | number | null>('all');
  const [action, setAction] = useState<string | number | null>('all');
  const [usernameFilter, setUsernameFilter] = useState<string>('');
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [selectedLog, setSelectedLog] = useState<AuditLogRow | null>(null);

  const auditQuery = useQuery({
    queryKey: [
      'admin-audit-logs',
      page,
      limit,
      appCode,
      action,
      usernameFilter,
      startDate,
      endDate,
      debouncedSearch
    ],
    queryFn: () =>
      fetchAuditLogsPaged({
        page,
        limit,
        appCode: appCode && appCode !== 'all' ? String(appCode) : undefined,
        action: action && action !== 'all' ? String(action) : undefined,
        username: usernameFilter.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        search: debouncedSearch || undefined
      })
  });

  const columns: readonly DataTableColumn<AuditLogRow>[] = useMemo(
    () => [
      {
        key: 'createdAt',
        header: 'THỜI GIAN',
        minWidth: '145px',
        sticky: 'left',
        tabularNums: true,
        render: (row) => (
          <span className="text-xs font-medium text-[#0F172A]">
            {formatDateTimeVi(row.createdAt)}
          </span>
        )
      },
      {
        key: 'appCode',
        header: 'ỨNG DỤNG',
        minWidth: '95px',
        align: 'center',
        render: (row) => (
          <span
            className={`inline-block rounded-full px-2 py-0.5 font-mono text-[11px] font-bold ${
              row.appCode === 'core'
                ? 'bg-[#E0F2FE] text-[#075985]'
                : 'bg-[#DCFCE7] text-[#166534]'
            }`}
          >
            {row.appCode}
          </span>
        )
      },
      {
        key: 'username',
        header: 'TÀI KHOẢN',
        minWidth: '140px',
        render: (row) => (
          <div>
            <p className="text-xs font-bold text-[#005A9C]">{row.username || '—'}</p>
            {row.accountFullName ? (
              <p className="text-[11px] text-[#64748B]">{row.accountFullName}</p>
            ) : null}
          </div>
        )
      },
      {
        key: 'action',
        header: 'HÀNH ĐỘNG',
        minWidth: '150px',
        render: (row) => (
          <span className="rounded bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#334155]">
            {row.action}
          </span>
        )
      },
      {
        key: 'entity',
        header: 'ĐỐI TƯỢNG',
        minWidth: '130px',
        render: (row) => (
          <span className="text-xs text-[#475569]">
            {row.entityType}
            {row.entityId ? ` #${row.entityId}` : ''}
          </span>
        )
      },
      {
        key: 'summary',
        header: 'TÓM TẮT THAO TÁC',
        minWidth: '280px',
        render: (row) => <span className="text-xs text-[#0F172A]">{row.summary}</span>
      },
      {
        key: 'ip',
        header: 'IP MÁY TRẠM',
        minWidth: '125px',
        align: 'center',
        tabularNums: true,
        render: (row) => (
          <span className="font-mono text-xs text-[#64748B]">{row.ipAddress || '—'}</span>
        )
      },
      {
        key: 'payload',
        header: 'CHI TIẾT',
        minWidth: '90px',
        align: 'center',
        sticky: 'right',
        render: (row) => (
          <button
            type="button"
            onClick={() => setSelectedLog(row)}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2 text-[11px] font-semibold text-[#005A9C] hover:bg-[#F0F7FF]"
          >
            <Code2 className="h-3 w-3" />
            <span>JSON</span>
          </button>
        )
      }
    ],
    []
  );

  const rows = auditQuery.data?.data || [];
  const totalItems = auditQuery.data?.meta?.pagination?.totalItems ?? rows.length;

  return (
    <div className="space-y-4">
      <PageHeader
        title="Nhật ký Kiểm toán Hệ thống (Audit Logs)"
        subtitle="Truy vết toàn bộ thao tác đăng nhập, phân quyền, cấu hình và biến động tài sản (lưu trữ 24 tháng, tự động lọc sạch mật khẩu/token)."
      />

      <FilterCard
        columns={4}
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        onDebouncedSearchChange={(val) => {
          setDebouncedSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Tìm theo tóm tắt, mã đối tượng..."
        onReset={() => {
          setSearchInput('');
          setDebouncedSearch('');
          setAppCode('all');
          setAction('all');
          setUsernameFilter('');
          setStartDate('');
          setEndDate('');
          setPage(1);
        }}
      >
        <SearchableSelect
          label="Ứng dụng (appCode)"
          options={APP_CODE_OPTIONS}
          value={appCode}
          onChange={(v) => {
            setAppCode(v);
            setPage(1);
          }}
          clearable={false}
        />

        <SearchableSelect
          label="Hành động"
          options={ACTION_OPTIONS}
          value={action}
          onChange={(v) => {
            setAction(v);
            setPage(1);
          }}
          clearable={false}
        />

        <div className="flex flex-col gap-1">
          <label className="text-xs font-semibold text-[#475569]">Tên đăng nhập</label>
          <input
            type="text"
            value={usernameFilter}
            onChange={(e) => {
              setUsernameFilter(e.target.value);
              setPage(1);
            }}
            placeholder="VD: admin"
            className="bvlk-input w-full"
          />
        </div>

        <DateInput
          label="Từ ngày"
          value={startDate}
          onChange={(v) => {
            setStartDate(v);
            setPage(1);
          }}
        />

        <DateInput
          label="Đến ngày"
          value={endDate}
          onChange={(v) => {
            setEndDate(v);
            setPage(1);
          }}
        />
      </FilterCard>

      <DataTable
        caption="Bảng nhật ký kiểm toán hệ thống"
        columns={columns}
        data={rows}
        rowKey={(row) => row.id}
        isLoading={auditQuery.isLoading}
        emptyTitle="Chưa có bản ghi nhật ký phù hợp"
        emptyDescription="Thử mở rộng khoảng thời gian hoặc bỏ bộ lọc ứng dụng / hành động."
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

      <Drawer
        isOpen={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={`Chi tiết Nhật ký #${selectedLog?.id || ''}`}
        subtitle={selectedLog ? `${selectedLog.action} · ${selectedLog.entityType}` : ''}
        size="md"
      >
        {selectedLog ? (
          <div className="space-y-3 text-xs">
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-1.5">
              <p>
                <strong>Thời gian:</strong> {formatDateTimeVi(selectedLog.createdAt)}
              </p>
              <p>
                <strong>Ứng dụng (appCode):</strong>{' '}
                <span className="font-mono font-bold text-[#005A9C]">{selectedLog.appCode}</span>
              </p>
              <p>
                <strong>Tài khoản:</strong> {selectedLog.username || '—'} (
                {selectedLog.accountFullName || 'Hệ thống'})
              </p>
              <p>
                <strong>IP máy trạm:</strong>{' '}
                <span className="font-mono">{selectedLog.ipAddress || '—'}</span>
              </p>
              <p>
                <strong>Tóm tắt:</strong> {selectedLog.summary}
              </p>
            </div>

            <div>
              <p className="mb-1.5 font-bold text-[#0F172A]">Payload JSON (Đã lọc trường nhạy cảm):</p>
              <pre className="max-h-96 overflow-auto rounded-xl border border-[#E2E8F0] bg-[#0F172A] p-3.5 font-mono text-[11px] text-sky-100">
                {formatPrettyJson(selectedLog.payloadJson)}
              </pre>
            </div>
          </div>
        ) : null}
      </Drawer>
    </div>
  );
}

export default AuditLogsPage;

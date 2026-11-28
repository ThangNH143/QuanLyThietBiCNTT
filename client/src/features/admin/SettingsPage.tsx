/**
 * client/src/features/admin/SettingsPage.tsx
 * Admin-only System Settings Page (`/admin/settings`).
 * Reference: docs/PRD.md Section 3.1 (FR-SET-01), docs/UI-DESIGN.md Section 4.4.
 *
 * Organized into 2 clean cards:
 *  - Block 1: Người ký mặc định trên biểu mẫu in (default_director_name, default_finance_head_name, default_admin_head_name, default_it_rep_name)
 *  - Block 2: Tổ chức & Ngưỡng cảnh báo Bảo hành / Máy in (it_department_code, warranty_expiring_days, printer_drum_warn_refills, printer_cartridge_warn_refills)
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BellRing, FileSignature, Loader2, RotateCcw, Save } from 'lucide-react';
import { PageHeader, useToast } from '../../design-system';
import { ApiClientError } from '../../shared/apiClient';
import { formatDateTimeVi } from '../../shared/formatters';
import { fetchSettings, saveSettingsBatchApi, type SystemSettingRow } from './api';

export function SettingsPage(): React.ReactElement {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const settingsQuery = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => fetchSettings()
  });

  const [draftValues, setDraftValues] = useState<Record<string, string>>({});

  useEffect(() => {
    if (settingsQuery.data) {
      const next: Record<string, string> = {};
      for (const item of settingsQuery.data) {
        next[item.settingKey] = item.settingValue ?? '';
      }
      setDraftValues(next);
    }
  }, [settingsQuery.data]);

  const { signatorySettings, orgAndAlertSettings } = useMemo(() => {
    const all = settingsQuery.data || [];
    const sig: SystemSettingRow[] = [];
    const org: SystemSettingRow[] = [];

    for (const row of all) {
      if (
        row.groupName === 'signatories' ||
        row.groupName === 'print_signers' ||
        row.settingKey.startsWith('default_')
      ) {
        sig.push(row);
      } else {
        org.push(row);
      }
    }
    return { signatorySettings: sig, orgAndAlertSettings: org };
  }, [settingsQuery.data]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = (settingsQuery.data || []).map((item) => ({
        key: item.settingKey,
        value: draftValues[item.settingKey] ?? ''
      }));
      return saveSettingsBatchApi(payload);
    },
    onSuccess: (updatedList) => {
      queryClient.setQueryData(['admin-settings'], updatedList);
      showToast({
        title: 'Đã lưu cấu hình hệ thống',
        description: 'Bộ nhớ đệm cấu hình trên API Server đã được làm mới tức thì.',
        variant: 'success'
      });
    },
    onError: (err) => {
      showToast({
        title: 'Không thể lưu cấu hình',
        description: err instanceof ApiClientError ? err.message : 'Vui lòng kiểm tra lại giá trị nhập.',
        variant: 'error'
      });
    }
  });

  const handleResetDraft = (): void => {
    if (!settingsQuery.data) return;
    const next: Record<string, string> = {};
    for (const item of settingsQuery.data) {
      next[item.settingKey] = item.settingValue ?? '';
    }
    setDraftValues(next);
  };

  const renderSettingField = (item: SystemSettingRow): React.ReactElement => {
    const val = draftValues[item.settingKey] ?? '';
    const isNumeric = item.valueType === 'int';

    return (
      <div
        key={item.settingKey}
        className="flex flex-col gap-1.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/60 p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`setting-${item.settingKey}`}
            className="text-xs font-bold text-[#0F172A]"
          >
            {item.label}
          </label>
          <span className="rounded bg-[#E0F2FE] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#075985]">
            {item.appCode} · {item.settingKey}
          </span>
        </div>

        <input
          id={`setting-${item.settingKey}`}
          type={isNumeric ? 'number' : 'text'}
          disabled={saveMutation.isPending}
          value={val}
          onChange={(e) =>
            setDraftValues((prev) => ({
              ...prev,
              [item.settingKey]: e.target.value
            }))
          }
          className={`bvlk-input w-full ${isNumeric ? 'tabular-nums' : ''}`}
        />

        {item.description ? (
          <p className="text-[11px] text-[#64748B]">{item.description}</p>
        ) : null}

        {item.updatedAt ? (
          <p className="text-[10px] text-[#94A3B8] tabular-nums">
            Cập nhật lần cuối: {formatDateTimeVi(item.updatedAt)}
            {item.updatedByUsername ? ` bởi ${item.updatedByUsername}` : ''}
          </p>
        ) : null}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cấu hình Hệ thống Tập trung (SystemSettings)"
        subtitle="Điều chỉnh động tên người ký mặc định biểu mẫu PDF, mã Phòng CNTT và các ngưỡng cảnh báo bảo hành / máy in mà không cần sửa code."
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={saveMutation.isPending || settingsQuery.isLoading}
              onClick={handleResetDraft}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC] disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Khôi phục</span>
            </button>
            <button
              type="button"
              data-testid="btn-save-settings"
              disabled={saveMutation.isPending || settingsQuery.isLoading}
              onClick={() => saveMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white shadow-xs transition hover:bg-[#09704A] disabled:opacity-60"
            >
              {saveMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              <span>{saveMutation.isPending ? 'Đang lưu...' : 'Lưu cấu hình hệ thống'}</span>
            </button>
          </div>
        }
      />

      {settingsQuery.isLoading ? (
        <div className="bvlk-card flex min-h-[240px] items-center justify-center p-8 text-xs text-[#64748B]">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-[#005A9C]" />
          <span>Đang tải cấu hình từ dbo.SystemSettings...</span>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Block 1: Default Print Signatories */}
          <section className="bvlk-card p-4">
            <div className="mb-3.5 flex items-center gap-2 border-b border-[#E2E8F0] pb-2.5">
              <FileSignature className="h-4 w-4 text-[#005A9C]" />
              <div>
                <h2 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                  Khối 1: Người ký mặc định trên Biểu mẫu In (PDF Sửa chữa / Bàn giao)
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Tự động điền sẵn khi tạo biểu mẫu sửa chữa và biên bản bàn giao/thu hồi.
                </p>
              </div>
            </div>

            <div className="space-y-3">{signatorySettings.map(renderSettingField)}</div>
          </section>

          {/* Block 2: Organization & Alert Thresholds */}
          <section className="bvlk-card p-4">
            <div className="mb-3.5 flex items-center gap-2 border-b border-[#E2E8F0] pb-2.5">
              <BellRing className="h-4 w-4 text-[#0B8A5C]" />
              <div>
                <h2 className="text-xs font-bold tracking-wider text-[#005A9C] uppercase">
                  Khối 2: Tổ chức &amp; Ngưỡng Cảnh báo Bảo hành / Máy in (Drum, Hộp mực)
                </h2>
                <p className="text-[11px] text-[#64748B]">
                  Thay thế hoàn toàn việc hard-code mã Phòng CNTT và ngưỡng cảnh báo trong SQL.
                </p>
              </div>
            </div>

            <div className="space-y-3">{orgAndAlertSettings.map(renderSettingField)}</div>
          </section>
        </div>
      )}
    </div>
  );
}

export default SettingsPage;

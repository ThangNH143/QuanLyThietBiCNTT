/**
 * client/src/features/repairs/components/ReportDetailModal.tsx
 * Repair Report Detail Form Modal (`dbo.RepairReportDetails` — all 30 fields):
 *  - Auto-populates default signers (`directorName`, `financeDeptHeadName`, `adminDeptHeadName`,
 *    `itRepresentativeName`) from `dbo.SystemSettings` and `deviceUseDate` from historical assignment.
 *  - Survey personnel quick-fill suggestions via `/api/v1/itam/repairs/survey-users`.
 *  - Direct PDF preview buttons for BOTH official hospital forms:
 *      1. Phiếu Đề nghị Sửa chữa (`repair-request-template.docx`)
 *      2. Biên bản Kiểm tra Thiết bị (`repair-inspection-template.docx`)
 *  - Viewers see read-only details + can open both PDF forms; Technician/Admin can edit & save.
 * Reference: docs/API-CONTRACTS.md Section 3.5 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, Info, Loader2, Save } from 'lucide-react';
import { DateInput, Modal, RequireRole, useToast } from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import { useAuth } from '../../../shared/authContext';
import {
  fetchRepairReportDetail,
  fetchSurveyUsers,
  getRepairPdfUrl,
  upsertRepairReportDetailApi,
  type RepairRow
} from '../api';

export interface ReportDetailModalProps {
  target: RepairRow | null;
  onClose: () => void;
}

interface ReportDetailFormState {
  deviceUseDate: string;
  damageDescription: string;
  surveyResult: string;
  surveyPerson1Name: string;
  surveyPerson1Date: string;
  surveyPerson2Name: string;
  surveyPerson2Date: string;
  surveyPerson3Name: string;
  surveyPerson3Date: string;
  repairMethod: '' | 'internal' | 'external';
  expectedRepairHours: string;
  expectedStartTime: string;
  expectedEndTime: string;
  estimatedCost: string;
  actualRepairHours: string;
  actualStartTime: string;
  actualEndTime: string;
  repairResult: '' | 'passed' | 'failed' | 'other';
  repairResultOther: string;
  repairContent: string;
  operationStatus: '' | 'passed' | 'failed';
  acceptanceResult: '' | 'passed' | 'failed';
  acceptanceNote: string;
  departmentRepresentativeName: string;
  financeDeptHeadName: string;
  adminDeptHeadName: string;
  directorName: string;
  repairTechnicianName: string;
  itRepresentativeName: string;
}

const EMPTY_FORM: ReportDetailFormState = {
  deviceUseDate: '',
  damageDescription: '',
  surveyResult: '',
  surveyPerson1Name: '',
  surveyPerson1Date: '',
  surveyPerson2Name: '',
  surveyPerson2Date: '',
  surveyPerson3Name: '',
  surveyPerson3Date: '',
  repairMethod: '',
  expectedRepairHours: '',
  expectedStartTime: '',
  expectedEndTime: '',
  estimatedCost: '',
  actualRepairHours: '',
  actualStartTime: '',
  actualEndTime: '',
  repairResult: '',
  repairResultOther: '',
  repairContent: '',
  operationStatus: '',
  acceptanceResult: '',
  acceptanceNote: '',
  departmentRepresentativeName: '',
  financeDeptHeadName: '',
  adminDeptHeadName: '',
  directorName: '',
  repairTechnicianName: '',
  itRepresentativeName: ''
};

function isoDateOnly(val: string | null | undefined): string {
  if (!val) return '';
  return val.slice(0, 10);
}

function numToStr(val: number | null | undefined): string {
  if (val === null || val === undefined) return '';
  return String(val);
}

export function ReportDetailModal({
  target,
  onClose
}: ReportDetailModalProps): React.ReactElement {
  const isOpen = Boolean(target);
  const { activeRole } = useAuth();
  const canEdit = activeRole === 'admin' || activeRole === 'technician';
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [form, setForm] = useState<ReportDetailFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string>('');

  const detailQuery = useQuery({
    queryKey: ['itam-repair-report-detail', target?.id ?? null],
    queryFn: () => fetchRepairReportDetail(target!.id),
    enabled: isOpen && Boolean(target?.id)
  });

  const surveyUsersQuery = useQuery({
    queryKey: ['itam-repair-survey-users'],
    queryFn: fetchSurveyUsers,
    enabled: isOpen
  });

  useEffect(() => {
    if (!isOpen) {
      setForm(EMPTY_FORM);
      setFormError('');
      return;
    }
    setFormError('');
    if (!detailQuery.data) {
      setForm(EMPTY_FORM);
      return;
    }
    const d = detailQuery.data;
    setForm({
      deviceUseDate: isoDateOnly(d.deviceUseDate),
      damageDescription: d.damageDescription || '',
      surveyResult: d.surveyResult || '',
      surveyPerson1Name: d.surveyPerson1Name || '',
      surveyPerson1Date: isoDateOnly(d.surveyPerson1Date),
      surveyPerson2Name: d.surveyPerson2Name || '',
      surveyPerson2Date: isoDateOnly(d.surveyPerson2Date),
      surveyPerson3Name: d.surveyPerson3Name || '',
      surveyPerson3Date: isoDateOnly(d.surveyPerson3Date),
      repairMethod: d.repairMethod || '',
      expectedRepairHours: numToStr(d.expectedRepairHours),
      expectedStartTime: d.expectedStartTime || '',
      expectedEndTime: d.expectedEndTime || '',
      estimatedCost: numToStr(d.estimatedCost),
      actualRepairHours: numToStr(d.actualRepairHours),
      actualStartTime: d.actualStartTime || '',
      actualEndTime: d.actualEndTime || '',
      repairResult: d.repairResult || '',
      repairResultOther: d.repairResultOther || '',
      repairContent: d.repairContent || '',
      operationStatus: d.operationStatus || '',
      acceptanceResult: d.acceptanceResult || '',
      acceptanceNote: d.acceptanceNote || '',
      departmentRepresentativeName: d.departmentRepresentativeName || '',
      financeDeptHeadName: d.financeDeptHeadName || '',
      adminDeptHeadName: d.adminDeptHeadName || '',
      directorName: d.directorName || '',
      repairTechnicianName: d.repairTechnicianName || '',
      itRepresentativeName: d.itRepresentativeName || ''
    });
  }, [isOpen, target?.id, detailQuery.data]);

  const setField = <K extends keyof ReportDetailFormState>(
    key: K,
    value: ReportDetailFormState[K]
  ): void => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertRepairReportDetailApi(target!.id, {
        deviceUseDate: form.deviceUseDate || null,
        damageDescription: form.damageDescription.trim() || null,
        surveyResult: form.surveyResult.trim() || null,
        surveyPerson1Name: form.surveyPerson1Name.trim() || null,
        surveyPerson1Date: form.surveyPerson1Date || null,
        surveyPerson2Name: form.surveyPerson2Name.trim() || null,
        surveyPerson2Date: form.surveyPerson2Date || null,
        surveyPerson3Name: form.surveyPerson3Name.trim() || null,
        surveyPerson3Date: form.surveyPerson3Date || null,
        repairMethod: form.repairMethod || null,
        expectedRepairHours: form.expectedRepairHours.trim() ? Number(form.expectedRepairHours) : null,
        expectedStartTime: form.expectedStartTime.trim() || null,
        expectedEndTime: form.expectedEndTime.trim() || null,
        estimatedCost: form.estimatedCost.trim() ? Number(form.estimatedCost) : null,
        actualRepairHours: form.actualRepairHours.trim() ? Number(form.actualRepairHours) : null,
        actualStartTime: form.actualStartTime.trim() || null,
        actualEndTime: form.actualEndTime.trim() || null,
        repairResult: form.repairResult || null,
        repairResultOther: form.repairResultOther.trim() || null,
        repairContent: form.repairContent.trim() || null,
        operationStatus: form.operationStatus || null,
        acceptanceResult: form.acceptanceResult || null,
        acceptanceNote: form.acceptanceNote.trim() || null,
        departmentRepresentativeName: form.departmentRepresentativeName.trim() || null,
        financeDeptHeadName: form.financeDeptHeadName.trim() || null,
        adminDeptHeadName: form.adminDeptHeadName.trim() || null,
        directorName: form.directorName.trim() || null,
        repairTechnicianName: form.repairTechnicianName.trim() || null,
        itRepresentativeName: form.itRepresentativeName.trim() || null
      }),
    onSuccess: () => {
      showToast({
        title: 'Đã lưu thông tin biểu mẫu sửa chữa',
        description: 'Bạn có thể xuất ngay Phiếu Đề nghị Sửa chữa hoặc Biên bản Kiểm tra PDF.',
        variant: 'success'
      });
      void queryClient.invalidateQueries({ queryKey: ['itam-repair-report-detail', target?.id] });
      void queryClient.invalidateQueries({ queryKey: ['itam-repairs'] });
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError
          ? err.message
          : 'Không thể lưu thông tin biểu mẫu sửa chữa.'
      );
    }
  });

  const handleOpenPdf = (kind: 'request' | 'inspection'): void => {
    if (!target) return;
    window.open(getRepairPdfUrl(target.id, kind), '_blank', 'noopener,noreferrer');
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={target ? `Biểu mẫu Sửa chữa & Xuất PDF — Phiếu #${target.id}` : 'Biểu mẫu Sửa chữa'}
      subtitle={
        target
          ? `${target.deviceCode || ''} — ${target.deviceName || ''} · Linh kiện: ${target.hardwareSummary}`
          : ''
      }
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {target && (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenPdf('request')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3.5 text-xs font-semibold text-white hover:bg-[#004475]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Xem PDF Phiếu Đề nghị SC</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenPdf('inspection')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3.5 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Xem PDF Biên bản Kiểm tra</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F1F5F9]"
            >
              Đóng
            </button>
            <RequireRole allowedRoles={['admin', 'technician']}>
              <button
                type="button"
                disabled={saveMutation.isPending || detailQuery.isLoading || detailQuery.isError}
                onClick={() => {
                  setFormError('');
                  saveMutation.mutate();
                }}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-60"
              >
                {saveMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5" />
                )}
                <span>{saveMutation.isPending ? 'Đang lưu...' : 'Lưu thông tin biểu mẫu'}</span>
              </button>
            </RequireRole>
          </div>
        </div>
      }
    >
      {detailQuery.isLoading ? (
        <div className="flex flex-col items-center justify-center py-12 text-xs text-[#64748B]">
          <Loader2 className="mb-2 h-6 w-6 animate-spin text-[#005A9C]" />
          <span>Đang tải dữ liệu biểu mẫu &amp; cấu hình người ký mặc định...</span>
        </div>
      ) : detailQuery.isError ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-center text-xs text-[#991B1B]">
          Không thể tải thông tin biểu mẫu sửa chữa cho phiếu #{target?.id}. Vui lòng đóng và thử lại.
        </div>
      ) : (
        <div className="space-y-4">
          <datalist id="bvlk-survey-users-list">
            {(surveyUsersQuery.data || []).map((u) => (
              <option key={u.id} value={u.name} />
            ))}
          </datalist>

          {formError && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
              {formError}
            </div>
          )}

          <div className="flex items-start gap-2.5 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs text-[#075985]">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#005A9C]" />
            <div className="leading-relaxed">
              <strong>Lưu ý ánh xạ 2 Biểu mẫu PDF BVĐKKV Long Khánh:</strong>
              {' '}Trong <em>Biên bản kiểm tra</em>, mục &ldquo;Kết quả kiểm tra&rdquo; lấy từ{' '}
              <strong>Mô tả tình trạng hư hỏng</strong> và &ldquo;Hướng khắc phục&rdquo; lấy từ{' '}
              <strong>Nội dung sửa chữa cụ thể</strong>. Khoa/Phòng trên PDF tự động truy xuất chuẩn
              tại thời điểm <code>Ngày hỏng</code>, và nhiều linh kiện tự gộp bằng{' '}
              <code>STRING_AGG</code>.
            </div>
          </div>

          {/* Card 1: Damage & Survey */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3.5 space-y-3">
            <h4 className="border-l-4 border-[#005A9C] pl-2 text-xs font-bold uppercase text-[#00548F]">
              1. Thông tin hư hỏng &amp; Khảo sát kỹ thuật
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <DateInput
                label="Ngày đưa vào sử dụng"
                disabled={!canEdit}
                value={form.deviceUseDate}
                onChange={(val) => setField('deviceUseDate', val)}
              />
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Mô tả tình trạng hư hỏng (cũng là Kết quả kiểm tra)
                </label>
                <textarea
                  rows={2}
                  disabled={!canEdit}
                  maxLength={1000}
                  value={form.damageDescription}
                  onChange={(e) => setField('damageDescription', e.target.value)}
                  className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2 text-xs text-[#0F172A] disabled:bg-[#F1F5F9]"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Kết quả khảo sát chi tiết
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                maxLength={1000}
                value={form.surveyResult}
                onChange={(e) => setField('surveyResult', e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2 text-xs text-[#0F172A] disabled:bg-[#F1F5F9]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {([1, 2, 3] as const).map((idx) => {
                const nameKey = `surveyPerson${idx}Name` as keyof ReportDetailFormState;
                const dateKey = `surveyPerson${idx}Date` as keyof ReportDetailFormState;
                return (
                  <div
                    key={idx}
                    className="space-y-2 rounded-lg border border-[#E2E8F0] bg-white p-2.5"
                  >
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#475569]">
                        Người khảo sát {idx}
                      </label>
                      <input
                        type="text"
                        list="bvlk-survey-users-list"
                        disabled={!canEdit}
                        value={form[nameKey]}
                        onChange={(e) => setField(nameKey, e.target.value as never)}
                        placeholder="Chọn hoặc gõ tên KTV..."
                        className="bvlk-input w-full text-xs"
                      />
                    </div>
                    <DateInput
                      label={`Ngày khảo sát ${idx}`}
                      disabled={!canEdit}
                      value={form[dateKey]}
                      onChange={(val) => setField(dateKey, val as never)}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* Card 2: Proposal & Execution */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3.5 space-y-3">
            <h4 className="border-l-4 border-[#005A9C] pl-2 text-xs font-bold uppercase text-[#00548F]">
              2. Đề xuất phương án &amp; Kết quả sửa chữa
            </h4>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Hình thức sửa chữa
                </label>
                <select
                  disabled={!canEdit}
                  value={form.repairMethod}
                  onChange={(e) =>
                    setField('repairMethod', e.target.value as ReportDetailFormState['repairMethod'])
                  }
                  className="bvlk-input w-full text-xs"
                >
                  <option value="">— Chọn —</option>
                  <option value="internal">Nội bộ (Phòng CNTT)</option>
                  <option value="external">Thuê ngoài</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Thời gian dự kiến (giờ)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  disabled={!canEdit}
                  value={form.expectedRepairHours}
                  onChange={(e) => setField('expectedRepairHours', e.target.value)}
                  className="bvlk-input w-full text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Dự kiến từ lúc
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.expectedStartTime}
                  onChange={(e) => setField('expectedStartTime', e.target.value)}
                  placeholder="VD: 08:00"
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Dự kiến đến lúc
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.expectedEndTime}
                  onChange={(e) => setField('expectedEndTime', e.target.value)}
                  placeholder="VD: 10:00"
                  className="bvlk-input w-full text-xs"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Chi phí dự kiến (VNĐ)
                </label>
                <input
                  type="number"
                  min="0"
                  step="1000"
                  disabled={!canEdit}
                  value={form.estimatedCost}
                  onChange={(e) => setField('estimatedCost', e.target.value)}
                  placeholder="VD: 1500000"
                  className="bvlk-input w-full text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Thời gian thực tế (giờ)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min="0"
                  disabled={!canEdit}
                  value={form.actualRepairHours}
                  onChange={(e) => setField('actualRepairHours', e.target.value)}
                  className="bvlk-input w-full text-xs tabular-nums"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Thực tế từ lúc
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.actualStartTime}
                  onChange={(e) => setField('actualStartTime', e.target.value)}
                  placeholder="VD: 08:00"
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Thực tế đến lúc
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  value={form.actualEndTime}
                  onChange={(e) => setField('actualEndTime', e.target.value)}
                  placeholder="VD: 09:30"
                  className="bvlk-input w-full text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Kết quả sửa chữa
                </label>
                <select
                  disabled={!canEdit}
                  value={form.repairResult}
                  onChange={(e) =>
                    setField('repairResult', e.target.value as ReportDetailFormState['repairResult'])
                  }
                  className="bvlk-input w-full text-xs"
                >
                  <option value="">— Chọn —</option>
                  <option value="passed">Đạt</option>
                  <option value="failed">Không đạt</option>
                  <option value="other">Khác</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Kết quả khác (nếu có)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={255}
                  value={form.repairResultOther}
                  onChange={(e) => setField('repairResultOther', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Nội dung sửa chữa cụ thể (cũng là Hướng khắc phục trên Biên bản kiểm tra)
              </label>
              <textarea
                rows={2}
                disabled={!canEdit}
                maxLength={1000}
                value={form.repairContent}
                onChange={(e) => setField('repairContent', e.target.value)}
                className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2 text-xs text-[#0F172A] disabled:bg-[#F1F5F9]"
              />
            </div>
          </div>

          {/* Card 3: Internal Acceptance */}
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]/70 p-3.5 space-y-3">
            <h4 className="border-l-4 border-[#005A9C] pl-2 text-xs font-bold uppercase text-[#00548F]">
              3. Nghiệm thu nội bộ
            </h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Tình trạng hoạt động
                </label>
                <select
                  disabled={!canEdit}
                  value={form.operationStatus}
                  onChange={(e) =>
                    setField(
                      'operationStatus',
                      e.target.value as ReportDetailFormState['operationStatus']
                    )
                  }
                  className="bvlk-input w-full text-xs"
                >
                  <option value="">— Chọn —</option>
                  <option value="passed">Đạt</option>
                  <option value="failed">Không đạt</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Kết quả nghiệm thu
                </label>
                <select
                  disabled={!canEdit}
                  value={form.acceptanceResult}
                  onChange={(e) =>
                    setField(
                      'acceptanceResult',
                      e.target.value as ReportDetailFormState['acceptanceResult']
                    )
                  }
                  className="bvlk-input w-full text-xs"
                >
                  <option value="">— Chọn —</option>
                  <option value="passed">Đạt</option>
                  <option value="failed">Không đạt</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Ghi chú nghiệm thu
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={1000}
                  value={form.acceptanceNote}
                  onChange={(e) => setField('acceptanceNote', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
            </div>
          </div>

          {/* Card 4: Default Signers (SystemSettings Auto-fill) */}
          <div className="rounded-xl border border-[#BBF7D0] bg-[#F0FDF4]/60 p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="border-l-4 border-[#0B8A5C] pl-2 text-xs font-bold uppercase text-[#166534]">
                4. Thông tin Lãnh đạo &amp; Người ký biểu mẫu
              </h4>
              {detailQuery.data?.isDefaultPrefilled && (
                <span className="rounded-full bg-[#DCFCE7] px-2.5 py-0.5 text-[11px] font-semibold text-[#166534]">
                  Tự điền mặc định từ SystemSettings
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Đại diện Khoa / Phòng sử dụng
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.departmentRepresentativeName}
                  onChange={(e) => setField('departmentRepresentativeName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  TP. Tài chính - Kế toán (TP.TC-KT)
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.financeDeptHeadName}
                  onChange={(e) => setField('financeDeptHeadName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  TP. HCQT - TCCB
                </label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.adminDeptHeadName}
                  onChange={(e) => setField('adminDeptHeadName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">Giám đốc</label>
                <input
                  type="text"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.directorName}
                  onChange={(e) => setField('directorName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Người thực hiện sửa chữa
                </label>
                <input
                  type="text"
                  list="bvlk-survey-users-list"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.repairTechnicianName}
                  onChange={(e) => setField('repairTechnicianName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-[#475569]">
                  Đại diện Phòng CNTT
                </label>
                <input
                  type="text"
                  list="bvlk-survey-users-list"
                  disabled={!canEdit}
                  maxLength={100}
                  value={form.itRepresentativeName}
                  onChange={(e) => setField('itRepresentativeName', e.target.value)}
                  className="bvlk-input w-full text-xs"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default ReportDetailModal;

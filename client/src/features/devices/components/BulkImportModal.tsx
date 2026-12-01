/**
 * client/src/features/devices/components/BulkImportModal.tsx
 * 3-Step Bulk CSV Device Import Modal:
 *  - Step 1: Download 8-column UTF-8 BOM template (`,` or `;` for Vietnamese Windows Excel)
 *  - Step 2: Select `.csv` file or paste CSV content & run Dry-run Preview (`POST /import/preview`)
 *  - Step 3: Inspect color-coded Valid (green) vs Error-per-column (red) rows & Commit atomically (`POST /import/commit` + `Idempotency-Key`)
 * Reference: docs/API-CONTRACTS.md Section 3.3 & docs/UI-DESIGN.md Section 4.3.
 */

import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  SearchCheck,
  Upload
} from 'lucide-react';
import { Modal, useToast } from '../../../design-system';
import apiClient, { ApiClientError } from '../../../shared/apiClient';
import {
  commitDevicesCsvApi,
  getDevicesImportTemplateUrl,
  previewDevicesCsvApi,
  type BulkImportPreviewResult
} from '../api';

export interface BulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCommitted: () => void;
}

type PreviewColKey =
  | 'code'
  | 'name'
  | 'deviceTypeCode'
  | 'purchaseDate'
  | 'warrantyDate'
  | 'deptCode'
  | 'hardwareSpec'
  | 'note';

const PREVIEW_COLUMNS: readonly { key: PreviewColKey; label: string }[] = [
  { key: 'code', label: 'code' },
  { key: 'name', label: 'name' },
  { key: 'deviceTypeCode', label: 'deviceTypeCode' },
  { key: 'purchaseDate', label: 'purchaseDate' },
  { key: 'warrantyDate', label: 'warrantyDate' },
  { key: 'deptCode', label: 'deptCode' },
  { key: 'hardwareSpec', label: 'hardwareSpec' },
  { key: 'note', label: 'note' }
];

export function BulkImportModal({
  isOpen,
  onClose,
  onCommitted
}: BulkImportModalProps): React.ReactElement {
  const { showToast } = useToast();

  const [csvText, setCsvText] = useState<string>('');
  const [selectedFileName, setSelectedFileName] = useState<string>('');
  const [previewResult, setPreviewResult] = useState<BulkImportPreviewResult | null>(null);
  const [commitIdempotencyKey, setCommitIdempotencyKey] = useState<string>('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setCsvText('');
      setSelectedFileName('');
      setPreviewResult(null);
      setCommitIdempotencyKey('');
      setErrorBanner(null);
    }
  }, [isOpen]);

  const previewMutation = useMutation({
    mutationFn: (text: string) => previewDevicesCsvApi(text),
    onSuccess: (res) => {
      setErrorBanner(null);
      setPreviewResult(res);
      setCommitIdempotencyKey(apiClient.generateIdempotencyKey());
      showToast({
        title: 'Hoàn tất Kiểm tra Trước (Dry-run Preview)',
        description: `Tổng ${res.totalRows} dòng · ${res.validCount} hợp lệ · ${res.errorCount} dòng lỗi.`,
        variant: res.errorCount > 0 ? 'warning' : 'success'
      });
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.message);
        setPreviewResult(null);
      }
    }
  });

  const commitMutation = useMutation({
    mutationFn: async () => {
      if (!previewResult || previewResult.validRows.length === 0) {
        throw new ApiClientError({
          status: 400,
          code: 'VALIDATION_ERROR',
          message: 'Không có dòng hợp lệ nào để nhập.'
        });
      }
      const key = commitIdempotencyKey || apiClient.generateIdempotencyKey();
      return commitDevicesCsvApi(previewResult.validRows, key);
    },
    onSuccess: (res) => {
      showToast({
        title: `Đã nhập thành công ${res.importedCount} thiết bị`,
        description:
          res.totalCreatedHardwareUnits > 0
            ? `Hệ thống đã tự sinh ${res.totalCreatedHardwareUnits} cá thể linh kiện theo cấu hình CSV.`
            : 'Toàn bộ thiết bị đã được lưu trong 1 transaction an toàn.',
        variant: 'success'
      });
      onCommitted();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setErrorBanner(err.message);
        showToast({
          title: 'Nhập hàng loạt thất bại (đã rollback)',
          description: err.message,
          variant: 'error'
        });
      }
    }
  });

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>): Promise<void> => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFileName(file.name);
    setErrorBanner(null);
    setPreviewResult(null);
    const text = await file.text();
    setCsvText(text);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Nhập Thiết bị Hàng loạt từ Excel / CSV (Dry-run Preview)"
      subtitle="Kiểm tra từng dòng & từng cột trước khi lưu 1 Transaction (tối đa 500 dòng/lần, có Idempotency-Key chống bấm đúp)"
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="text-[11px] text-[#64748B]">
            Chuẩn 8 cột:{' '}
            <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[#0F172A]">
              code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note
            </code>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={
                !previewResult || previewResult.validCount === 0 || commitMutation.isPending
              }
              onClick={() => commitMutation.mutate()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-50"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>
                {commitMutation.isPending
                  ? 'Đang nhập...'
                  : `Xác nhận nhập ${previewResult?.validCount ?? 0} dòng hợp lệ`}
              </span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Step 1: Download Templates */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#EFF6FF] text-[#005A9C]">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-bold text-[#0F172A]">Bước 1 · Tải file mẫu CSV chuẩn 8 cột</p>
              <p className="text-[11px] text-[#64748B]">
                Mã hóa UTF-8 BOM mở đúng tiếng Việt trong Excel (hỗ trợ cả dấu phẩy <code>,</code>{' '}
                và chấm phẩy <code>;</code>).
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={getDevicesImportTemplateUrl('comma')}
              download="mau-nhap-thiet-bi-cntt.csv"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3 text-xs font-semibold text-white hover:bg-[#004475]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải mẫu CSV (,)</span>
            </a>
            <a
              href={getDevicesImportTemplateUrl('semicolon')}
              download="mau-nhap-thiet-bi-cntt-vi.csv"
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Tải mẫu Excel VN (;)</span>
            </a>
          </div>
        </div>

        {/* Step 2: Upload File or Paste CSV */}
        <div className="rounded-xl border border-[#E2E8F0] bg-white p-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-[#0F172A]">
              Bước 2 · Chọn file CSV hoặc dán nội dung &amp; Kiểm tra trước (Dry-run)
            </p>
            <div className="flex items-center gap-2">
              <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-3 text-xs font-semibold text-[#334155] hover:bg-[#F8FAFC]">
                <Upload className="h-3.5 w-3.5 text-[#005A9C]" />
                <span>{selectedFileName || 'Chọn file .csv'}</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => void handleFileSelected(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                disabled={!csvText.trim() || previewMutation.isPending}
                onClick={() => previewMutation.mutate(csvText)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-3.5 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-50"
              >
                <SearchCheck className="h-3.5 w-3.5" />
                <span>
                  {previewMutation.isPending
                    ? 'Đang kiểm tra...'
                    : 'Kiểm tra trước (Dry-run Preview)'}
                </span>
              </button>
            </div>
          </div>

          <textarea
            rows={4}
            value={csvText}
            onChange={(e) => {
              setCsvText(e.target.value);
              setPreviewResult(null);
            }}
            placeholder="code,name,deviceTypeCode,purchaseDate,warrantyDate,deptCode,hardwareSpec,note&#10;IN-KNOI-01,Máy in Canon LBP 2900,IN,20/11/2026,20/11/2027,KNOI,,Nhập lô mới"
            className="w-full rounded-lg border border-[#CBD5E1] bg-[#F8FAFC] p-2.5 font-mono text-[11px] text-[#0F172A] focus:border-[#005A9C] focus:bg-white focus:outline-none"
          />

          {errorBanner && (
            <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
          )}
        </div>

        {/* Step 3: Dry-run Preview Table (Green valid / Red error per column) */}
        {previewResult && (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-[#0F172A]">
                Bước 3 · Kết quả Kiểm tra Dry-run ({previewResult.totalRows} dòng)
              </p>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1 rounded-full border border-[#BBF7D0] bg-[#DCFCE7] px-2.5 py-0.5 font-bold text-[#166534]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Hợp lệ: {previewResult.validCount}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#FECACA] bg-[#FEE2E2] px-2.5 py-0.5 font-bold text-[#991B1B]">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Lỗi: {previewResult.errorCount}
                </span>
              </div>
            </div>

            <div className="max-h-72 overflow-auto rounded-xl border border-[#CBD5E1]">
              <table className="min-w-full border-collapse text-left text-[11px]">
                <thead className="sticky top-0 z-10 bg-[#005A9C] text-white">
                  <tr>
                    <th className="whitespace-nowrap border-r border-white/20 px-2.5 py-2 font-bold uppercase">
                      Dòng
                    </th>
                    <th className="whitespace-nowrap border-r border-white/20 px-2.5 py-2 font-bold uppercase">
                      Trạng thái
                    </th>
                    {PREVIEW_COLUMNS.map((col) => (
                      <th
                        key={col.key}
                        className="whitespace-nowrap border-r border-white/20 px-2.5 py-2 font-bold uppercase"
                      >
                        {col.label}
                      </th>
                    ))}
                    <th className="whitespace-nowrap px-2.5 py-2 font-bold uppercase">
                      Chi tiết lỗi
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {previewResult.rows.map((row) => (
                    <tr
                      key={row.rowNumber}
                      className={row.isValid ? 'bg-[#F0FDF4]' : 'bg-[#FEF2F2]'}
                    >
                      <td className="whitespace-nowrap px-2.5 py-2 font-mono font-bold tabular-nums text-[#475569]">
                        #{row.rowNumber}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-2">
                        {row.isValid ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 font-bold text-[#166534]">
                            <CheckCircle2 className="h-3 w-3" /> Hợp lệ
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FEE2E2] px-2 py-0.5 font-bold text-[#991B1B]">
                            <AlertCircle className="h-3 w-3" /> Lỗi
                          </span>
                        )}
                      </td>
                      {PREVIEW_COLUMNS.map((col) => {
                        const rawVal = row[col.key];
                        const cellVal = rawVal !== null && rawVal !== undefined ? String(rawVal) : '';
                        const cellErr = row.fieldErrors?.[col.key];
                        return (
                          <td
                            key={col.key}
                            title={cellErr || cellVal}
                            className={`max-w-[160px] truncate px-2.5 py-2 ${
                              cellErr
                                ? 'bg-[#FEE2E2] font-bold text-[#991B1B] underline decoration-[#DC2626]'
                                : 'text-[#0F172A]'
                            }`}
                          >
                            {cellVal || (cellErr ? '(Trống)' : '—')}
                          </td>
                        );
                      })}
                      <td className="min-w-[220px] px-2.5 py-2 text-[#991B1B]">
                        {row.isValid ? (
                          <span className="text-[#166534]">Sẵn sàng nhập</span>
                        ) : (
                          <ul className="list-disc pl-3.5 space-y-0.5">
                            {row.errors.map((errMsg, idx) => (
                              <li key={idx}>{errMsg}</li>
                            ))}
                          </ul>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}

export default BulkImportModal;

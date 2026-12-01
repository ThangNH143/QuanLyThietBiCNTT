/**
 * client/src/features/printer-ink/components/ReceiptModal.tsx
 * Create Ink Stock Receipt Modal (unique `receiptCode`, multi-item rows, `Idempotency-Key`)
 * and Read-Only Detail Viewer for existing receipts (`GET /api/v1/itam/printer-ink/receipts/:id`).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { apiClient, ApiClientError } from '../../../shared/apiClient';
import { formatDateTimeVi, formatDateVi } from '../../../shared/formatters';
import {
  createReceiptApi,
  fetchReceiptById,
  fetchSuppliesDropdown
} from '../api';

export interface ReceiptModalProps {
  isOpen: boolean;
  viewReceiptId: number | null;
  onClose: () => void;
  onCreated: () => void;
}

interface ReceiptLineState {
  rowId: number;
  supplyId: string | number | null;
  quantity: string;
  note: string;
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ReceiptModal({
  isOpen,
  viewReceiptId,
  onClose,
  onCreated
}: ReceiptModalProps): React.ReactElement {
  const isView = Boolean(viewReceiptId);
  const { showToast } = useToast();
  const idemKeyRef = useRef<string>(apiClient.generateIdempotencyKey());
  const nextRowIdRef = useRef<number>(1);

  const [receiptCode, setReceiptCode] = useState<string>('');
  const [receiptDate, setReceiptDate] = useState<string>(getTodayIso());
  const [supplierOrSource, setSupplierOrSource] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [lines, setLines] = useState<ReceiptLineState[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');

  const detailQuery = useQuery({
    queryKey: ['printer-receipt-detail', viewReceiptId],
    queryFn: () => fetchReceiptById(viewReceiptId!),
    enabled: isOpen && Boolean(viewReceiptId)
  });

  const suppliesQuery = useQuery({
    queryKey: ['printer-supplies-dropdown-receipt'],
    queryFn: () => fetchSuppliesDropdown(),
    enabled: isOpen && !isView
  });

  useEffect(() => {
    if (!isOpen || isView) return;
    idemKeyRef.current = apiClient.generateIdempotencyKey();
    nextRowIdRef.current += 1;
    setReceiptCode('');
    setReceiptDate(getTodayIso());
    setSupplierOrSource('');
    setNote('');
    setLines([{ rowId: nextRowIdRef.current, supplyId: null, quantity: '5', note: '' }]);
    setFieldErrors({});
    setFormError('');
  }, [isOpen, isView]);

  const supplyOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (suppliesQuery.data || []).map((s) => ({
        value: s.id,
        label: `${s.code} — ${s.name}`,
        sublabel: `ĐVT: ${s.unit} · Tồn hiện tại: ${s.stockQuantity}`
      })),
    [suppliesQuery.data]
  );

  const addLine = (): void => {
    nextRowIdRef.current += 1;
    setLines((prev) => [
      ...prev,
      { rowId: nextRowIdRef.current, supplyId: null, quantity: '1', note: '' }
    ]);
  };

  const removeLine = (rowId: number): void => {
    setLines((prev) => prev.filter((l) => l.rowId !== rowId));
  };

  const updateLine = (rowId: number, patch: Partial<ReceiptLineState>): void => {
    setLines((prev) => prev.map((l) => (l.rowId === rowId ? { ...l, ...patch } : l)));
  };

  const createMutation = useMutation({
    mutationFn: () =>
      createReceiptApi(
        {
          receiptCode: receiptCode.trim().toUpperCase(),
          receiptDate,
          supplierOrSource: supplierOrSource.trim() || null,
          note: note.trim() || null,
          items: lines.map((l) => ({
            supplyId: Number(l.supplyId),
            quantity: Number.parseInt(l.quantity, 10),
            note: l.note.trim() || null
          }))
        },
        idemKeyRef.current
      ),
    onSuccess: (created) => {
      showToast({
        title: `Đã lập phiếu nhập kho ${created.receiptCode}`,
        description: `Cộng +${created.totalQuantity || 0} đơn vị vào kho vật tư mực.`,
        variant: 'success'
      });
      onCreated();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors || {});
        setFormError(err.message);
      } else {
        setFormError('Không thể lập phiếu nhập kho vật tư mực.');
      }
    }
  });

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!receiptCode.trim()) errors.receiptCode = 'Vui lòng nhập Mã phiếu nhập kho.';
    if (!receiptDate) errors.receiptDate = 'Vui lòng chọn ngày nhập kho.';
    if (lines.length === 0) errors.items = 'Phiếu nhập phải có ít nhất 1 dòng vật tư.';

    const seen = new Set<number>();
    for (const l of lines) {
      if (!l.supplyId) {
        errors.items = 'Vui lòng chọn vật tư cho tất cả các dòng.';
        break;
      }
      const sid = Number(l.supplyId);
      if (seen.has(sid)) {
        errors.items = 'Không được trùng cùng một vật tư trên 2 dòng của phiếu nhập.';
        break;
      }
      seen.add(sid);
      const qty = Number.parseInt(l.quantity, 10);
      if (!Number.isInteger(qty) || qty <= 0) {
        errors.items = 'Số lượng nhập phải là số nguyên > 0.';
        break;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setFieldErrors({});
    setFormError('');
    createMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={
        isView
          ? `Chi tiết Phiếu nhập kho ${detailQuery.data?.receiptCode || `#${viewReceiptId}`}`
          : 'Lập Phiếu nhập kho Vật tư Mực'
      }
      subtitle={
        isView
          ? 'Thông tin chứng từ nhập kho và danh sách vật tư đã cộng tồn vào sổ cái'
          : 'Mã phiếu nhập phải duy nhất (trong nhóm phiếu hiệu lực); tự động cộng tồn kho & ghi sổ cái trong 1 Transaction'
      }
      size="xl"
      confirmLabel={isView ? undefined : 'Xác nhận nhập kho'}
      isPending={createMutation.isPending}
      onConfirm={isView ? undefined : handleSubmit}
    >
      {isView ? (
        detailQuery.isLoading ? (
          <div className="py-10 text-center text-xs text-[#64748B]">
            Đang tải chi tiết phiếu nhập kho...
          </div>
        ) : detailQuery.isError || !detailQuery.data ? (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-center text-xs text-[#991B1B]">
            Không thể tải chi tiết phiếu nhập kho.
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 gap-3 rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5 sm:grid-cols-3">
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Mã phiếu nhập</span>
                <p className="mt-0.5 font-mono text-sm font-bold text-[#00548F]">
                  {detailQuery.data.receiptCode}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Ngày nhập</span>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {formatDateVi(detailQuery.data.receiptDate)}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Nguồn nhập / NCC</span>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {detailQuery.data.supplierOrSource || '—'}
                </p>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-[#64748B]">Người lập phiếu</span>
                <p className="mt-0.5 text-[#0F172A]">
                  {detailQuery.data.createdByFullName || detailQuery.data.createdByUsername || '—'}
                </p>
              </div>
              <div className="sm:col-span-2">
                <span className="text-[11px] font-semibold text-[#64748B]">Ghi chú</span>
                <p className="mt-0.5 text-[#0F172A]">{detailQuery.data.note || '—'}</p>
              </div>
            </div>

            {detailQuery.data.isCanceled && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                <strong>Phiếu đã hủy</strong> lúc {formatDateTimeVi(detailQuery.data.canceledAt)}{' '}
                bởi <strong>{detailQuery.data.canceledByUsername}</strong> — Lý do:{' '}
                {detailQuery.data.cancelReason}
              </div>
            )}

            <div className="overflow-hidden rounded-xl border border-[#CBD5E1]">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#005A9C] text-white">
                  <tr>
                    <th className="px-3 py-2 font-bold">STT</th>
                    <th className="px-3 py-2 font-bold">Mã vật tư</th>
                    <th className="px-3 py-2 font-bold">Tên vật tư</th>
                    <th className="px-3 py-2 text-right font-bold">Số lượng nhập</th>
                    <th className="px-3 py-2 font-bold">Ghi chú</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {(detailQuery.data.items || []).map((it, idx) => (
                    <tr key={it.id} className="bg-white">
                      <td className="px-3 py-2 tabular-nums text-[#64748B]">{idx + 1}</td>
                      <td className="px-3 py-2 font-mono font-bold text-[#00548F]">
                        {it.supplyCode}
                      </td>
                      <td className="px-3 py-2 font-medium text-[#0F172A]">{it.supplyName}</td>
                      <td className="px-3 py-2 text-right font-bold tabular-nums text-[#0B8A5C]">
                        +{it.quantity} {it.unit}
                      </td>
                      <td className="px-3 py-2 text-[#475569]">{it.note || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : (
        <div className="space-y-4">
          {formError && (
            <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Mã phiếu nhập kho (*)
              </label>
              <input
                type="text"
                maxLength={50}
                value={receiptCode}
                onChange={(e) => {
                  setReceiptCode(e.target.value);
                  if (fieldErrors.receiptCode) setFieldErrors((p) => ({ ...p, receiptCode: '' }));
                }}
                placeholder="VD: PN-MUC-2026-01"
                className="bvlk-input w-full font-mono text-xs uppercase"
              />
              {fieldErrors.receiptCode && (
                <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.receiptCode}</p>
              )}
            </div>

            <DateInput
              label="Ngày nhập kho"
              required
              value={receiptDate}
              onChange={(val) => {
                setReceiptDate(val);
                if (fieldErrors.receiptDate) setFieldErrors((p) => ({ ...p, receiptDate: '' }));
              }}
              error={fieldErrors.receiptDate}
            />

            <div>
              <label className="mb-1 block text-xs font-semibold text-[#475569]">
                Nguồn nhập / Nhà cung cấp
              </label>
              <input
                type="text"
                maxLength={200}
                value={supplierOrSource}
                onChange={(e) => setSupplierOrSource(e.target.value)}
                placeholder="VD: Kho Vật tư BV / Công ty ABC"
                className="bvlk-input w-full text-xs"
              />
            </div>
          </div>

          {/* Receipt Lines */}
          <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
              <div>
                <h4 className="text-xs font-bold text-[#0F172A]">
                  Danh sách vật tư nhập kho (*)
                </h4>
                <p className="text-[11px] text-[#64748B]">
                  Mỗi vật tư chọn tối đa 1 dòng trong cùng phiếu nhập.
                </p>
              </div>
              <button
                type="button"
                onClick={addLine}
                className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#005A9C] px-3 text-xs font-semibold text-white hover:bg-[#004475]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Thêm dòng vật tư</span>
              </button>
            </div>

            {fieldErrors.items && (
              <p className="mt-2 text-xs font-medium text-[#DC2626]">{fieldErrors.items}</p>
            )}

            <div className="mt-3 space-y-2.5">
              {lines.map((line) => (
                <div
                  key={line.rowId}
                  className="grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:grid-cols-12 sm:items-end"
                >
                  <div className="sm:col-span-6">
                    <SearchableSelect
                      label="Vật tư nhập (*)"
                      options={supplyOptions}
                      value={line.supplyId}
                      onChange={(val) => updateLine(line.rowId, { supplyId: val })}
                      placeholder="Chọn vật tư..."
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="mb-1 block text-xs font-semibold text-[#475569]">
                      Số lượng (*)
                    </label>
                    <input
                      type="number"
                      min="1"
                      max="10000"
                      value={line.quantity}
                      onChange={(e) => updateLine(line.rowId, { quantity: e.target.value })}
                      className="bvlk-input w-full text-xs tabular-nums"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-semibold text-[#475569]">
                      Ghi chú dòng
                    </label>
                    <input
                      type="text"
                      maxLength={200}
                      value={line.note}
                      onChange={(e) => updateLine(line.rowId, { note: e.target.value })}
                      placeholder="Lô / hạn..."
                      className="bvlk-input w-full text-xs"
                    />
                  </div>
                  <div className="flex justify-end sm:col-span-1">
                    <button
                      type="button"
                      disabled={lines.length <= 1}
                      title="Xóa dòng"
                      onClick={() => removeLine(line.rowId)}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEF2F2] disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Ghi chú phiếu nhập
            </label>
            <textarea
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú chung chứng từ đối chiếu kế toán..."
              className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
            />
          </div>
        </div>
      )}
    </Modal>
  );
}

export default ReceiptModal;

/**
 * client/src/features/printer-ink/components/QuickServiceModal.tsx
 * 1-Click Printer Refill / Replace Drum / Replace Cartridge Modal (`POST /api/v1/itam/printer-ink/logs`).
 * Supports `pageCounter`, dynamic consumed supplies list (soft deduction allowing negative stock),
 * and stable `Idempotency-Key` per modal open to prevent double-submit duplicates.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AlertTriangle, Plus, Trash2 } from 'lucide-react';
import {
  DateInput,
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { apiClient, ApiClientError } from '../../../shared/apiClient';
import {
  ACTION_TYPE_LABELS,
  createServiceLogApi,
  fetchPrintersPaged,
  fetchSuppliesDropdown,
  fetchTechniciansDropdown,
  type PrinterActionType,
  type PrinterRow
} from '../api';

export interface QuickServiceModalProps {
  isOpen: boolean;
  presetPrinter: PrinterRow | null;
  onClose: () => void;
  onCreated: () => void;
}

interface SupplyLineItem {
  rowId: number;
  supplyId: string | number | null;
  quantity: string;
}

const ACTION_OPTIONS: readonly SearchableSelectOption[] = (
  Object.keys(ACTION_TYPE_LABELS) as PrinterActionType[]
).map((key) => ({
  value: key,
  label: ACTION_TYPE_LABELS[key]
}));

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function QuickServiceModal({
  isOpen,
  presetPrinter,
  onClose,
  onCreated
}: QuickServiceModalProps): React.ReactElement {
  const { showToast } = useToast();
  const idemKeyRef = useRef<string>(apiClient.generateIdempotencyKey());
  const nextRowIdRef = useRef<number>(1);

  const [deviceId, setDeviceId] = useState<string | number | null>(null);
  const [serviceDate, setServiceDate] = useState<string>(getTodayIso());
  const [actionType, setActionType] = useState<PrinterActionType>('refill');
  const [pageCounter, setPageCounter] = useState<string>('');
  const [senderName, setSenderName] = useState<string>('');
  const [technicianId, setTechnicianId] = useState<string | number | null>(null);
  const [note, setNote] = useState<string>('');
  const [items, setItems] = useState<SupplyLineItem[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');

  const printersQuery = useQuery({
    queryKey: ['printer-ink-printers-dropdown-all'],
    queryFn: () => fetchPrintersPaged({ page: 1, limit: 100 }),
    enabled: isOpen && !presetPrinter
  });

  const suppliesQuery = useQuery({
    queryKey: ['printer-supplies-dropdown-service'],
    queryFn: () => fetchSuppliesDropdown(),
    enabled: isOpen
  });

  const techsQuery = useQuery({
    queryKey: ['core-users-dropdown-printer'],
    queryFn: fetchTechniciansDropdown,
    enabled: isOpen
  });

  useEffect(() => {
    if (!isOpen) return;
    idemKeyRef.current = apiClient.generateIdempotencyKey();
    setFieldErrors({});
    setFormError('');
    setServiceDate(getTodayIso());
    setActionType('refill');
    setPageCounter(presetPrinter?.latestPageCounter ? String(presetPrinter.latestPageCounter) : '');
    setSenderName('');
    setTechnicianId(null);
    setNote('');

    if (presetPrinter) {
      setDeviceId(presetPrinter.deviceId);
      if (presetPrinter.cartridgeSupplyId) {
        nextRowIdRef.current += 1;
        setItems([
          {
            rowId: nextRowIdRef.current,
            supplyId: presetPrinter.cartridgeSupplyId,
            quantity: '1'
          }
        ]);
      } else {
        setItems([]);
      }
    } else {
      setDeviceId(null);
      setItems([]);
    }
  }, [isOpen, presetPrinter]);

  const printerOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (printersQuery.data?.items || []).map((p) => ({
        value: p.deviceId,
        label: `${p.deviceCode} — ${p.deviceName}`,
        sublabel: p.deptName || 'Trong kho CNTT'
      })),
    [printersQuery.data]
  );

  const supplyById = useMemo(
    () => new Map((suppliesQuery.data || []).map((s) => [s.id, s])),
    [suppliesQuery.data]
  );

  const supplyOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (suppliesQuery.data || []).map((s) => ({
        value: s.id,
        label: `${s.code} — ${s.name}`,
        sublabel: `Tồn hiện tại: ${s.stockQuantity} ${s.unit}`
      })),
    [suppliesQuery.data]
  );

  const techOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (techsQuery.data || []).map((u) => ({
        value: u.id,
        label: u.name,
        sublabel: u.code
      })),
    [techsQuery.data]
  );

  const willCauseNegativeStock = useMemo(() => {
    return items.some((line) => {
      if (!line.supplyId) return false;
      const sup = supplyById.get(Number(line.supplyId));
      const qty = Number.parseInt(line.quantity, 10) || 0;
      return sup ? sup.stockQuantity - qty < 0 : false;
    });
  }, [items, supplyById]);

  const addSupplyLine = (): void => {
    nextRowIdRef.current += 1;
    setItems((prev) => [...prev, { rowId: nextRowIdRef.current, supplyId: null, quantity: '1' }]);
  };

  const removeSupplyLine = (rowId: number): void => {
    setItems((prev) => prev.filter((item) => item.rowId !== rowId));
  };

  const updateSupplyLine = (
    rowId: number,
    patch: Partial<Pick<SupplyLineItem, 'supplyId' | 'quantity'>>
  ): void => {
    setItems((prev) => prev.map((item) => (item.rowId === rowId ? { ...item, ...patch } : item)));
  };

  const createMutation = useMutation({
    mutationFn: () => {
      const parsedItems = items
        .filter((l) => l.supplyId)
        .map((l) => ({
          supplyId: Number(l.supplyId),
          quantity: Number.parseInt(l.quantity, 10)
        }));

      return createServiceLogApi(
        {
          deviceId: Number(deviceId),
          deptId: presetPrinter?.deptId ?? null,
          serviceDate,
          actionType,
          pageCounter: pageCounter.trim() ? Number.parseInt(pageCounter, 10) : null,
          senderName: senderName.trim() || null,
          technicianId: technicianId ? Number(technicianId) : null,
          note: note.trim() || null,
          items: parsedItems
        },
        idemKeyRef.current
      );
    },
    onSuccess: (created) => {
      showToast({
        title: `Đã ghi nhận ${ACTION_TYPE_LABELS[created.actionType]}`,
        description: `${created.deviceCode} — Bộ đếm Drum: ${created.refillCountSinceNewDrum ?? 0}, Hộp mực: ${created.refillCountSinceNewCartridge ?? 0}`,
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
        setFormError('Không thể ghi nhận lượt bơm mực / dịch vụ máy in.');
      }
    }
  });

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!deviceId) errors.deviceId = 'Vui lòng chọn máy in.';
    if (!serviceDate) errors.serviceDate = 'Vui lòng chọn ngày thực hiện.';
    if (pageCounter.trim() && (!/^\d+$/.test(pageCounter.trim()) || Number(pageCounter) < 0)) {
      errors.pageCounter = 'Số trang in phải là số nguyên >= 0.';
    }

    const seenSupplies = new Set<number>();
    for (const line of items) {
      if (!line.supplyId) {
        errors.items = 'Vui lòng chọn vật tư hoặc xóa dòng trống.';
        break;
      }
      const sid = Number(line.supplyId);
      if (seenSupplies.has(sid)) {
        errors.items = 'Không được chọn trùng cùng một vật tư trên 2 dòng.';
        break;
      }
      seenSupplies.add(sid);
      const qty = Number.parseInt(line.quantity, 10);
      if (!Number.isInteger(qty) || qty <= 0) {
        errors.items = 'Số lượng vật tư tiêu hao phải là số nguyên > 0.';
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
        presetPrinter
          ? `Ghi nhận Bơm mực / Dịch vụ — ${presetPrinter.deviceCode}`
          : 'Ghi nhận Bơm mực / Thay linh kiện Máy in'
      }
      subtitle="Tự động trừ tồn kho mềm (cho phép tồn âm), ghi sổ cái PrinterStockMovements & tính lại bộ đếm Drum/Hộp mực"
      size="xl"
      confirmLabel="Lưu nhật ký dịch vụ"
      isPending={createMutation.isPending}
      onConfirm={handleSubmit}
    >
      <div className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
            {formError}
          </div>
        )}

        {presetPrinter ? (
          <div className="rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-bold text-[#00548F]">
                  {presetPrinter.deviceCode} — {presetPrinter.deviceName}
                </p>
                <p className="mt-0.5 text-[11px] text-[#475569]">
                  Khoa/Phòng: <strong>{presetPrinter.deptName || 'Trong kho CNTT'}</strong>
                  {presetPrinter.ipAddress ? ` · IP: ${presetPrinter.ipAddress}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-semibold tabular-nums">
                <span className="rounded-md bg-white px-2 py-1 text-[#0F172A] border border-[#CBD5E1]">
                  Drum: {presetPrinter.refillCountSinceNewDrum}/{presetPrinter.drumThreshold}
                </span>
                <span className="rounded-md bg-white px-2 py-1 text-[#0F172A] border border-[#CBD5E1]">
                  Hộp mực: {presetPrinter.refillCountSinceNewCartridge}/
                  {presetPrinter.cartridgeThreshold}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <SearchableSelect
            label="Chọn máy in (*)"
            options={printerOptions}
            value={deviceId}
            onChange={(val) => {
              setDeviceId(val);
              if (fieldErrors.deviceId) setFieldErrors((p) => ({ ...p, deviceId: '' }));
            }}
            placeholder="Gõ mã máy in, tên máy hoặc khoa..."
            error={fieldErrors.deviceId}
          />
        )}

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
          <SearchableSelect
            label="Loại thao tác (*)"
            options={ACTION_OPTIONS}
            value={actionType}
            clearable={false}
            onChange={(val) => setActionType((val as PrinterActionType) || 'refill')}
          />

          <DateInput
            label="Ngày thực hiện"
            required
            value={serviceDate}
            onChange={(val) => {
              setServiceDate(val);
              if (fieldErrors.serviceDate) setFieldErrors((p) => ({ ...p, serviceDate: '' }));
            }}
            error={fieldErrors.serviceDate}
          />

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Bộ đếm trang in (pageCounter)
            </label>
            <input
              type="number"
              min="0"
              step="1"
              value={pageCounter}
              onChange={(e) => setPageCounter(e.target.value)}
              placeholder="VD: 12450"
              className="bvlk-input w-full text-xs tabular-nums"
            />
            {fieldErrors.pageCounter && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.pageCounter}</p>
            )}
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Người đề nghị / Khoa bàn giao
            </label>
            <input
              type="text"
              maxLength={100}
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="VD: ĐD. Lê Thị Hoa"
              className="bvlk-input w-full text-xs"
            />
          </div>

          <SearchableSelect
            label="Kỹ thuật viên thực hiện"
            options={techOptions}
            value={technicianId}
            onChange={setTechnicianId}
            placeholder="Chọn KTV Phòng CNTT..."
          />
        </div>

        {/* Consumed Supplies Dynamic Lines */}
        <div className="rounded-xl border border-[#CBD5E1] bg-white p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
            <div>
              <h4 className="text-xs font-bold text-[#0F172A]">
                Vật tư tiêu hao thực tế (tự động trừ kho mềm)
              </h4>
              <p className="text-[11px] text-[#64748B]">
                Có thể để trống nếu chỉ vệ sinh/bảo trì không tốn vật tư. Cho phép xuất âm kho nếu
                chưa kịp nhập phiếu kho.
              </p>
            </div>
            <button
              type="button"
              onClick={addSupplyLine}
              className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#005A9C] px-3 text-xs font-semibold text-white hover:bg-[#004475]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Thêm vật tư</span>
            </button>
          </div>

          {fieldErrors.items && (
            <p className="mt-2 text-xs font-medium text-[#DC2626]">{fieldErrors.items}</p>
          )}

          {willCauseNegativeStock && (
            <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#991B1B]">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
              <span>
                <strong>Cảnh báo tồn âm:</strong> Một hoặc nhiều vật tư sẽ có tồn kho âm sau lượt
                xuất này. Hệ thống vẫn cho phép ghi nhận và sẽ tô đỏ trong tab{' '}
                <strong>Kho Vật tư</strong> để đối chiếu nhập bù.
              </span>
            </div>
          )}

          {items.length === 0 ? (
            <p className="py-5 text-center text-xs text-[#64748B]">
              Chưa chọn vật tư tiêu hao. Bấm &ldquo;+ Thêm vật tư&rdquo; để trừ mực nạp, trống
              (Drum) hoặc hộp mực.
            </p>
          ) : (
            <div className="mt-3 space-y-2.5">
              {items.map((line) => {
                const selectedSup = line.supplyId ? supplyById.get(Number(line.supplyId)) : null;
                return (
                  <div
                    key={line.rowId}
                    className="grid grid-cols-1 gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] p-2.5 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="sm:col-span-8">
                      <SearchableSelect
                        label="Vật tư mực / linh kiện"
                        options={supplyOptions}
                        value={line.supplyId}
                        onChange={(val) => updateSupplyLine(line.rowId, { supplyId: val })}
                        placeholder="Chọn vật tư từ kho mực..."
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="mb-1 block text-xs font-semibold text-[#475569]">
                        Số lượng {selectedSup ? `(${selectedSup.unit})` : ''}
                      </label>
                      <input
                        type="number"
                        min="1"
                        max="100"
                        value={line.quantity}
                        onChange={(e) => updateSupplyLine(line.rowId, { quantity: e.target.value })}
                        className="bvlk-input w-full text-xs tabular-nums"
                      />
                    </div>
                    <div className="flex justify-end sm:col-span-1">
                      <button
                        type="button"
                        title="Xóa dòng vật tư"
                        onClick={() => removeSupplyLine(line.rowId)}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEF2F2]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Ghi chú</label>
          <textarea
            rows={2}
            maxLength={300}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ví dụ: Bơm mực định kỳ, bản in rõ đẹp..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}

export default QuickServiceModal;

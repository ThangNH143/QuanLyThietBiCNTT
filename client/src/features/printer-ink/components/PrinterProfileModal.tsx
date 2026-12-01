/**
 * client/src/features/printer-ink/components/PrinterProfileModal.tsx
 * Edit Printer Technical Profile Modal (`PUT /api/v1/itam/printer-ink/printers/:deviceId/profile`).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import {
  fetchSuppliesDropdown,
  upsertPrinterProfileApi,
  type PrinterConnectionType,
  type PrinterRow
} from '../api';

export interface PrinterProfileModalProps {
  target: PrinterRow | null;
  onClose: () => void;
  onSaved: () => void;
}

const CONNECTION_OPTIONS: readonly SearchableSelectOption[] = [
  { value: 'LAN', label: 'Mạng LAN (IP tĩnh)' },
  { value: 'USB', label: 'Cáp USB trực tiếp' },
  { value: 'WIFI', label: 'Wi-Fi nội bộ' },
  { value: 'SHARED', label: 'Chia sẻ qua máy trạm (Shared)' }
];

export function PrinterProfileModal({
  target,
  onClose,
  onSaved
}: PrinterProfileModalProps): React.ReactElement {
  const isOpen = Boolean(target);
  const { showToast } = useToast();

  const [cartridgeSupplyId, setCartridgeSupplyId] = useState<string | number | null>(null);
  const [connectionType, setConnectionType] = useState<PrinterConnectionType>('LAN');
  const [ipAddress, setIpAddress] = useState<string>('');
  const [note, setNote] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const suppliesQuery = useQuery({
    queryKey: ['printer-supplies-dropdown-profile', target?.cartridgeSupplyId ?? null],
    queryFn: () =>
      fetchSuppliesDropdown(
        target?.cartridgeSupplyId ? { includeId: target.cartridgeSupplyId } : undefined
      ),
    enabled: isOpen
  });

  useEffect(() => {
    if (!target) return;
    setCartridgeSupplyId(target.cartridgeSupplyId ?? null);
    setConnectionType(target.connectionType || 'LAN');
    setIpAddress(target.ipAddress || '');
    setNote(target.profileNote || '');
    setFormError('');
  }, [target]);

  const supplyOptions = useMemo<SearchableSelectOption[]>(
    () =>
      (suppliesQuery.data || []).map((s) => ({
        value: s.id,
        label: `${s.code} — ${s.name}`,
        sublabel: `Tồn kho: ${s.stockQuantity} ${s.unit}${s.compatibleModels ? ` · ${s.compatibleModels}` : ''}`
      })),
    [suppliesQuery.data]
  );

  const saveMutation = useMutation({
    mutationFn: () =>
      upsertPrinterProfileApi(target!.deviceId, {
        cartridgeSupplyId: cartridgeSupplyId ? Number(cartridgeSupplyId) : null,
        connectionType,
        ipAddress: ipAddress.trim() || null,
        note: note.trim() || null
      }),
    onSuccess: () => {
      showToast({
        title: 'Đã cập nhật hồ sơ kỹ thuật máy in',
        description: target ? `${target.deviceCode} — ${target.deviceName}` : undefined,
        variant: 'success'
      });
      onSaved();
      onClose();
    },
    onError: (err) => {
      setFormError(
        err instanceof ApiClientError ? err.message : 'Không thể lưu hồ sơ kỹ thuật máy in.'
      );
    }
  });

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={target ? `Hồ sơ Kỹ thuật Máy in — ${target.deviceCode}` : 'Hồ sơ Kỹ thuật Máy in'}
      subtitle={target ? `${target.deviceName} · ${target.deptName || 'Trong kho CNTT'}` : ''}
      size="lg"
      confirmLabel="Lưu hồ sơ máy in"
      isPending={saveMutation.isPending}
      onConfirm={() => {
        setFormError('');
        saveMutation.mutate();
      }}
    >
      <div className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
            {formError}
          </div>
        )}

        <SearchableSelect
          label="Vật tư mực / hộp mực sử dụng mặc định"
          options={supplyOptions}
          value={cartridgeSupplyId}
          onChange={setCartridgeSupplyId}
          placeholder="Chọn mã mực / hộp mực dùng thường xuyên..."
        />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <SearchableSelect
            label="Kiểu kết nối (*)"
            options={CONNECTION_OPTIONS}
            value={connectionType}
            clearable={false}
            onChange={(val) => setConnectionType((val as PrinterConnectionType) || 'LAN')}
          />

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Địa chỉ IP nội bộ (nếu kết nối LAN/Wi-Fi)
            </label>
            <input
              type="text"
              maxLength={45}
              value={ipAddress}
              onChange={(e) => setIpAddress(e.target.value)}
              placeholder="VD: 10.x.x.x"
              className="bvlk-input w-full font-mono text-xs"
            />
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Ghi chú kỹ thuật (vị trí đặt, máy chia sẻ...)
          </label>
          <textarea
            rows={3}
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Ví dụ: Đặt tại quầy tiếp nhận tầng 1, in đơn thuốc..."
            className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}

export default PrinterProfileModal;

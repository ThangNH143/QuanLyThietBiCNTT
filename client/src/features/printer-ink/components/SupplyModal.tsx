/**
 * client/src/features/printer-ink/components/SupplyModal.tsx
 * Create / Edit Printer Supply Modal (`POST/PUT /api/v1/itam/printer-ink/supplies`).
 * Strictly NEVER edits `stockQuantity` directly (ledger-controlled via Receipts / Service Logs).
 */

import React, { useEffect, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Info } from 'lucide-react';
import {
  Modal,
  SearchableSelect,
  useToast,
  type SearchableSelectOption
} from '../../../design-system';
import { ApiClientError } from '../../../shared/apiClient';
import {
  createSupplyApi,
  SUPPLY_TYPE_LABELS,
  updateSupplyApi,
  type PrinterSupplyRow,
  type SupplyType
} from '../api';

export interface SupplyModalProps {
  isOpen: boolean;
  target: PrinterSupplyRow | null;
  onClose: () => void;
  onSaved: () => void;
}

const SUPPLY_TYPE_OPTIONS: readonly SearchableSelectOption[] = (
  Object.keys(SUPPLY_TYPE_LABELS) as SupplyType[]
).map((k) => ({
  value: k,
  label: SUPPLY_TYPE_LABELS[k]
}));

export function SupplyModal({
  isOpen,
  target,
  onClose,
  onSaved
}: SupplyModalProps): React.ReactElement {
  const isEdit = Boolean(target);
  const { showToast } = useToast();

  const [code, setCode] = useState<string>('');
  const [name, setName] = useState<string>('');
  const [supplyType, setSupplyType] = useState<SupplyType>('toner');
  const [unit, setUnit] = useState<string>('Chai');
  const [compatibleModels, setCompatibleModels] = useState<string>('');
  const [minStockThreshold, setMinStockThreshold] = useState<string>('2');
  const [note, setNote] = useState<string>('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setFieldErrors({});
    setFormError('');
    if (target) {
      setCode(target.code);
      setName(target.name);
      setSupplyType(target.supplyType);
      setUnit(target.unit);
      setCompatibleModels(target.compatibleModels || '');
      setMinStockThreshold(String(target.minStockThreshold));
      setNote(target.note || '');
    } else {
      setCode('');
      setName('');
      setSupplyType('toner');
      setUnit('Chai');
      setCompatibleModels('');
      setMinStockThreshold('2');
      setNote('');
    }
  }, [isOpen, target]);

  const saveMutation = useMutation({
    mutationFn: () => {
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        supplyType,
        unit: unit.trim() || 'Cái',
        compatibleModels: compatibleModels.trim() || null,
        minStockThreshold: Number.parseInt(minStockThreshold, 10) || 0,
        note: note.trim() || null
      };
      return isEdit && target ? updateSupplyApi(target.id, payload) : createSupplyApi(payload);
    },
    onSuccess: (saved) => {
      showToast({
        title: isEdit ? 'Đã cập nhật vật tư máy in' : 'Đã thêm vật tư máy in mới',
        description: `${saved.code} — ${saved.name}`,
        variant: 'success'
      });
      onSaved();
      onClose();
    },
    onError: (err) => {
      if (err instanceof ApiClientError) {
        setFieldErrors(err.fieldErrors || {});
        setFormError(err.message);
      } else {
        setFormError('Không thể lưu vật tư máy in.');
      }
    }
  });

  const handleSubmit = (): void => {
    const errors: Record<string, string> = {};
    if (!code.trim()) errors.code = 'Vui lòng nhập mã vật tư.';
    if (!name.trim()) errors.name = 'Vui lòng nhập tên vật tư.';
    const thresholdNum = Number.parseInt(minStockThreshold, 10);
    if (Number.isNaN(thresholdNum) || thresholdNum < 0) {
      errors.minStockThreshold = 'Ngưỡng cảnh báo phải >= 0.';
    }
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setFormError('');
    saveMutation.mutate();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? `Chỉnh sửa Vật tư — ${target?.code}` : 'Thêm Vật tư Máy in / Mực mới'}
      subtitle="Tồn kho được kiểm soát 100% qua sổ cái Phiếu nhập kho & Nhật ký bơm mực"
      size="lg"
      confirmLabel={isEdit ? 'Lưu thay đổi' : 'Tạo vật tư'}
      isPending={saveMutation.isPending}
      onConfirm={handleSubmit}
    >
      <div className="space-y-4">
        {formError && (
          <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs font-medium text-[#991B1B]">
            {formError}
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs text-[#075985]">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#005A9C]" />
          <span>
            {isEdit && target ? (
              <>
                Tồn kho hiện tại:{' '}
                <strong className={target.stockQuantity < 0 ? 'text-[#DC2626]' : 'text-[#00548F]'}>
                  {target.stockQuantity} {target.unit}
                </strong>
                . Để thay đổi tồn kho, vui lòng lập <strong>Phiếu nhập kho</strong> hoặc ghi nhận{' '}
                <strong>Nhật ký dịch vụ</strong> (không sửa tay trực tiếp số tồn).
              </>
            ) : (
              <>
                Vật tư mới luôn khởi tạo với tồn kho bằng <strong>0</strong>. Vào tab{' '}
                <strong>Phiếu nhập kho</strong> để cộng tồn đầu kỳ/đợt nhập.
              </>
            )}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Mã vật tư (*)
            </label>
            <input
              type="text"
              maxLength={30}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="VD: MUC-12A"
              className="bvlk-input w-full font-mono text-xs uppercase"
            />
            {fieldErrors.code && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.code}</p>
            )}
          </div>

          <SearchableSelect
            label="Loại vật tư (*)"
            options={SUPPLY_TYPE_OPTIONS}
            value={supplyType}
            clearable={false}
            onChange={(val) => setSupplyType((val as SupplyType) || 'toner')}
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Tên vật tư (*)
          </label>
          <input
            type="text"
            maxLength={200}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="VD: Mực nạp Laser đen 12A / 2900"
            className="bvlk-input w-full text-xs"
          />
          {fieldErrors.name && (
            <p className="mt-1 text-xs font-medium text-[#DC2626]">{fieldErrors.name}</p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Đơn vị tính (*)
            </label>
            <input
              type="text"
              maxLength={30}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="Chai / Hộp / Cây / Cái"
              className="bvlk-input w-full text-xs"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-[#475569]">
              Ngưỡng cảnh báo sắp hết (*)
            </label>
            <input
              type="number"
              min="0"
              value={minStockThreshold}
              onChange={(e) => setMinStockThreshold(e.target.value)}
              className="bvlk-input w-full text-xs tabular-nums"
            />
            {fieldErrors.minStockThreshold && (
              <p className="mt-1 text-xs font-medium text-[#DC2626]">
                {fieldErrors.minStockThreshold}
              </p>
            )}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">
            Dòng máy in tương thích
          </label>
          <input
            type="text"
            maxLength={300}
            value={compatibleModels}
            onChange={(e) => setCompatibleModels(e.target.value)}
            placeholder="VD: Canon LBP 2900, HP LaserJet 1020..."
            className="bvlk-input w-full text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-[#475569]">Ghi chú</label>
          <textarea
            rows={2}
            maxLength={200}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            className="w-full rounded-lg border border-[#CBD5E1] bg-white p-2.5 text-xs text-[#0F172A] focus:border-[#005A9C] focus:outline-none"
          />
        </div>
      </div>
    </Modal>
  );
}

export default SupplyModal;

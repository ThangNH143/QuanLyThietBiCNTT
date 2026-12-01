/**
 * client/src/features/devices/components/QrPrintModal.tsx
 * 100% Offline Asset QR Tag Print Preview Modal using bundled `qrcode` & `<QrLabelPreview>`.
 * Supports:
 *  - A4 3×8 Multi-Label Sheet (`a4-grid`)
 *  - Single 50×30mm Thermal Label (`thermal-50x30`)
 * Every QR encodes `${origin}${BASE_URL}devices?profileId=${id}` for LAN mobile scanning.
 * Reference: docs/UI-DESIGN.md Section 3 & 4.3, docs/API-CONTRACTS.md Section 3.3.
 */

import React, { useMemo, useState } from 'react';
import { Printer, QrCode } from 'lucide-react';
import {
  Modal,
  QrLabelPreview,
  type QrLabelAsset,
  type QrLabelMode
} from '../../../design-system';
import { buildDeviceQrUrl } from '../../../shared/qrLabel';
import { formatDateVi } from '../../../shared/formatters';
import type { DeviceRow } from '../api';

export interface QrPrintModalProps {
  isOpen: boolean;
  devices: readonly DeviceRow[];
  onClose: () => void;
}

export function QrPrintModal({
  isOpen,
  devices,
  onClose
}: QrPrintModalProps): React.ReactElement {
  const [layoutMode, setLayoutMode] = useState<QrLabelMode>('a4-grid');

  const qrAssets: readonly QrLabelAsset[] = useMemo(
    () =>
      devices.map((d) => ({
        id: d.id,
        code: d.code,
        name: d.name,
        deptName: d.currentDeptName || 'Kho CNTT',
        purchaseDate: formatDateVi(d.purchaseDate),
        qrPayloadUrl: buildDeviceQrUrl(d.id)
      })),
    [devices]
  );

  const handlePrint = (): void => {
    window.print();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`In Tem Dán Tài Sản Kèm Mã QR Offline (${devices.length} tem)`}
      subtitle="Sinh mã QR 100% nội bộ (0 request Internet) · Quét bằng điện thoại LAN mở thẳng Hồ sơ 360°"
      size="xl"
      footer={
        <div className="no-print flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] text-[#64748B]">
            <QrCode className="h-3.5 w-3.5 text-[#005A9C]" />
            <span>
              Đích QR mẫu:{' '}
              <code className="rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[#0F172A]">
                {qrAssets[0]?.qrPayloadUrl || '—'}
              </code>
            </span>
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
              disabled={devices.length === 0}
              onClick={handlePrint}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#0B8A5C] px-4 text-xs font-semibold text-white hover:bg-[#09704A] disabled:opacity-50"
            >
              <Printer className="h-4 w-4" />
              <span>In Tem Ngay</span>
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="no-print rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] px-3.5 py-2 text-xs text-[#0369A1]">
          {layoutMode === 'a4-grid' ? (
            <span>
              <strong>Khổ Tờ A4 nhiều tem (Lưới 3×8):</strong> Tối ưu in bằng máy in laser văn phòng
              (giấy decal A4 Tomy 24 tem/tờ).
            </span>
          ) : (
            <span>
              <strong>Khổ Tem nhiệt đơn (50×30mm):</strong> Tối ưu cho máy in tem mã vạch nhiệt chuyên
              dụng (Xprinter / Godex 50×30mm).
            </span>
          )}
        </div>

        <div
          className={
            layoutMode === 'a4-grid'
              ? 'bvlk-qr-print-a4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4'
              : 'bvlk-qr-print-thermal rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4'
          }
        >
          <QrLabelPreview
            items={qrAssets}
            mode={layoutMode}
            onModeChange={setLayoutMode}
            hospitalTitle="BV ĐKKV LONG KHÁNH"
          />
        </div>
      </div>
    </Modal>
  );
}

export default QrPrintModal;

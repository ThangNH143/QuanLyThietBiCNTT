/**
 * client/src/features/devices/components/Profile360Modal.tsx
 * 360° Device Lifecycle Profile Modal (`GET /api/v1/itam/devices/:id/profile-360`).
 * - Single API call loads all 5 data groups: device, hardwareUnits, assignments, repairs, printerLogs.
 * - 4 internal tabs without re-fetching API.
 * - Responsive Mobile QR mode (`< 768px`, verified at `390×844`): stacks clean cards vertically
 *   with zero horizontal clipping when opened via `/devices?profileId=<id>` on a LAN phone.
 * Reference: docs/PRD.md Section 3.3, docs/API-CONTRACTS.md Section 3.3, docs/UI-DESIGN.md Section 4.3.
 */

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Copy,
  Cpu,
  FileText,
  Loader2,
  Printer,
  QrCode,
  ShieldCheck,
  Wrench
} from 'lucide-react';
import { Modal, RequireRole, StatusBadge } from '../../../design-system';
import { buildApiUrl } from '../../../shared/apiClient';
import {
  formatCurrencyVnd,
  formatDateVi,
  formatMonthYearVi
} from '../../../shared/formatters';
import { fetchDeviceProfile360, type DeviceRow } from '../api';

export interface Profile360ModalProps {
  deviceId: number | null;
  onClose: () => void;
  onPrintQr?: (device: DeviceRow) => void;
  onClone?: (device: DeviceRow) => void;
}

type ProfileTabKey = 'hardware' | 'assignments' | 'repairs' | 'printer';

export function Profile360Modal({
  deviceId,
  onClose,
  onPrintQr,
  onClone
}: Profile360ModalProps): React.ReactElement {
  const [activeTab, setActiveTab] = useState<ProfileTabKey>('hardware');

  const query = useQuery({
    queryKey: ['itam-device-profile-360', deviceId],
    queryFn: () => fetchDeviceProfile360(deviceId!),
    enabled: Boolean(deviceId)
  });

  const data = query.data;
  const device = data?.device;
  const showPrinterTab = Boolean(device?.isPrinter || (data?.printerLogs?.length || 0) > 0);

  return (
    <Modal
      isOpen={Boolean(deviceId)}
      onClose={onClose}
      title={device ? `Hồ sơ Thiết bị 360° — ${device.code}` : 'Hồ sơ Thiết bị 360°'}
      subtitle={device ? `${device.name} · ${device.deviceTypeName || ''}` : 'Đang tải hồ sơ tài sản...'}
      size="xl"
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            {device && onPrintQr && (
              <button
                type="button"
                onClick={() => onPrintQr(device)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#005A9C] px-3.5 text-xs font-semibold text-white hover:bg-[#004475]"
              >
                <QrCode className="h-3.5 w-3.5" />
                <span>In Tem QR</span>
              </button>
            )}
            {device && onClone && (
              <RequireRole allowedRoles={['admin', 'technician']}>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onClone(device);
                  }}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#005A9C] bg-white px-3.5 text-xs font-semibold text-[#005A9C] hover:bg-[#EFF6FF]"
                >
                  <Copy className="h-3.5 w-3.5" />
                  <span>Nhân bản 1-Click</span>
                </button>
              </RequireRole>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 items-center rounded-lg border border-[#CBD5E1] bg-white px-4 text-xs font-semibold text-[#475569] hover:bg-[#F8FAFC]"
          >
            Đóng hồ sơ
          </button>
        </div>
      }
    >
      {query.isLoading ? (
        <div className="flex flex-col items-center justify-center py-12 text-xs text-[#64748B]">
          <Loader2 className="mb-2 h-6 w-6 animate-spin text-[#005A9C]" />
          <span>Đang tải đầy đủ 5 nhóm dữ liệu hồ sơ 360°...</span>
        </div>
      ) : query.isError || !data || !device ? (
        <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-6 text-center text-xs text-[#991B1B]">
          Không thể tải Hồ sơ Thiết bị 360° (thiết bị không tồn tại hoặc đã xảy ra lỗi kết nối).
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary Header Card (Mobile & Desktop responsive) */}
          <div className="rounded-xl border border-[#CBD5E1] bg-[#F8FAFC] p-3.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-md bg-[#00548F] px-2 py-0.5 font-mono text-xs font-bold text-white">
                    {device.code}
                  </span>
                  <StatusBadge group="usage" status={device.usageStatus} />
                  {device.warrantyDate ? (
                    <StatusBadge
                      group="warranty"
                      status={device.warrantyStatus}
                      warrantyMonthYear={formatMonthYearVi(device.warrantyDate)}
                    />
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[11px] text-[#64748B]">
                      <ShieldCheck className="h-3 w-3" /> Chưa có hạn BH
                    </span>
                  )}
                </div>
                <h3 className="mt-1.5 text-sm font-bold text-[#0F172A]">{device.name}</h3>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs sm:grid-cols-4">
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Loại thiết bị</p>
                <p className="mt-0.5 font-semibold text-[#0F172A]">
                  {device.deviceTypeName || '—'}
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Khoa / Phòng</p>
                <p className="mt-0.5 font-semibold text-[#005A9C]">
                  {device.currentDeptName || 'Trong kho CNTT'}
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Ngày mua</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">
                  {formatDateVi(device.purchaseDate)}
                </p>
              </div>
              <div className="rounded-lg border border-[#E2E8F0] bg-white p-2.5">
                <p className="text-[10px] font-semibold uppercase text-[#64748B]">Hạn bảo hành</p>
                <p className="mt-0.5 font-semibold tabular-nums text-[#0F172A]">
                  {formatDateVi(device.warrantyDate)}
                </p>
              </div>
            </div>

            {device.note && (
              <p className="mt-2.5 text-xs text-[#475569]">
                <strong>Ghi chú:</strong> {device.note}
              </p>
            )}
          </div>

          {/* 4 Tabs Navigation */}
          <div className="flex gap-1 overflow-x-auto border-b border-[#E2E8F0] pb-px">
            <button
              type="button"
              onClick={() => setActiveTab('hardware')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                activeTab === 'hardware'
                  ? 'border-[#005A9C] text-[#00548F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Cpu className="h-3.5 w-3.5" />
              <span>Cấu hình linh kiện ({data.hardwareUnits.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('assignments')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                activeTab === 'assignments'
                  ? 'border-[#005A9C] text-[#00548F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Lịch sử bàn giao ({data.assignments.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('repairs')}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                activeTab === 'repairs'
                  ? 'border-[#005A9C] text-[#00548F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Wrench className="h-3.5 w-3.5" />
              <span>Lịch sử sửa chữa ({data.repairs.length})</span>
            </button>
            {showPrinterTab && (
              <button
                type="button"
                onClick={() => setActiveTab('printer')}
                className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold ${
                  activeTab === 'printer'
                    ? 'border-[#005A9C] text-[#00548F]'
                    : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Nhật ký bơm mực ({data.printerLogs.length})</span>
              </button>
            )}
          </div>

          {/* TAB 1: HARDWARE UNITS */}
          {activeTab === 'hardware' && (
            <div className="space-y-2">
              {data.hardwareUnits.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#64748B]">
                  Thiết bị chưa có lịch sử gắn linh kiện nào.
                </p>
              ) : (
                data.hardwareUnits.map((unit) => (
                  <div
                    key={unit.linkId}
                    className={`rounded-lg border p-3 text-xs ${
                      unit.isDetached
                        ? 'border-[#E2E8F0] bg-[#F8FAFC] opacity-75'
                        : 'border-[#CBD5E1] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-[#0F172A]">
                          {unit.hardwareName || 'Linh kiện'}
                        </span>{' '}
                        <span className="font-mono text-[#005A9C]">({unit.code})</span>
                        {unit.hardwareTypeName && (
                          <span className="ml-1.5 rounded bg-[#F1F5F9] px-1.5 py-0.5 text-[10px] text-[#475569]">
                            {unit.hardwareTypeName}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {unit.isDetached ? (
                          <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                            Đã gỡ ({formatDateVi(unit.detachedDate)})
                          </span>
                        ) : (
                          <span className="rounded-full bg-[#DCFCE7] px-2 py-0.5 text-[10px] font-semibold text-[#166534]">
                            Đang gắn
                          </span>
                        )}
                        {unit.warrantyDate && (
                          <StatusBadge
                            group="warranty"
                            status={unit.warrantyStatus}
                            warrantyMonthYear={formatMonthYearVi(unit.warrantyDate)}
                          />
                        )}
                      </div>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#64748B]">
                      <span>Serial: {unit.serialNumber || '—'}</span>
                      <span>Ngày gắn: {formatDateVi(unit.attachedDate)}</span>
                      <span>Ngày mua: {formatDateVi(unit.purchaseDate)}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 2: ASSIGNMENTS */}
          {activeTab === 'assignments' && (
            <div className="space-y-2">
              {data.assignments.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#64748B]">
                  Thiết bị chưa có lịch sử bàn giao (đang nằm trong kho CNTT).
                </p>
              ) : (
                data.assignments.map((asg) => (
                  <div
                    key={asg.id}
                    className={`rounded-lg border p-3 text-xs ${
                      asg.isActive
                        ? 'border-[#BBF7D0] bg-[#F0FDF4]/60'
                        : 'border-[#E2E8F0] bg-white'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        {asg.deptCode ? `${asg.deptCode} — ` : ''}
                        {asg.deptName || '—'}
                      </span>
                      {asg.isActive ? (
                        <StatusBadge group="usage" status="in_use" label="Đang bàn giao" />
                      ) : (
                        <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-[#64748B]">
                          Đã thu hồi / luân chuyển
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        <span className="tabular-nums">Từ ngày: {formatDateVi(asg.startDate)}</span>
                        <span className="tabular-nums">
                          Đến ngày: {asg.endDate ? formatDateVi(asg.endDate) : 'Hiện tại'}
                        </span>
                        {asg.note && <span>Ghi chú: {asg.note}</span>}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <a
                          href={buildApiUrl(`/api/v1/itam/assignments/${asg.id}/reports/handover/pdf`)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded border border-[#BAE6FD] bg-[#F0F9FF] px-2 py-0.5 text-[10px] font-semibold text-[#005A9C] hover:bg-[#E0F2FE]"
                        >
                          <FileText className="h-3 w-3" /> BB Giao PDF
                        </a>
                        {!asg.isActive && (
                          <a
                            href={buildApiUrl(`/api/v1/itam/assignments/${asg.id}/reports/revoke/pdf`)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#475569] hover:bg-[#F1F5F9]"
                          >
                            <FileText className="h-3 w-3" /> BB Thu hồi PDF
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 3: REPAIRS */}
          {activeTab === 'repairs' && (
            <div className="space-y-2">
              {data.repairs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#64748B]">
                  Thiết bị chưa có phiếu sửa chữa nào.
                </p>
              ) : (
                data.repairs.map((rep) => (
                  <div key={rep.id} className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#00548F]">
                        Phiếu #{rep.id} · {rep.hardwareSummary}
                      </span>
                      <StatusBadge group="repair" status={rep.status} />
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#475569]">
                      <span className="tabular-nums">Ngày hỏng: {formatDateVi(rep.brokenDate)}</span>
                      <span className="tabular-nums">
                        Ngày xong: {formatDateVi(rep.repairDate)}
                      </span>
                      {rep.userResolveName && <span>KTV xử lý: {rep.userResolveName}</span>}
                      {rep.estimatedCost !== null && (
                        <span className="tabular-nums font-semibold text-[#0F172A]">
                          Chi phí: {formatCurrencyVnd(rep.estimatedCost)}
                        </span>
                      )}
                    </div>
                    {(rep.damageDescription || rep.note) && (
                      <p className="mt-1 text-[11px] text-[#64748B]">
                        {rep.damageDescription || rep.note}
                      </p>
                    )}
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                      <a
                        href={buildApiUrl(`/api/v1/itam/repairs/${rep.id}/reports/request/pdf`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded bg-[#005A9C] px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-[#004475]"
                      >
                        <FileText className="h-3 w-3" /> Đề nghị SC PDF
                      </a>
                      <a
                        href={buildApiUrl(`/api/v1/itam/repairs/${rep.id}/reports/inspection/pdf`)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded border border-[#CBD5E1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#334155] hover:bg-[#F1F5F9]"
                      >
                        <FileText className="h-3 w-3" /> BB Kiểm tra PDF
                      </a>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: PRINTER LOGS */}
          {activeTab === 'printer' && showPrinterTab && (
            <div className="space-y-2">
              {device.printerProfile && (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#BAE6FD] bg-[#F0F9FF] p-3 text-xs sm:grid-cols-4">
                  <div>
                    <span className="text-[10px] text-[#64748B]">IP Máy in</span>
                    <p className="font-mono font-bold text-[#00548F]">
                      {device.printerProfile.ipAddress || '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#64748B]">Loại hộp mực</span>
                    <p className="font-semibold text-[#0F172A]">
                      {device.printerProfile.cartridgeSupplyName || 'Chưa gắn'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#64748B]">Bơm từ lần thay Drum</span>
                    <p className="font-bold tabular-nums text-[#0F172A]">
                      {device.printerProfile.refillCountSinceNewDrum} lần
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#64748B]">Bơm từ lần thay Mực</span>
                    <p className="font-bold tabular-nums text-[#0F172A]">
                      {device.printerProfile.refillCountSinceNewCartridge} lần
                    </p>
                  </div>
                </div>
              )}

              {data.printerLogs.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#CBD5E1] py-8 text-center text-xs text-[#64748B]">
                  Chưa có nhật ký bơm mực / thay vật tư nào (Module Máy in &amp; Mực triển khai ở Phase 7).
                </p>
              ) : (
                data.printerLogs.map((log) => (
                  <div key={log.id} className="rounded-lg border border-[#E2E8F0] bg-white p-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-[#0F172A]">
                        {formatDateVi(log.serviceDate)} · {log.actionType}
                      </span>
                      {log.isCanceled && (
                        <span className="rounded-full bg-[#FEE2E2] px-2 py-0.5 text-[10px] font-semibold text-[#991B1B]">
                          Đã hủy
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[11px] text-[#475569]">
                      Vật tư: {log.suppliesSummary || '—'}
                      {log.pageCounter !== null ? ` · Page Counter: ${log.pageCounter}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export default Profile360Modal;

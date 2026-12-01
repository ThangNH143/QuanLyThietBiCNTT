/**
 * client/src/features/printer-ink/PrinterInkPage.tsx
 * Main 4-Tab Printer, Ink Warehouse & Refill Management Module (`/printer-ink`):
 *  - Tab 1: Danh sách Máy in & Bơm mực 1-Click
 *  - Tab 2: Nhật ký Dịch vụ & Hủy mềm
 *  - Tab 3: Kho Vật tư Mực (Tô đỏ tồn âm)
 *  - Tab 4: Phiếu nhập kho theo Mã phiếu nhập
 * Reference: docs/UI-DESIGN.md Section 4.4 & docs/PRD.md Section 3.7.
 */

import React, { useState } from 'react';
import { ClipboardList, FilePlus2, Package, Printer } from 'lucide-react';
import { PageHeader } from '../../design-system';
import { PrintersTab } from './PrintersTab';
import { ServiceLogsTab } from './ServiceLogsTab';
import { SuppliesTab } from './SuppliesTab';
import { ReceiptsTab } from './ReceiptsTab';

type PrinterInkTabKey = 'printers' | 'logs' | 'supplies' | 'receipts';

const TABS: ReadonlyArray<{
  key: PrinterInkTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'printers', label: '1. Danh sách Máy in & Bơm mực 1-Click', icon: Printer },
  { key: 'logs', label: '2. Nhật ký Dịch vụ & Hủy mềm', icon: ClipboardList },
  { key: 'supplies', label: '3. Kho Vật tư (Tồn âm)', icon: Package },
  { key: 'receipts', label: '4. Phiếu nhập kho Mực', icon: FilePlus2 }
];

export function PrinterInkPage(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<PrinterInkTabKey>('printers');

  return (
    <div className="space-y-4">
      <PageHeader
        title="Quản lý Máy in, Kho Vật tư Mực & Nhật ký Bơm mực"
        subtitle="Nhận diện tự động máy in (isPrinter = 1), bộ đếm cảnh báo Drum/Hộp mực theo SystemSettings, sổ cái tồn kho cho phép tồn âm & chống bấm đúp Idempotency-Key"
      />

      <div
        role="tablist"
        aria-label="Các phân hệ Quản lý Máy in & Vật tư Mực"
        className="bvlk-card flex flex-wrap items-center gap-1.5 p-2"
      >
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = tab.key === activeTab;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              data-testid={`printer-ink-tab-${tab.key}`}
              aria-selected={isActive}
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-lg px-3.5 text-xs font-bold transition ${
                isActive
                  ? 'bg-[#005A9C] text-white shadow-xs'
                  : 'text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'printers' && <PrintersTab />}
      {activeTab === 'logs' && <ServiceLogsTab />}
      {activeTab === 'supplies' && <SuppliesTab />}
      {activeTab === 'receipts' && <ReceiptsTab />}
    </div>
  );
}

export default PrinterInkPage;

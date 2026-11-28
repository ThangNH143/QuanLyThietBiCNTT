/**
 * client/src/features/hardware/HardwarePage.tsx
 * 4-Tab Hardware Hub (`/hardware`):
 *  - Tab 1: Cá thể linh kiện (`HardwareUnits`)
 *  - Tab 2: Mẫu phần cứng (`Hardwares`)
 *  - Tab 3: Loại phần cứng (`HardwareTypes`)
 *  - Tab 4: Gán / Gỡ linh kiện (`Devices_HardwareUnits`)
 * Reference: docs/PRD.md Section 3.4 & docs/UI-DESIGN.md Section 4.4.
 */

import React, { useState } from 'react';
import { Cpu, Layers, Link2, Package } from 'lucide-react';
import { PageHeader } from '../../design-system';
import { HardwareUnitsTab } from './HardwareUnitsTab';
import { HardwaresTab } from './HardwaresTab';
import { HardwareTypesTab } from './HardwareTypesTab';
import { DeviceHardwareTab } from './DeviceHardwareTab';

type HardwareTabKey = 'units' | 'models' | 'types' | 'assign';

const TABS: readonly {
  key: HardwareTabKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { key: 'units', label: 'Cá thể linh kiện', icon: Cpu },
  { key: 'models', label: 'Mẫu phần cứng', icon: Package },
  { key: 'types', label: 'Loại phần cứng', icon: Layers },
  { key: 'assign', label: 'Gán / Gỡ linh kiện', icon: Link2 }
];

export function HardwarePage(): React.ReactElement {
  const [activeTab, setActiveTab] = useState<HardwareTabKey>('units');

  return (
    <div className="space-y-4">
      <PageHeader
        title="Cụm Quản lý Linh kiện & Phần cứng"
        subtitle="Quản lý tập trung Cá thể linh kiện, Mẫu phần cứng, Loại phần cứng và Lịch sử Gán/Gỡ theo thuật toán diff"
      />

      <div className="flex flex-wrap items-center gap-1 border-b border-[#E2E8F0]">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-xs font-semibold transition-colors ${
                isActive
                  ? 'border-[#005A9C] text-[#00548F]'
                  : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {activeTab === 'units' && <HardwareUnitsTab />}
      {activeTab === 'models' && <HardwaresTab />}
      {activeTab === 'types' && <HardwareTypesTab />}
      {activeTab === 'assign' && <DeviceHardwareTab />}
    </div>
  );
}

export default HardwarePage;

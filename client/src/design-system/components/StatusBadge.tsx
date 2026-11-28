/**
 * client/src/design-system/components/StatusBadge.tsx
 * Pastel Pill Status Badges with WCAG AA >= 4.5:1 contrast for BVĐKKV Long Khánh UI Kit.
 * Reference: docs/UI-DESIGN.md Section 1.2 & Section 3.
 *
 * Covers:
 *  - Device usageStatus: `in_use`, `in_stock`, `under_repair`, `inactive`
 *  - Warranty status: `valid` (`Còn BH (MM/yyyy)`), `expiring` (`Sắp hết BH`), `expired` (`Hết bảo hành`), `none`
 *  - Repair ticket status: `opened`, `in-progress`, `completed`, `canceled`
 *  - Printer ink & maintenance alerts: `negative_stock`, `replace_cartridge`, `low_stock`, `check_drum`, `normal`
 */

import React from 'react';

export type BadgeGroup = 'usage' | 'warranty' | 'repair' | 'ink' | 'role' | 'custom';

export type UsageStatusValue = 'in_use' | 'in_stock' | 'under_repair' | 'inactive';
export type WarrantyStatusValue = 'valid' | 'expiring' | 'expired' | 'none';
export type RepairStatusValue = 'opened' | 'in-progress' | 'completed' | 'canceled';
export type InkAlertValue =
  | 'negative_stock'
  | 'replace_cartridge'
  | 'low_stock'
  | 'check_drum'
  | 'normal';
export type RoleBadgeValue = 'admin' | 'technician' | 'viewer';

export interface StatusBadgeProps {
  group?: BadgeGroup;
  status:
    | UsageStatusValue
    | WarrantyStatusValue
    | RepairStatusValue
    | InkAlertValue
    | RoleBadgeValue
    | (string & {});
  /** Optional custom label or formatted `MM/yyyy` suffix for `valid` warranty status. */
  label?: string;
  warrantyMonthYear?: string;
  className?: string;
}

interface PillStyle {
  defaultLabel: string;
  bg: string;
  text: string;
  border: string;
  dotColor: string;
  bold?: boolean;
}

const USAGE_STYLES: Record<UsageStatusValue, PillStyle> = {
  in_use: {
    defaultLabel: 'Đang sử dụng',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#BBF7D0',
    dotColor: '#16A34A'
  },
  in_stock: {
    defaultLabel: 'Trong kho',
    bg: '#F1F5F9',
    text: '#475569',
    border: '#CBD5E1',
    dotColor: '#64748B'
  },
  under_repair: {
    defaultLabel: 'Đang sửa chữa',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    dotColor: '#D97706'
  },
  inactive: {
    defaultLabel: 'Tạm ngưng',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FECACA',
    dotColor: '#DC2626'
  }
};

const WARRANTY_STYLES: Record<WarrantyStatusValue, PillStyle> = {
  valid: {
    defaultLabel: 'Còn BH',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#BBF7D0',
    dotColor: '#16A34A'
  },
  expiring: {
    defaultLabel: 'Sắp hết BH',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    dotColor: '#D97706'
  },
  expired: {
    defaultLabel: 'Hết bảo hành',
    bg: '#F1F5F9',
    text: '#64748B',
    border: '#CBD5E1',
    dotColor: '#94A3B8'
  },
  none: {
    defaultLabel: 'Không có BH',
    bg: '#F8FAFC',
    text: '#64748B',
    border: '#E2E8F0',
    dotColor: '#CBD5E1'
  }
};

const REPAIR_STYLES: Record<RepairStatusValue, PillStyle> = {
  opened: {
    defaultLabel: 'Mới tiếp nhận',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    dotColor: '#D97706'
  },
  'in-progress': {
    defaultLabel: 'Đang xử lý',
    bg: '#E0F2FE',
    text: '#075985',
    border: '#BAE6FD',
    dotColor: '#0284C7'
  },
  completed: {
    defaultLabel: 'Hoàn tất',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#BBF7D0',
    dotColor: '#16A34A'
  },
  canceled: {
    defaultLabel: 'Đã hủy',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FECACA',
    dotColor: '#DC2626'
  }
};

const INK_STYLES: Record<InkAlertValue, PillStyle> = {
  negative_stock: {
    defaultLabel: '⚠️ Tồn âm',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FECACA',
    dotColor: '#DC2626',
    bold: true
  },
  replace_cartridge: {
    defaultLabel: '🚨 Thay Hộp mực',
    bg: '#FEE2E2',
    text: '#991B1B',
    border: '#FECACA',
    dotColor: '#DC2626',
    bold: true
  },
  low_stock: {
    defaultLabel: '⚠️ Sắp hết',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    dotColor: '#D97706'
  },
  check_drum: {
    defaultLabel: '⚠️ Kiểm tra Drum',
    bg: '#FEF3C7',
    text: '#92400E',
    border: '#FDE68A',
    dotColor: '#D97706'
  },
  normal: {
    defaultLabel: 'Ổn định',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#BBF7D0',
    dotColor: '#16A34A'
  }
};

const ROLE_STYLES: Record<RoleBadgeValue, PillStyle> = {
  admin: {
    defaultLabel: 'Quản trị viên (Admin)',
    bg: '#E0F2FE',
    text: '#075985',
    border: '#BAE6FD',
    dotColor: '#005A9C',
    bold: true
  },
  technician: {
    defaultLabel: 'Kỹ thuật viên CNTT',
    bg: '#DCFCE7',
    text: '#166534',
    border: '#BBF7D0',
    dotColor: '#0B8A5C'
  },
  viewer: {
    defaultLabel: 'Tra cứu / Xem báo cáo',
    bg: '#F1F5F9',
    text: '#475569',
    border: '#CBD5E1',
    dotColor: '#64748B'
  }
};

function resolvePillStyle(group: BadgeGroup | undefined, status: string): PillStyle {
  if (group === 'usage' && status in USAGE_STYLES) {
    return USAGE_STYLES[status as UsageStatusValue];
  }
  if (group === 'warranty' && status in WARRANTY_STYLES) {
    return WARRANTY_STYLES[status as WarrantyStatusValue];
  }
  if (group === 'repair' && status in REPAIR_STYLES) {
    return REPAIR_STYLES[status as RepairStatusValue];
  }
  if (group === 'ink' && status in INK_STYLES) {
    return INK_STYLES[status as InkAlertValue];
  }
  if (group === 'role' && status in ROLE_STYLES) {
    return ROLE_STYLES[status as RoleBadgeValue];
  }

  // Auto-detect when group is omitted
  if (status in USAGE_STYLES) return USAGE_STYLES[status as UsageStatusValue];
  if (status in WARRANTY_STYLES) return WARRANTY_STYLES[status as WarrantyStatusValue];
  if (status in REPAIR_STYLES) return REPAIR_STYLES[status as RepairStatusValue];
  if (status in INK_STYLES) return INK_STYLES[status as InkAlertValue];
  if (status in ROLE_STYLES) return ROLE_STYLES[status as RoleBadgeValue];

  return {
    defaultLabel: status,
    bg: '#F1F5F9',
    text: '#475569',
    border: '#CBD5E1',
    dotColor: '#64748B'
  };
}

export function StatusBadge({
  group,
  status,
  label,
  warrantyMonthYear,
  className = ''
}: StatusBadgeProps): React.ReactElement {
  const pill = resolvePillStyle(group, status);

  let displayText = label ?? pill.defaultLabel;
  if (!label && status === 'valid' && warrantyMonthYear) {
    displayText = `Còn BH (${warrantyMonthYear})`;
  }

  return (
    <span
      style={{
        backgroundColor: pill.bg,
        color: pill.text,
        borderColor: pill.border
      }}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs whitespace-nowrap tabular-nums ${
        pill.bold ? 'font-bold' : 'font-semibold'
      } ${className}`}
    >
      <span
        aria-hidden="true"
        style={{ backgroundColor: pill.dotColor }}
        className="h-1.5 w-1.5 shrink-0 rounded-full"
      />
      <span>{displayText}</span>
    </span>
  );
}

export default StatusBadge;

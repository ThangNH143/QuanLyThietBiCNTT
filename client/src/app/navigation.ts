/**
 * client/src/app/navigation.ts
 * Declarative Sidebar Navigation Configuration for QuanLyThietBiCNTT v3.0.
 * Matches 100% with the wireframe in docs/UI-DESIGN.md Section 2.
 */

import {
  Activity,
  ArrowLeftRight,
  BarChart3,
  BookOpen,
  Building2,
  Cpu,
  FileSpreadsheet,
  FileText,
  History,
  Layers,
  Monitor,
  Printer,
  Settings,
  Users,
  Wrench
} from 'lucide-react';
import type { NavGroupConfig } from '../design-system/layout/Sidebar';

export const HOSPITAL_NAVIGATION: readonly NavGroupConfig[] = [
  {
    id: 'overview-reports',
    label: 'Tổng quan & Báo cáo',
    icon: BarChart3,
    defaultOpen: true,
    items: [
      {
        id: 'dashboard-kpi',
        label: 'Tổng quan KPI',
        href: '/',
        icon: Activity,
        badge: '410'
      },
      {
        id: 'report-device-usage',
        label: 'BC Sử dụng Thiết bị',
        href: '/reports/device-usage',
        icon: FileSpreadsheet
      },
      {
        id: 'report-repairs',
        label: 'BC Sửa chữa',
        href: '/reports/repairs',
        icon: FileText
      },
      {
        id: 'report-printer-ink',
        label: 'BC Máy in & Mực',
        href: '/reports/printer-ink',
        icon: Printer
      }
    ]
  },
  {
    id: 'asset-management',
    label: 'Quản lý Tài sản',
    icon: Monitor,
    defaultOpen: true,
    items: [
      {
        id: 'devices-list',
        label: 'Danh sách Thiết bị',
        href: '/devices',
        icon: Monitor,
        badge: '410'
      },
      {
        id: 'hardware-hub',
        label: 'Cụm Linh kiện',
        href: '/hardware',
        icon: Cpu,
        badge: '2.154'
      }
    ]
  },
  {
    id: 'operations-maintenance',
    label: 'Vận hành & Bảo trì',
    icon: ArrowLeftRight,
    defaultOpen: true,
    items: [
      {
        id: 'assignments',
        label: 'Bàn giao & Chuyển',
        href: '/assignments',
        icon: ArrowLeftRight
      },
      {
        id: 'repairs',
        label: 'Sửa chữa & PDF',
        href: '/repairs',
        icon: Wrench
      }
    ]
  },
  {
    id: 'printer-ink-group',
    label: 'Máy in & Kho mực',
    icon: Printer,
    defaultOpen: true,
    items: [
      {
        id: 'printer-ink',
        label: 'Máy in & Bơm mực',
        href: '/printer-ink',
        icon: Printer
      }
    ]
  },
  {
    id: 'master-data',
    label: 'Danh mục',
    icon: BookOpen,
    defaultOpen: true,
    items: [
      {
        id: 'departments',
        label: 'Khoa / Phòng & Nhân sự',
        href: '/departments',
        icon: Building2,
        badge: '41'
      },
      {
        id: 'device-types',
        label: 'Loại thiết bị',
        href: '/device-types',
        icon: Layers,
        badge: '6'
      }
    ]
  },
  {
    id: 'admin-group',
    label: 'Quản trị',
    icon: Settings,
    allowedRoles: ['admin'],
    defaultOpen: true,
    items: [
      {
        id: 'admin-accounts',
        label: 'Tài khoản',
        href: '/admin/accounts',
        icon: Users,
        allowedRoles: ['admin']
      },
      {
        id: 'admin-settings',
        label: 'Cấu hình Hệ thống',
        href: '/admin/settings',
        icon: Settings,
        allowedRoles: ['admin']
      },
      {
        id: 'admin-audit-logs',
        label: 'Nhật ký Hệ thống',
        href: '/admin/audit-logs',
        icon: History,
        allowedRoles: ['admin']
      }
    ]
  }
];

export default HOSPITAL_NAVIGATION;

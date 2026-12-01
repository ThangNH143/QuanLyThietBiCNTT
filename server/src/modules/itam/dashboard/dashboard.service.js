/**
 * server/src/modules/itam/dashboard/dashboard.service.js
 * ITAM Dashboard Summary & Multi-Dimensional Reports Service (`dbo.sp_Dashboard_*`, `dbo.sp_Reports_*`).
 * Reference: docs/API-CONTRACTS.md Section 3.1, docs/PRD.md Section 3.2,
 *            db/sql/procedures/06_sp_auth_audit_dash.sql.
 */

import { poolPromise as defaultPoolPromise, sql as defaultSql } from '../../../config/db.js';

/**
 * Executes `dbo.sp_Dashboard_GetSummary` (4 recordsets):
 *  - recordsets[0][0]: `kpi` (5 top KPI cards + inactiveDevices + monthlyRefills)
 *  - recordsets[1]: `devicesByType`
 *  - recordsets[2]: `pendingRepairs`
 *  - recordsets[3]: `printerWarnings`
 */
export async function getDashboardSummary(options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const result = await pool.request().execute('dbo.sp_Dashboard_GetSummary');
  const recordsets = result?.recordsets || [];

  const rawKpi = recordsets[0]?.[0] || {};
  const kpi = {
    totalDevices: Number(rawKpi.totalDevices ?? 0),
    assignedDevices: Number(rawKpi.assignedDevices ?? 0),
    availableDevices: Number(rawKpi.availableDevices ?? 0),
    activeRepairs: Number(rawKpi.activeRepairs ?? 0),
    underRepairDevices: Number(rawKpi.underRepairDevices ?? 0),
    inactiveDevices: Number(rawKpi.inactiveDevices ?? 0),
    monthlyRefills: Number(rawKpi.monthlyRefills ?? 0),
    expiringWarranties: Number(rawKpi.expiringWarranties ?? 0),
    expiredWarranties: Number(rawKpi.expiredWarranties ?? 0)
  };

  const devicesByType = (recordsets[1] || []).map((row) => ({
    deviceTypeId: row.deviceTypeId,
    deviceTypeCode: row.deviceTypeCode,
    deviceTypeName: row.deviceTypeName,
    isPrinter: Boolean(row.isPrinter),
    totalActive: Number(row.totalActive ?? 0),
    inUseCount: Number(row.inUseCount ?? 0),
    inStockCount: Number(row.inStockCount ?? 0),
    underRepairCount: Number(row.underRepairCount ?? 0),
    inactiveCount: Number(row.inactiveCount ?? 0)
  }));

  const pendingRepairs = recordsets[2] || [];
  const printerWarnings = recordsets[3] || [];

  return {
    kpi,
    devicesByType,
    pendingRepairs,
    printerWarnings
  };
}

/**
 * Executes `dbo.sp_Reports_DeviceUsage` (3 recordsets):
 *  - recordsets[0]: `summaryByDeptAndType` (Department x DeviceType matrix)
 *  - recordsets[1]: `items` (up to 5000 rows)
 *  - recordsets[2][0]: `{ totalItems, returnedItems, truncated }`
 */
export async function getDeviceUsageReport(filters = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pDeptId', sqlLib.Int, filters.deptId ?? null)
    .input('pDeviceTypeId', sqlLib.Int, filters.deviceTypeId ?? null)
    .input('pUsageStatus', sqlLib.VarChar(20), filters.usageStatus ?? null)
    .input('pStartDate', sqlLib.Date, filters.startDate ? new Date(`${filters.startDate}T00:00:00Z`) : null)
    .input('pEndDate', sqlLib.Date, filters.endDate ? new Date(`${filters.endDate}T00:00:00Z`) : null)
    .input('pMaxRows', sqlLib.Int, 5000)
    .execute('dbo.sp_Reports_DeviceUsage');

  const recordsets = result?.recordsets || [];
  const summaryByDeptAndType = (recordsets[0] || []).map((row) => ({
    deptId: Number(row.deptId ?? 0),
    deptCode: row.deptCode,
    deptName: row.deptName,
    deviceTypeId: row.deviceTypeId,
    deviceTypeCode: row.deviceTypeCode,
    deviceTypeName: row.deviceTypeName,
    isPrinter: Boolean(row.isPrinter),
    totalCount: Number(row.totalCount ?? 0),
    inUseCount: Number(row.inUseCount ?? 0),
    inStockCount: Number(row.inStockCount ?? 0),
    underRepairCount: Number(row.underRepairCount ?? 0),
    inactiveCount: Number(row.inactiveCount ?? 0)
  }));

  const items = recordsets[1] || [];
  const rawMeta = recordsets[2]?.[0] || {};
  const meta = {
    totalItems: Number(rawMeta.totalItems ?? items.length),
    returnedItems: Number(rawMeta.returnedItems ?? items.length),
    truncated: Boolean(rawMeta.truncated),
    filters
  };

  return {
    data: {
      summaryByDeptAndType,
      items
    },
    meta
  };
}

/**
 * Executes `dbo.sp_Reports_RepairSummary` (5 recordsets):
 *  - recordsets[0][0]: `kpi` ({ totalTickets, completedTickets, openTickets, canceledTickets, totalHours, totalEstimatedCost })
 *  - recordsets[1]: `summaryByType`
 *  - recordsets[2]: `summaryByDept`
 *  - recordsets[3]: `items` (up to 5000 rows)
 *  - recordsets[4][0]: `{ totalItems, returnedItems, truncated }`
 */
export async function getRepairSummaryReport(filters = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pStartDate', sqlLib.Date, filters.startDate ? new Date(`${filters.startDate}T00:00:00Z`) : null)
    .input('pEndDate', sqlLib.Date, filters.endDate ? new Date(`${filters.endDate}T00:00:00Z`) : null)
    .input('pDeviceTypeId', sqlLib.Int, filters.deviceTypeId ?? null)
    .input('pDeptId', sqlLib.Int, filters.deptId ?? null)
    .input('pStatus', sqlLib.VarChar(20), filters.status ?? null)
    .input('pTechnicianId', sqlLib.Int, filters.technicianId ?? null)
    .input('pMaxRows', sqlLib.Int, 5000)
    .execute('dbo.sp_Reports_RepairSummary');

  const recordsets = result?.recordsets || [];
  const rawKpi = recordsets[0]?.[0] || {};
  const kpi = {
    totalTickets: Number(rawKpi.totalTickets ?? 0),
    completedTickets: Number(rawKpi.completedTickets ?? 0),
    openTickets: Number(rawKpi.openTickets ?? 0),
    canceledTickets: Number(rawKpi.canceledTickets ?? 0),
    totalHours: Number(rawKpi.totalHours ?? 0),
    totalEstimatedCost: Number(rawKpi.totalEstimatedCost ?? 0)
  };

  const summaryByType = (recordsets[1] || []).map((row) => ({
    ...row,
    totalTickets: Number(row.totalTickets ?? 0),
    completedTickets: Number(row.completedTickets ?? 0),
    openTickets: Number(row.openTickets ?? 0),
    totalHours: Number(row.totalHours ?? 0),
    totalEstimatedCost: Number(row.totalEstimatedCost ?? 0)
  }));

  const summaryByDept = (recordsets[2] || []).map((row) => ({
    ...row,
    totalTickets: Number(row.totalTickets ?? 0),
    completedTickets: Number(row.completedTickets ?? 0),
    openTickets: Number(row.openTickets ?? 0),
    totalHours: Number(row.totalHours ?? 0),
    totalEstimatedCost: Number(row.totalEstimatedCost ?? 0)
  }));

  const items = recordsets[3] || [];
  const rawMeta = recordsets[4]?.[0] || {};
  const meta = {
    totalItems: Number(rawMeta.totalItems ?? items.length),
    returnedItems: Number(rawMeta.returnedItems ?? items.length),
    truncated: Boolean(rawMeta.truncated),
    filters
  };

  return {
    data: {
      kpi,
      summaryByType,
      summaryByDept,
      items
    },
    meta
  };
}

/**
 * Executes `dbo.sp_Reports_PrinterInk` (5 recordsets):
 *  - recordsets[0][0]: `kpi` ({ totalServices, refillCount, replaceDrumCount, replaceCartridgeCount, totalSuppliesConsumed, negativeStockSuppliesCount })
 *  - recordsets[1]: `summaryByDept`
 *  - recordsets[2]: `summaryBySupply`
 *  - recordsets[3]: `items` (up to 5000 rows)
 *  - recordsets[4][0]: `{ totalItems, returnedItems, truncated }`
 */
export async function getPrinterInkReport(filters = {}, options = {}) {
  const pool = await (options.pool || defaultPoolPromise);
  const sqlLib = options.sql || defaultSql;

  const result = await pool
    .request()
    .input('pStartDate', sqlLib.Date, filters.startDate ? new Date(`${filters.startDate}T00:00:00Z`) : null)
    .input('pEndDate', sqlLib.Date, filters.endDate ? new Date(`${filters.endDate}T00:00:00Z`) : null)
    .input('pDeptId', sqlLib.Int, filters.deptId ?? null)
    .input('pSupplyType', sqlLib.VarChar(30), filters.supplyType ?? null)
    .input('pMaxRows', sqlLib.Int, 5000)
    .execute('dbo.sp_Reports_PrinterInk');

  const recordsets = result?.recordsets || [];
  const rawKpi = recordsets[0]?.[0] || {};
  const kpi = {
    totalServices: Number(rawKpi.totalServices ?? 0),
    refillCount: Number(rawKpi.refillCount ?? 0),
    replaceDrumCount: Number(rawKpi.replaceDrumCount ?? 0),
    replaceCartridgeCount: Number(rawKpi.replaceCartridgeCount ?? 0),
    totalSuppliesConsumed: Number(rawKpi.totalSuppliesConsumed ?? 0),
    negativeStockSuppliesCount: Number(rawKpi.negativeStockSuppliesCount ?? 0)
  };

  const summaryByDept = (recordsets[1] || []).map((row) => ({
    deptId: row.deptId,
    deptCode: row.deptCode,
    deptName: row.deptName,
    totalServices: Number(row.totalServices ?? 0),
    refillCount: Number(row.refillCount ?? 0),
    replaceDrumCount: Number(row.replaceDrumCount ?? 0),
    replaceCartridgeCount: Number(row.replaceCartridgeCount ?? 0),
    totalSuppliesConsumed: Number(row.totalSuppliesConsumed ?? 0)
  }));

  const summaryBySupply = (recordsets[2] || []).map((row) => ({
    supplyId: row.supplyId,
    supplyCode: row.supplyCode,
    supplyName: row.supplyName,
    supplyType: row.supplyType,
    unit: row.unit,
    totalConsumed: Number(row.totalConsumed ?? 0),
    serviceCount: Number(row.serviceCount ?? 0),
    currentStock: Number(row.currentStock ?? 0),
    minStockThreshold: Number(row.minStockThreshold ?? 2)
  }));

  const items = (recordsets[3] || []).map((row) => ({
    logId: row.logId,
    serviceDate: row.serviceDate,
    deviceId: row.deviceId,
    deviceCode: row.deviceCode,
    deviceName: row.deviceName,
    deptId: row.deptId,
    deptCode: row.deptCode,
    deptName: row.deptName,
    actionType: row.actionType,
    pageCounter:
      row.pageCounter !== null && row.pageCounter !== undefined ? Number(row.pageCounter) : null,
    senderName: row.senderName ?? null,
    technicianId: row.technicianId ?? null,
    technicianName: row.technicianName ?? null,
    itemsSummary: row.itemsSummary || 'Không tiêu hao vật tư',
    totalSuppliesConsumed: Number(row.totalSuppliesConsumed ?? 0),
    note: row.note ?? null
  }));

  const rawMeta = recordsets[4]?.[0] || {};
  const meta = {
    totalItems: Number(rawMeta.totalItems ?? items.length),
    returnedItems: Number(rawMeta.returnedItems ?? items.length),
    truncated: Boolean(rawMeta.truncated),
    filters
  };

  return {
    data: {
      kpi,
      summaryByDept,
      summaryBySupply,
      items
    },
    meta
  };
}

export default {
  getDashboardSummary,
  getDeviceUsageReport,
  getRepairSummaryReport,
  getPrinterInkReport
};

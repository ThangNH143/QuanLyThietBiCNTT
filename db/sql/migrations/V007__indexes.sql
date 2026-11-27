/*
  V007__indexes.sql
  Task T1.7 (DATA-SCHEMA.md Section 3):
  Idempotent creation of Non-Clustered Indexes on Foreign Keys, status, date,
  and Core Platform multi-app columns (including AuditLogs(appCode, createdAt DESC)).
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. Devices
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Devices') AND name = N'IX_Devices_DeviceTypeId')
    CREATE NONCLUSTERED INDEX IX_Devices_DeviceTypeId
        ON dbo.Devices(deviceTypeId, isInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Devices') AND name = N'IX_Devices_WarrantyDate')
    CREATE NONCLUSTERED INDEX IX_Devices_WarrantyDate
        ON dbo.Devices(isInactive, warrantyDate)
        WHERE warrantyDate IS NOT NULL;
GO

-- 2. Hardwares & HardwareUnits
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Hardwares') AND name = N'IX_Hardwares_HardwareTypeId')
    CREATE NONCLUSTERED INDEX IX_Hardwares_HardwareTypeId
        ON dbo.Hardwares(hardwareTypeId, isInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.HardwareUnits') AND name = N'IX_HardwareUnits_HardwareId')
    CREATE NONCLUSTERED INDEX IX_HardwareUnits_HardwareId
        ON dbo.HardwareUnits(hardwareId, isInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.HardwareUnits') AND name = N'IX_HardwareUnits_WarrantyDate')
    CREATE NONCLUSTERED INDEX IX_HardwareUnits_WarrantyDate
        ON dbo.HardwareUnits(warrantyDate)
        WHERE warrantyDate IS NOT NULL;
GO

-- 3. Devices_HardwareUnits
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Devices_HardwareUnits') AND name = N'IX_Devices_HardwareUnits_DeviceId')
    CREATE NONCLUSTERED INDEX IX_Devices_HardwareUnits_DeviceId
        ON dbo.Devices_HardwareUnits(deviceId, isInactive)
        INCLUDE (hardwareUnitId, attachedDate, detachedDate);
GO

-- 4. DeviceAssignments
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.DeviceAssignments') AND name = N'IX_DeviceAssignments_DeviceId_Dates')
    CREATE NONCLUSTERED INDEX IX_DeviceAssignments_DeviceId_Dates
        ON dbo.DeviceAssignments(deviceId, startDate DESC, endDate)
        INCLUDE (deptId, isInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.DeviceAssignments') AND name = N'IX_DeviceAssignments_DeptId_Active')
    CREATE NONCLUSTERED INDEX IX_DeviceAssignments_DeptId_Active
        ON dbo.DeviceAssignments(deptId, isInactive, endDate)
        INCLUDE (deviceId, startDate);
GO

-- 5. Repairs & RepairHardwareUnits
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Repairs') AND name = N'IX_Repairs_DeviceId_Status')
    CREATE NONCLUSTERED INDEX IX_Repairs_DeviceId_Status
        ON dbo.Repairs(deviceId, status, isInactive)
        INCLUDE (brokenDate, repairDate);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Repairs') AND name = N'IX_Repairs_BrokenDate')
    CREATE NONCLUSTERED INDEX IX_Repairs_BrokenDate
        ON dbo.Repairs(brokenDate DESC)
        INCLUDE (deviceId, status, isInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Repairs') AND name = N'IX_Repairs_UserResolveId')
    CREATE NONCLUSTERED INDEX IX_Repairs_UserResolveId
        ON dbo.Repairs(userResolveId)
        WHERE userResolveId IS NOT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.RepairHardwareUnits') AND name = N'IX_RepairHardwareUnits_HardwareUnitId')
    CREATE NONCLUSTERED INDEX IX_RepairHardwareUnits_HardwareUnitId
        ON dbo.RepairHardwareUnits(hardwareUnitId)
        INCLUDE (repairId);
GO

-- 6. Core Platform: Users, Sessions, AuditLogs, SystemSettings
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Users') AND name = N'IX_Users_DeptId')
    CREATE NONCLUSTERED INDEX IX_Users_DeptId
        ON dbo.Users(deptId, IsInactive);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Sessions') AND name = N'IX_Sessions_Expire')
    CREATE NONCLUSTERED INDEX IX_Sessions_Expire
        ON dbo.Sessions(expire);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.AuditLogs') AND name = N'IX_AuditLogs_AppCode_CreatedAt')
    CREATE NONCLUSTERED INDEX IX_AuditLogs_AppCode_CreatedAt
        ON dbo.AuditLogs(appCode, createdAt DESC)
        INCLUDE (accountId, action, entityType);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.AuditLogs') AND name = N'IX_AuditLogs_Entity')
    CREATE NONCLUSTERED INDEX IX_AuditLogs_Entity
        ON dbo.AuditLogs(entityType, entityId, createdAt DESC);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.SystemSettings') AND name = N'IX_SystemSettings_AppCode')
    CREATE NONCLUSTERED INDEX IX_SystemSettings_AppCode
        ON dbo.SystemSettings(appCode, groupName);
GO

-- 7. Printer & Ink tables
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterStockReceipts') AND name = N'IX_PrinterStockReceipts_Date')
    CREATE NONCLUSTERED INDEX IX_PrinterStockReceipts_Date
        ON dbo.PrinterStockReceipts(receiptDate DESC, isCanceled);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterStockReceiptItems') AND name = N'IX_PrinterStockReceiptItems_ReceiptId')
    CREATE NONCLUSTERED INDEX IX_PrinterStockReceiptItems_ReceiptId
        ON dbo.PrinterStockReceiptItems(receiptId)
        INCLUDE (supplyId, quantity);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterStockMovements') AND name = N'IX_PrinterStockMovements_SupplyId_CreatedAt')
    CREATE NONCLUSTERED INDEX IX_PrinterStockMovements_SupplyId_CreatedAt
        ON dbo.PrinterStockMovements(supplyId, createdAt DESC)
        INCLUDE (movementType, quantityDelta, refType, refId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterServiceLogs') AND name = N'IX_PrinterServiceLogs_DeviceId_Date')
    CREATE NONCLUSTERED INDEX IX_PrinterServiceLogs_DeviceId_Date
        ON dbo.PrinterServiceLogs(deviceId, serviceDate DESC)
        INCLUDE (actionType, isCanceled, deptId);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterServiceLogs') AND name = N'IX_PrinterServiceLogs_DeptId_Date')
    CREATE NONCLUSTERED INDEX IX_PrinterServiceLogs_DeptId_Date
        ON dbo.PrinterServiceLogs(deptId, serviceDate DESC)
        INCLUDE (deviceId, actionType, isCanceled);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.PrinterServiceLogItems') AND name = N'IX_PrinterServiceLogItems_ServiceLogId')
    CREATE NONCLUSTERED INDEX IX_PrinterServiceLogItems_ServiceLogId
        ON dbo.PrinterServiceLogItems(serviceLogId)
        INCLUDE (supplyId, quantity);
GO

/*
  V004__hardware_history_and_repair_units.sql
  Task T1.4 (DATA-SCHEMA.md 2.2 #13 & 2.3 #16):
  - Devices_HardwareUnits:
    + Add attachedDate DATETIME NULL, detachedDate DATETIME NULL
    + Dynamically DROP UQ on hardwareUnitId (UQ_Devices_Hardware_Unit)
    + Create Filtered Unique Index UX_Devices_HardwareUnits_ActiveUnit (hardwareUnitId) WHERE isInactive = 0
  - RepairHardwareUnits:
    + Create table (no ON DELETE CASCADE, UQ_RepairHardwareUnits_Pair)
    + Idempotently backfill existing Repairs.hardwareUnitId rows if any
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. dbo.Devices_HardwareUnits history columns
IF COL_LENGTH(N'dbo.Devices_HardwareUnits', N'attachedDate') IS NULL
BEGIN
    ALTER TABLE dbo.Devices_HardwareUnits
        ADD attachedDate DATETIME NULL;
END
GO

IF COL_LENGTH(N'dbo.Devices_HardwareUnits', N'detachedDate') IS NULL
BEGIN
    ALTER TABLE dbo.Devices_HardwareUnits
        ADD detachedDate DATETIME NULL;
END
GO

-- Dynamically drop legacy UQ constraint on hardwareUnitId (e.g., UQ_Devices_Hardware_Unit)
DECLARE @dhUqName SYSNAME;
SELECT TOP 1 @dhUqName = kc.name
FROM sys.key_constraints kc
JOIN sys.index_columns ic
    ON kc.parent_object_id = ic.object_id
   AND kc.unique_index_id = ic.index_id
JOIN sys.columns c
    ON ic.object_id = c.object_id
   AND ic.column_id = c.column_id
WHERE kc.parent_object_id = OBJECT_ID(N'dbo.Devices_HardwareUnits')
  AND kc.type = 'UQ'
  AND c.name = N'hardwareUnitId';

IF @dhUqName IS NOT NULL
BEGIN
    DECLARE @dropDhUqSql NVARCHAR(300) =
        N'ALTER TABLE dbo.Devices_HardwareUnits DROP CONSTRAINT ' + QUOTENAME(@dhUqName) + N';';
    EXEC sp_executesql @dropDhUqSql;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Devices_HardwareUnits')
      AND name = N'UX_Devices_HardwareUnits_ActiveUnit'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_Devices_HardwareUnits_ActiveUnit
        ON dbo.Devices_HardwareUnits(hardwareUnitId)
        WHERE isInactive = 0;
END
GO

-- 2. dbo.RepairHardwareUnits (DATA-SCHEMA.md 2.3 #16, zero ON DELETE CASCADE)
IF OBJECT_ID(N'dbo.RepairHardwareUnits', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.RepairHardwareUnits (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_RepairHardwareUnits PRIMARY KEY,
        repairId INT NOT NULL
            CONSTRAINT FK_RepairHardwareUnits_Repairs FOREIGN KEY REFERENCES dbo.Repairs(id),
        hardwareUnitId INT NOT NULL
            CONSTRAINT FK_RepairHardwareUnits_HardwareUnits FOREIGN KEY REFERENCES dbo.HardwareUnits(id),
        CONSTRAINT UQ_RepairHardwareUnits_Pair UNIQUE (repairId, hardwareUnitId)
    );
END
GO

-- Idempotent backfill from Repairs.hardwareUnitId (0 rows currently on DEV; safe on Prod)
INSERT INTO dbo.RepairHardwareUnits (repairId, hardwareUnitId)
SELECT r.id, r.hardwareUnitId
FROM dbo.Repairs r
WHERE r.hardwareUnitId IS NOT NULL
  AND NOT EXISTS (
      SELECT 1
      FROM dbo.RepairHardwareUnits rhu
      WHERE rhu.repairId = r.id
        AND rhu.hardwareUnitId = r.hardwareUnitId
  );
GO

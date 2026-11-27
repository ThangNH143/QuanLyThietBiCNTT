/*
  V003__devicetypes_devices_hardwareunits.sql
  Task T1.3 (DATA-SCHEMA.md 2.2 #8, #11, #12):
  - DeviceTypes: add isPrinter BIT NOT NULL DEFAULT(0), set 1 for code = 'IN'
  - Devices: add warrantyDate DATETIME NULL, rowVersion ROWVERSION NOT NULL
  - HardwareUnits:
    + Clean 2,153 junk rows warrantyDate = '1900-01-01' -> NULL
    + Expand code VARCHAR(30) -> VARCHAR(60) NOT NULL (drop/recreate UQ dynamically)
    + Drop UQ on serialNumber dynamically -> ALTER COLUMN serialNumber VARCHAR(100) NULL
    + Create Filtered Unique Index UX_HardwareUnits_SerialNumber_NotNull
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. dbo.DeviceTypes.isPrinter
IF COL_LENGTH(N'dbo.DeviceTypes', N'isPrinter') IS NULL
BEGIN
    ALTER TABLE dbo.DeviceTypes
        ADD isPrinter BIT NOT NULL CONSTRAINT DF_DeviceTypes_IsPrinter DEFAULT (0);
END
GO

UPDATE dbo.DeviceTypes
SET isPrinter = 1
WHERE code = 'IN' AND isPrinter = 0;
GO

-- 2. dbo.Devices.warrantyDate & rowVersion
IF COL_LENGTH(N'dbo.Devices', N'warrantyDate') IS NULL
BEGIN
    ALTER TABLE dbo.Devices
        ADD warrantyDate DATETIME NULL;
END
GO

IF COL_LENGTH(N'dbo.Devices', N'rowVersion') IS NULL
BEGIN
    ALTER TABLE dbo.Devices
        ADD rowVersion ROWVERSION NOT NULL;
END
GO

-- 3a. dbo.HardwareUnits: clean junk warrantyDate = '1900-01-01' -> NULL
UPDATE dbo.HardwareUnits
SET warrantyDate = NULL
WHERE warrantyDate = '1900-01-01';
GO

-- 3b. dbo.HardwareUnits: expand code VARCHAR(30) -> VARCHAR(60) NOT NULL
IF COL_LENGTH(N'dbo.HardwareUnits', N'code') < 60
BEGIN
    DECLARE @codeUqName SYSNAME;
    SELECT TOP 1 @codeUqName = kc.name
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic
        ON kc.parent_object_id = ic.object_id
       AND kc.unique_index_id = ic.index_id
    JOIN sys.columns c
        ON ic.object_id = c.object_id
       AND ic.column_id = c.column_id
    WHERE kc.parent_object_id = OBJECT_ID(N'dbo.HardwareUnits')
      AND kc.type = 'UQ'
      AND c.name = N'code';

    IF @codeUqName IS NOT NULL
    BEGIN
        DECLARE @dropCodeUqSql NVARCHAR(300) =
            N'ALTER TABLE dbo.HardwareUnits DROP CONSTRAINT ' + QUOTENAME(@codeUqName) + N';';
        EXEC sp_executesql @dropCodeUqSql;
    END

    ALTER TABLE dbo.HardwareUnits
        ALTER COLUMN code VARCHAR(60) NOT NULL;
END
GO

IF NOT EXISTS (
    SELECT 1
    FROM sys.key_constraints kc
    JOIN sys.index_columns ic
        ON kc.parent_object_id = ic.object_id
       AND kc.unique_index_id = ic.index_id
    JOIN sys.columns c
        ON ic.object_id = c.object_id
       AND ic.column_id = c.column_id
    WHERE kc.parent_object_id = OBJECT_ID(N'dbo.HardwareUnits')
      AND kc.type = 'UQ'
      AND c.name = N'code'
)
BEGIN
    ALTER TABLE dbo.HardwareUnits
        ADD CONSTRAINT UQ_HardwareUnits_Code UNIQUE (code);
END
GO

-- 3c. dbo.HardwareUnits: drop UQ on serialNumber dynamically & alter to VARCHAR(100) NULL
DECLARE @serialUqName SYSNAME;
SELECT TOP 1 @serialUqName = kc.name
FROM sys.key_constraints kc
JOIN sys.index_columns ic
    ON kc.parent_object_id = ic.object_id
   AND kc.unique_index_id = ic.index_id
JOIN sys.columns c
    ON ic.object_id = c.object_id
   AND ic.column_id = c.column_id
WHERE kc.parent_object_id = OBJECT_ID(N'dbo.HardwareUnits')
  AND kc.type = 'UQ'
  AND c.name = N'serialNumber';

IF @serialUqName IS NOT NULL
BEGIN
    DECLARE @dropSerialUqSql NVARCHAR(300) =
        N'ALTER TABLE dbo.HardwareUnits DROP CONSTRAINT ' + QUOTENAME(@serialUqName) + N';';
    EXEC sp_executesql @dropSerialUqSql;
END

IF EXISTS (
    SELECT 1
    FROM sys.columns
    WHERE object_id = OBJECT_ID(N'dbo.HardwareUnits')
      AND name = N'serialNumber'
      AND is_nullable = 0
)
BEGIN
    ALTER TABLE dbo.HardwareUnits
        ALTER COLUMN serialNumber VARCHAR(100) NULL;
END
GO

UPDATE dbo.HardwareUnits
SET serialNumber = NULL
WHERE serialNumber IS NOT NULL AND LTRIM(RTRIM(serialNumber)) = '';
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.HardwareUnits')
      AND name = N'UX_HardwareUnits_SerialNumber_NotNull'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_HardwareUnits_SerialNumber_NotNull
        ON dbo.HardwareUnits(serialNumber)
        WHERE serialNumber IS NOT NULL;
END
GO

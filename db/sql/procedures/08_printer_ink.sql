/*
  08_printer_ink.sql
  Phase 7 Task T7.1 (DATA-SCHEMA.md 2.4 #18-#24, 4, 4.1 & API-CONTRACTS.md 3.1, 3.6):
  - Helper:
      * dbo.sp_PrinterProfiles_RecalculateCounters (recomputes refill counters & last dates strictly from active PrinterServiceLogs)
  - Printers & Profiles:
      * dbo.sp_Printers_GetPaged (Group C, strictly filters DeviceTypes.isPrinter = 1, reads SystemSettings thresholds)
      * dbo.sp_Printers_UpsertProfile
  - Printer Supplies Catalog (never overwrites stockQuantity directly):
      * dbo.sp_PrinterSupplies_GetPaged (Group C)
      * dbo.sp_PrinterSupplies_GetDropdown
      * dbo.sp_PrinterSupplies_Create
      * dbo.sp_PrinterSupplies_Update (no stockQuantity param)
      * dbo.sp_PrinterSupplies_ToggleStatus
  - Stock Receipts & Ledger (1 Transaction: relative stockQuantity + PrinterStockMovements):
      * dbo.sp_PrinterStockReceipts_GetPaged (Group C)
      * dbo.sp_PrinterStockReceipts_GetById
      * dbo.sp_PrinterStockReceipts_Create (unique receiptCode WHERE isCanceled = 0 -> 50009)
      * dbo.sp_PrinterStockReceipts_Cancel (soft cancel + mandatory reason -> reverses stock & writes cancel_receipt ledger)
      * dbo.sp_PrinterStockMovements_GetPaged (Group C read-only ledger viewer)
  - Printer Service Logs (1-Click Refill / Replace Drum / Replace Cartridge + Soft Cancel):
      * dbo.sp_PrinterServiceLogs_GetPaged (Group C)
      * dbo.sp_PrinterServiceLogs_GetById
      * dbo.sp_PrinterServiceLogs_Create (soft stock deduction allowing negative stock + ledger + recalculates counters)
      * dbo.sp_PrinterServiceLogs_Cancel (soft cancel + mandatory reason -> refunds stock + recalculates counters)
      * dbo.sp_PrinterServiceLogs_GetStatsByDepartment
  - Dashboard Tab 4 Multi-Dimensional Report:
      * dbo.sp_Reports_PrinterInk (5 recordsets: kpi, summaryByDept, summaryBySupply, items, meta)
*/

-- ============================================================================
-- 0. INTERNAL HELPER: RECALCULATE PRINTER PROFILE COUNTERS FROM SERVICE LOGS
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterProfiles_RecalculateCounters
    @pDeviceId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pDeviceId)
        THROW 50004, N'Không tìm thấy thiết bị máy in.', 1;

    DECLARE @vLastRefillDate DATETIME = NULL;
    DECLARE @vLastCartridgeDate DATETIME = NULL;
    DECLARE @vLastCartridgeId INT = NULL;
    DECLARE @vLastDrumDate DATETIME = NULL;
    DECLARE @vLastDrumResetDate DATETIME = NULL;
    DECLARE @vLastDrumResetId INT = NULL;

    -- Latest refill date
    SELECT TOP 1 @vLastRefillDate = L.serviceDate
    FROM dbo.PrinterServiceLogs L
    WHERE L.deviceId = @pDeviceId
      AND L.isCanceled = 0
      AND L.actionType = 'refill'
    ORDER BY L.serviceDate DESC, L.id DESC;

    -- Latest replace_cartridge event
    SELECT TOP 1
        @vLastCartridgeDate = L.serviceDate,
        @vLastCartridgeId = L.id
    FROM dbo.PrinterServiceLogs L
    WHERE L.deviceId = @pDeviceId
      AND L.isCanceled = 0
      AND L.actionType = 'replace_cartridge'
    ORDER BY L.serviceDate DESC, L.id DESC;

    -- Latest explicit replace_drum date (for display)
    SELECT TOP 1 @vLastDrumDate = L.serviceDate
    FROM dbo.PrinterServiceLogs L
    WHERE L.deviceId = @pDeviceId
      AND L.isCanceled = 0
      AND L.actionType = 'replace_drum'
    ORDER BY L.serviceDate DESC, L.id DESC;

    -- Latest drum reset event (either replace_drum OR replace_cartridge resets drum cycle)
    SELECT TOP 1
        @vLastDrumResetDate = L.serviceDate,
        @vLastDrumResetId = L.id
    FROM dbo.PrinterServiceLogs L
    WHERE L.deviceId = @pDeviceId
      AND L.isCanceled = 0
      AND L.actionType IN ('replace_drum', 'replace_cartridge')
    ORDER BY L.serviceDate DESC, L.id DESC;

    DECLARE @vRefillSinceCartridge INT = (
        SELECT COUNT(1)
        FROM dbo.PrinterServiceLogs L
        WHERE L.deviceId = @pDeviceId
          AND L.isCanceled = 0
          AND L.actionType = 'refill'
          AND (
                @vLastCartridgeId IS NULL
                OR L.serviceDate > @vLastCartridgeDate
                OR (L.serviceDate = @vLastCartridgeDate AND L.id > @vLastCartridgeId)
              )
    );

    DECLARE @vRefillSinceDrum INT = (
        SELECT COUNT(1)
        FROM dbo.PrinterServiceLogs L
        WHERE L.deviceId = @pDeviceId
          AND L.isCanceled = 0
          AND L.actionType = 'refill'
          AND (
                @vLastDrumResetId IS NULL
                OR L.serviceDate > @vLastDrumResetDate
                OR (L.serviceDate = @vLastDrumResetDate AND L.id > @vLastDrumResetId)
              )
    );

    IF EXISTS (SELECT 1 FROM dbo.PrinterProfiles WHERE deviceId = @pDeviceId)
    BEGIN
        UPDATE dbo.PrinterProfiles
        SET refillCountSinceNewCartridge = @vRefillSinceCartridge,
            refillCountSinceNewDrum = @vRefillSinceDrum,
            lastRefillDate = @vLastRefillDate,
            lastDrumReplaceDate = @vLastDrumDate,
            lastCartridgeReplaceDate = @vLastCartridgeDate,
            updatedAt = GETDATE()
        WHERE deviceId = @pDeviceId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.PrinterProfiles (
            deviceId,
            cartridgeSupplyId,
            ipAddress,
            connectionType,
            refillCountSinceNewCartridge,
            refillCountSinceNewDrum,
            lastRefillDate,
            lastDrumReplaceDate,
            lastCartridgeReplaceDate,
            note,
            updatedAt
        )
        VALUES (
            @pDeviceId,
            NULL,
            NULL,
            'LAN',
            @vRefillSinceCartridge,
            @vRefillSinceDrum,
            @vLastRefillDate,
            @vLastDrumDate,
            @vLastCartridgeDate,
            NULL,
            GETDATE()
        );
    END
END
GO

-- ============================================================================
-- 1. PRINTERS LIST & PROFILE MANAGEMENT (sp_Printers_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Printers_GetPaged
    @pSearch NVARCHAR(100) = NULL,
    @pDeptId INT = NULL,
    @pWarningType VARCHAR(30) = NULL,
    @pIncludeInactive BIT = 0,
    @pOffset INT = 0,
    @pLimit INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vWarningType VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pWarningType)), ''));
    IF @vWarningType = 'all' SET @vWarningType = NULL;

    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = N'%' + LTRIM(RTRIM(@pSearch)) + N'%';

    DECLARE @vDrumWarn INT = 3;
    DECLARE @vCartridgeWarn INT = 5;

    SELECT TOP 1 @vDrumWarn = ISNULL(TRY_CAST(settingValue AS INT), 3)
    FROM dbo.SystemSettings
    WHERE settingKey = 'printer_drum_warn_refills';

    SELECT TOP 1 @vCartridgeWarn = ISNULL(TRY_CAST(settingValue AS INT), 5)
    FROM dbo.SystemSettings
    WHERE settingKey = 'printer_cartridge_warn_refills';

    IF @vDrumWarn < 1 SET @vDrumWarn = 3;
    IF @vCartridgeWarn < 1 SET @vCartridgeWarn = 5;

    -- Group C (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ totalItems, total }]
    ;WITH BasePrinters AS (
        SELECT
            V.id AS deviceId,
            V.code AS deviceCode,
            V.name AS deviceName,
            V.deviceTypeId,
            V.deviceTypeCode,
            V.deviceTypeName,
            V.currentDeptId AS deptId,
            V.currentDeptCode AS deptCode,
            V.currentDeptName AS deptName,
            V.usageStatus,
            V.warrantyDate,
            V.warrantyStatus,
            V.isInactive,
            PP.cartridgeSupplyId,
            PS.code AS cartridgeSupplyCode,
            PS.name AS cartridgeSupplyName,
            PS.stockQuantity AS cartridgeStockQuantity,
            PP.ipAddress,
            ISNULL(PP.connectionType, 'LAN') AS connectionType,
            ISNULL(PP.refillCountSinceNewCartridge, 0) AS refillCountSinceNewCartridge,
            ISNULL(PP.refillCountSinceNewDrum, 0) AS refillCountSinceNewDrum,
            @vDrumWarn AS drumThreshold,
            @vCartridgeWarn AS cartridgeThreshold,
            PP.lastRefillDate,
            PP.lastDrumReplaceDate,
            PP.lastCartridgeReplaceDate,
            PP.note AS profileNote,
            PP.updatedAt AS profileUpdatedAt,
            CASE
                WHEN ISNULL(PP.refillCountSinceNewCartridge, 0) >= @vCartridgeWarn THEN 'replace_cartridge'
                WHEN ISNULL(PP.refillCountSinceNewDrum, 0) >= @vDrumWarn THEN 'check_drum'
                ELSE 'normal'
            END AS warningType,
            STATS.latestPageCounter,
            ISNULL(STATS.totalRefills, 0) AS totalRefills,
            ISNULL(STATS.totalServices, 0) AS totalServices
        FROM dbo.vw_DeviceCurrentStatus V
        LEFT JOIN dbo.PrinterProfiles PP ON PP.deviceId = V.id
        LEFT JOIN dbo.PrinterSupplies PS ON PS.id = PP.cartridgeSupplyId
        OUTER APPLY (
            SELECT
                MAX(L.pageCounter) AS latestPageCounter,
                SUM(CASE WHEN L.actionType = 'refill' THEN 1 ELSE 0 END) AS totalRefills,
                COUNT(1) AS totalServices
            FROM dbo.PrinterServiceLogs L
            WHERE L.deviceId = V.id
              AND L.isCanceled = 0
        ) STATS
        WHERE V.isPrinter = 1
          AND (@pIncludeInactive = 1 OR V.isInactive = 0)
          AND (@pDeptId IS NULL OR V.currentDeptId = @pDeptId)
          AND (
                @vSearchPattern IS NULL
                OR V.code LIKE @vSearchPattern
                OR V.name LIKE @vSearchPattern
                OR ISNULL(V.currentDeptName, N'') LIKE @vSearchPattern
                OR ISNULL(PP.ipAddress, '') LIKE @vSearchPattern
                OR ISNULL(PS.name, N'') LIKE @vSearchPattern
              )
    )
    SELECT *
    FROM BasePrinters BP
    WHERE @vWarningType IS NULL
       OR (@vWarningType = 'warning' AND BP.warningType IN ('replace_cartridge', 'check_drum'))
       OR BP.warningType = @vWarningType
    ORDER BY
        CASE BP.warningType
            WHEN 'replace_cartridge' THEN 1
            WHEN 'check_drum' THEN 2
            ELSE 3
        END ASC,
        BP.refillCountSinceNewCartridge DESC,
        BP.deviceCode ASC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    ;WITH BasePrintersCount AS (
        SELECT
            V.id AS deviceId,
            CASE
                WHEN ISNULL(PP.refillCountSinceNewCartridge, 0) >= @vCartridgeWarn THEN 'replace_cartridge'
                WHEN ISNULL(PP.refillCountSinceNewDrum, 0) >= @vDrumWarn THEN 'check_drum'
                ELSE 'normal'
            END AS warningType
        FROM dbo.vw_DeviceCurrentStatus V
        LEFT JOIN dbo.PrinterProfiles PP ON PP.deviceId = V.id
        LEFT JOIN dbo.PrinterSupplies PS ON PS.id = PP.cartridgeSupplyId
        WHERE V.isPrinter = 1
          AND (@pIncludeInactive = 1 OR V.isInactive = 0)
          AND (@pDeptId IS NULL OR V.currentDeptId = @pDeptId)
          AND (
                @vSearchPattern IS NULL
                OR V.code LIKE @vSearchPattern
                OR V.name LIKE @vSearchPattern
                OR ISNULL(V.currentDeptName, N'') LIKE @vSearchPattern
                OR ISNULL(PP.ipAddress, '') LIKE @vSearchPattern
                OR ISNULL(PS.name, N'') LIKE @vSearchPattern
              )
    )
    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM BasePrintersCount BP
    WHERE @vWarningType IS NULL
       OR (@vWarningType = 'warning' AND BP.warningType IN ('replace_cartridge', 'check_drum'))
       OR BP.warningType = @vWarningType;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Printers_UpsertProfile
    @pDeviceId INT,
    @pCartridgeSupplyId INT = NULL,
    @pIpAddress VARCHAR(45) = NULL,
    @pConnectionType VARCHAR(20) = 'LAN',
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL
        THROW 50001, N'Mã thiết bị máy in là bắt buộc.', 1;

    DECLARE @vIsPrinter BIT;
    SELECT @vIsPrinter = DT.isPrinter
    FROM dbo.Devices D
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.id = @pDeviceId;

    IF @vIsPrinter IS NULL
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    IF @vIsPrinter = 0
        THROW 50009, N'Thiết bị này không thuộc Loại thiết bị Máy in (isPrinter = 1).', 1;

    DECLARE @vConn VARCHAR(20) = UPPER(ISNULL(NULLIF(LTRIM(RTRIM(@pConnectionType)), ''), 'LAN'));
    IF @vConn NOT IN ('LAN', 'USB', 'WIFI', 'SHARED')
        THROW 50001, N'Kiểu kết nối máy in không hợp lệ (chỉ hỗ trợ LAN, USB, WIFI, SHARED).', 1;

    IF @pCartridgeSupplyId IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM dbo.PrinterSupplies WHERE id = @pCartridgeSupplyId)
        THROW 50001, N'Vật tư hộp mực / mực mặc định không tồn tại.', 1;

    DECLARE @vIp VARCHAR(45) = NULLIF(LTRIM(RTRIM(@pIpAddress)), '');
    DECLARE @vNote NVARCHAR(200) = NULLIF(LTRIM(RTRIM(@pNote)), N'');

    IF EXISTS (SELECT 1 FROM dbo.PrinterProfiles WHERE deviceId = @pDeviceId)
    BEGIN
        UPDATE dbo.PrinterProfiles
        SET cartridgeSupplyId = @pCartridgeSupplyId,
            ipAddress = @vIp,
            connectionType = @vConn,
            note = @vNote,
            updatedAt = GETDATE()
        WHERE deviceId = @pDeviceId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.PrinterProfiles (
            deviceId, cartridgeSupplyId, ipAddress, connectionType,
            refillCountSinceNewCartridge, refillCountSinceNewDrum, note, updatedAt
        )
        VALUES (
            @pDeviceId, @pCartridgeSupplyId, @vIp, @vConn,
            0, 0, @vNote, GETDATE()
        );
        EXEC dbo.sp_PrinterProfiles_RecalculateCounters @pDeviceId = @pDeviceId;
    END

    SELECT
        PP.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        PP.cartridgeSupplyId,
        PS.code AS cartridgeSupplyCode,
        PS.name AS cartridgeSupplyName,
        PP.ipAddress,
        PP.connectionType,
        PP.refillCountSinceNewCartridge,
        PP.refillCountSinceNewDrum,
        PP.lastRefillDate,
        PP.lastDrumReplaceDate,
        PP.lastCartridgeReplaceDate,
        PP.note,
        PP.updatedAt
    FROM dbo.PrinterProfiles PP
    JOIN dbo.Devices D ON D.id = PP.deviceId
    LEFT JOIN dbo.PrinterSupplies PS ON PS.id = PP.cartridgeSupplyId
    WHERE PP.deviceId = @pDeviceId;
END
GO

-- ============================================================================
-- 2. PRINTER SUPPLIES WAREHOUSE CATALOG (sp_PrinterSupplies_*)
--    RULE: Create/Update NEVER set stockQuantity directly!
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterSupplies_GetPaged
    @pSearch NVARCHAR(100) = NULL,
    @pSupplyType VARCHAR(30) = NULL,
    @pStockStatus VARCHAR(20) = NULL, -- 'all', 'negative', 'low', 'normal'
    @pIsInactive BIT = NULL,
    @pOffset INT = 0,
    @pLimit INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vType VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pSupplyType)), ''));
    IF @vType = 'all' SET @vType = NULL;
    DECLARE @vStockStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pStockStatus)), ''));
    IF @vStockStatus = 'all' SET @vStockStatus = NULL;

    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = N'%' + LTRIM(RTRIM(@pSearch)) + N'%';

    -- Group C pagination
    SELECT
        PS.id,
        PS.code,
        PS.name,
        PS.supplyType,
        PS.unit,
        PS.compatibleModels,
        PS.stockQuantity,
        PS.minStockThreshold,
        PS.note,
        PS.isInactive,
        PS.createdAt,
        CASE
            WHEN PS.stockQuantity < 0 THEN 'negative_stock'
            WHEN PS.stockQuantity <= PS.minStockThreshold THEN 'low_stock'
            ELSE 'normal'
        END AS stockStatus
    FROM dbo.PrinterSupplies PS
    WHERE (@pIsInactive IS NULL OR PS.isInactive = @pIsInactive)
      AND (@vType IS NULL OR PS.supplyType = @vType)
      AND (
            @vSearchPattern IS NULL
            OR PS.code LIKE @vSearchPattern
            OR PS.name LIKE @vSearchPattern
            OR ISNULL(PS.compatibleModels, N'') LIKE @vSearchPattern
          )
      AND (
            @vStockStatus IS NULL
            OR (@vStockStatus = 'negative' AND PS.stockQuantity < 0)
            OR (@vStockStatus = 'low' AND PS.stockQuantity >= 0 AND PS.stockQuantity <= PS.minStockThreshold)
            OR (@vStockStatus = 'normal' AND PS.stockQuantity > PS.minStockThreshold)
          )
    ORDER BY
        CASE WHEN PS.stockQuantity < 0 THEN 0 WHEN PS.stockQuantity <= PS.minStockThreshold THEN 1 ELSE 2 END ASC,
        PS.isInactive ASC,
        PS.code ASC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM dbo.PrinterSupplies PS
    WHERE (@pIsInactive IS NULL OR PS.isInactive = @pIsInactive)
      AND (@vType IS NULL OR PS.supplyType = @vType)
      AND (
            @vSearchPattern IS NULL
            OR PS.code LIKE @vSearchPattern
            OR PS.name LIKE @vSearchPattern
            OR ISNULL(PS.compatibleModels, N'') LIKE @vSearchPattern
          )
      AND (
            @vStockStatus IS NULL
            OR (@vStockStatus = 'negative' AND PS.stockQuantity < 0)
            OR (@vStockStatus = 'low' AND PS.stockQuantity >= 0 AND PS.stockQuantity <= PS.minStockThreshold)
            OR (@vStockStatus = 'normal' AND PS.stockQuantity > PS.minStockThreshold)
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterSupplies_GetDropdown
    @pSupplyType VARCHAR(30) = NULL,
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vType VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pSupplyType)), ''));
    IF @vType = 'all' SET @vType = NULL;

    SELECT
        PS.id,
        PS.code,
        PS.name,
        PS.supplyType,
        PS.unit,
        PS.compatibleModels,
        PS.stockQuantity,
        PS.minStockThreshold,
        PS.isInactive
    FROM dbo.PrinterSupplies PS
    WHERE (
            PS.isInactive = 0
            AND (@vType IS NULL OR PS.supplyType = @vType)
          )
       OR (@pIncludeId IS NOT NULL AND PS.id = @pIncludeId)
    ORDER BY PS.supplyType ASC, PS.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterSupplies_Create
    @pCode VARCHAR(30),
    @pName NVARCHAR(200),
    @pSupplyType VARCHAR(30),
    @pUnit NVARCHAR(30) = N'Cái',
    @pCompatibleModels NVARCHAR(300) = NULL,
    @pMinStockThreshold INT = 2,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(30) = UPPER(LTRIM(RTRIM(ISNULL(@pCode, ''))));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));
    DECLARE @vType VARCHAR(30) = LOWER(LTRIM(RTRIM(ISNULL(@pSupplyType, ''))));
    DECLARE @vUnit NVARCHAR(30) = ISNULL(NULLIF(LTRIM(RTRIM(@pUnit)), N''), N'Cái');

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã vật tư và tên vật tư không được để trống.', 1;

    IF @vType NOT IN ('toner', 'cartridge', 'drum', 'fuser', 'roller', 'other')
        THROW 50001, N'Loại vật tư không hợp lệ (toner, cartridge, drum, fuser, roller, other).', 1;

    IF @pMinStockThreshold IS NULL OR @pMinStockThreshold < 0
        THROW 50001, N'Ngưỡng tồn kho tối thiểu phải >= 0.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterSupplies WHERE code = @vCode)
        THROW 50009, N'Mã vật tư mực đã tồn tại trong danh mục.', 1;

    INSERT INTO dbo.PrinterSupplies (
        code, name, supplyType, unit, compatibleModels, stockQuantity, minStockThreshold, note, isInactive
    )
    VALUES (
        @vCode,
        @vName,
        @vType,
        @vUnit,
        NULLIF(LTRIM(RTRIM(@pCompatibleModels)), N''),
        0,
        @pMinStockThreshold,
        NULLIF(LTRIM(RTRIM(@pNote)), N''),
        0
    );

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        PS.id,
        PS.code,
        PS.name,
        PS.supplyType,
        PS.unit,
        PS.compatibleModels,
        PS.stockQuantity,
        PS.minStockThreshold,
        PS.note,
        PS.isInactive,
        PS.createdAt
    FROM dbo.PrinterSupplies PS
    WHERE PS.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterSupplies_Update
    @pId INT,
    @pCode VARCHAR(30),
    @pName NVARCHAR(200),
    @pSupplyType VARCHAR(30),
    @pUnit NVARCHAR(30) = N'Cái',
    @pCompatibleModels NVARCHAR(300) = NULL,
    @pMinStockThreshold INT = 2,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.PrinterSupplies WHERE id = @pId)
        THROW 50004, N'Không tìm thấy vật tư máy in.', 1;

    DECLARE @vCode VARCHAR(30) = UPPER(LTRIM(RTRIM(ISNULL(@pCode, ''))));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));
    DECLARE @vType VARCHAR(30) = LOWER(LTRIM(RTRIM(ISNULL(@pSupplyType, ''))));
    DECLARE @vUnit NVARCHAR(30) = ISNULL(NULLIF(LTRIM(RTRIM(@pUnit)), N''), N'Cái');

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã vật tư và tên vật tư không được để trống.', 1;

    IF @vType NOT IN ('toner', 'cartridge', 'drum', 'fuser', 'roller', 'other')
        THROW 50001, N'Loại vật tư không hợp lệ.', 1;

    IF @pMinStockThreshold IS NULL OR @pMinStockThreshold < 0
        THROW 50001, N'Ngưỡng tồn kho tối thiểu phải >= 0.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterSupplies WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã vật tư mực đã trùng với một vật tư khác.', 1;

    -- Intentionally NEVER touches stockQuantity (ledger-controlled only)
    UPDATE dbo.PrinterSupplies
    SET code = @vCode,
        name = @vName,
        supplyType = @vType,
        unit = @vUnit,
        compatibleModels = NULLIF(LTRIM(RTRIM(@pCompatibleModels)), N''),
        minStockThreshold = @pMinStockThreshold,
        note = NULLIF(LTRIM(RTRIM(@pNote)), N'')
    WHERE id = @pId;

    SELECT
        PS.id,
        PS.code,
        PS.name,
        PS.supplyType,
        PS.unit,
        PS.compatibleModels,
        PS.stockQuantity,
        PS.minStockThreshold,
        PS.note,
        PS.isInactive,
        PS.createdAt
    FROM dbo.PrinterSupplies PS
    WHERE PS.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterSupplies_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.PrinterSupplies WHERE id = @pId)
        THROW 50004, N'Không tìm thấy vật tư máy in.', 1;

    UPDATE dbo.PrinterSupplies
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        PS.id,
        PS.code,
        PS.name,
        PS.isInactive,
        PS.stockQuantity
    FROM dbo.PrinterSupplies PS
    WHERE PS.id = @pId;
END
GO

-- ============================================================================
-- 3. PRINTER STOCK RECEIPTS & LEDGER (sp_PrinterStockReceipts_*, sp_PrinterStockMovements_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterStockReceipts_GetPaged
    @pSearch NVARCHAR(100) = NULL,
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pIncludeCanceled BIT = 1,
    @pOffset INT = 0,
    @pLimit INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = N'%' + LTRIM(RTRIM(@pSearch)) + N'%';

    -- Group C pagination
    SELECT
        R.id,
        R.receiptCode,
        R.receiptDate,
        R.supplierOrSource,
        R.note,
        R.createdByAccountId,
        AC.username AS createdByUsername,
        AC.fullName AS createdByFullName,
        R.createdAt,
        R.isCanceled,
        R.canceledAt,
        R.canceledByAccountId,
        AX.username AS canceledByUsername,
        R.cancelReason,
        ISNULL(AGG.itemsCount, 0) AS itemsCount,
        ISNULL(AGG.totalQuantity, 0) AS totalQuantity,
        ISNULL(AGG.itemsSummary, N'') AS itemsSummary
    FROM dbo.PrinterStockReceipts R
    JOIN dbo.Accounts AC ON AC.id = R.createdByAccountId
    LEFT JOIN dbo.Accounts AX ON AX.id = R.canceledByAccountId
    OUTER APPLY (
        SELECT
            COUNT(1) AS itemsCount,
            SUM(RI.quantity) AS totalQuantity,
            STRING_AGG(CONCAT(PS.name, N' ×', RI.quantity, N' ', PS.unit), N'; ')
                WITHIN GROUP (ORDER BY RI.id ASC) AS itemsSummary
        FROM dbo.PrinterStockReceiptItems RI
        JOIN dbo.PrinterSupplies PS ON PS.id = RI.supplyId
        WHERE RI.receiptId = R.id
    ) AGG
    WHERE (@pIncludeCanceled = 1 OR R.isCanceled = 0)
      AND (@pStartDate IS NULL OR R.receiptDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR R.receiptDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (
            @vSearchPattern IS NULL
            OR R.receiptCode LIKE @vSearchPattern
            OR ISNULL(R.supplierOrSource, N'') LIKE @vSearchPattern
            OR ISNULL(R.note, N'') LIKE @vSearchPattern
            OR ISNULL(AGG.itemsSummary, N'') LIKE @vSearchPattern
          )
    ORDER BY R.receiptDate DESC, R.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM dbo.PrinterStockReceipts R
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(PS.name, N' ×', RI.quantity, N' ', PS.unit), N'; ')
                WITHIN GROUP (ORDER BY RI.id ASC) AS itemsSummary
        FROM dbo.PrinterStockReceiptItems RI
        JOIN dbo.PrinterSupplies PS ON PS.id = RI.supplyId
        WHERE RI.receiptId = R.id
    ) AGG
    WHERE (@pIncludeCanceled = 1 OR R.isCanceled = 0)
      AND (@pStartDate IS NULL OR R.receiptDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR R.receiptDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (
            @vSearchPattern IS NULL
            OR R.receiptCode LIKE @vSearchPattern
            OR ISNULL(R.supplierOrSource, N'') LIKE @vSearchPattern
            OR ISNULL(R.note, N'') LIKE @vSearchPattern
            OR ISNULL(AGG.itemsSummary, N'') LIKE @vSearchPattern
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterStockReceipts_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        R.id,
        R.receiptCode,
        R.receiptDate,
        R.supplierOrSource,
        R.note,
        R.createdByAccountId,
        AC.username AS createdByUsername,
        AC.fullName AS createdByFullName,
        R.createdAt,
        R.isCanceled,
        R.canceledAt,
        R.canceledByAccountId,
        AX.username AS canceledByUsername,
        R.cancelReason
    FROM dbo.PrinterStockReceipts R
    JOIN dbo.Accounts AC ON AC.id = R.createdByAccountId
    LEFT JOIN dbo.Accounts AX ON AX.id = R.canceledByAccountId
    WHERE R.id = @pId;

    SELECT
        RI.id,
        RI.receiptId,
        RI.supplyId,
        PS.code AS supplyCode,
        PS.name AS supplyName,
        PS.supplyType,
        PS.unit,
        RI.quantity,
        RI.note
    FROM dbo.PrinterStockReceiptItems RI
    JOIN dbo.PrinterSupplies PS ON PS.id = RI.supplyId
    WHERE RI.receiptId = @pId
    ORDER BY RI.id ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterStockReceipts_Create
    @pReceiptCode VARCHAR(50),
    @pReceiptDate DATETIME,
    @pSupplierOrSource NVARCHAR(200) = NULL,
    @pNote NVARCHAR(300) = NULL,
    @pCreatedByAccountId INT,
    @pItems dbo.tt_SupplyQty READONLY
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(50) = UPPER(LTRIM(RTRIM(ISNULL(@pReceiptCode, ''))));
    IF @vCode = ''
        THROW 50001, N'Mã phiếu nhập kho (receiptCode) không được để trống.', 1;

    IF @pReceiptDate IS NULL
        THROW 50001, N'Ngày nhập kho không được để trống.', 1;

    IF @pCreatedByAccountId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pCreatedByAccountId)
        THROW 50001, N'Tài khoản lập phiếu nhập không hợp lệ.', 1;

    IF NOT EXISTS (SELECT 1 FROM @pItems)
        THROW 50001, N'Phiếu nhập kho phải có ít nhất 1 dòng vật tư.', 1;

    IF EXISTS (
        SELECT 1
        FROM @pItems I
        LEFT JOIN dbo.PrinterSupplies PS ON PS.id = I.supplyId
        WHERE PS.id IS NULL
    )
        THROW 50001, N'Danh sách phiếu nhập chứa vật tư không tồn tại.', 1;

    IF EXISTS (
        SELECT 1
        FROM @pItems I
        JOIN dbo.PrinterSupplies PS ON PS.id = I.supplyId
        WHERE PS.isInactive = 1
    )
        THROW 50009, N'Không thể nhập kho cho vật tư đang tạm ngưng.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (
            SELECT 1
            FROM dbo.PrinterStockReceipts WITH (UPDLOCK, HOLDLOCK)
            WHERE receiptCode = @vCode
              AND isCanceled = 0
        )
            THROW 50009, N'Mã phiếu nhập kho này đã tồn tại và đang hiệu lực. Vui lòng nhập mã phiếu khác.', 1;

        INSERT INTO dbo.PrinterStockReceipts (
            receiptCode, receiptDate, supplierOrSource, note, createdByAccountId, isCanceled
        )
        VALUES (
            @vCode,
            @pReceiptDate,
            NULLIF(LTRIM(RTRIM(@pSupplierOrSource)), N''),
            NULLIF(LTRIM(RTRIM(@pNote)), N''),
            @pCreatedByAccountId,
            0
        );

        DECLARE @vReceiptId INT = CAST(SCOPE_IDENTITY() AS INT);

        INSERT INTO dbo.PrinterStockReceiptItems (receiptId, supplyId, quantity, note)
        SELECT @vReceiptId, I.supplyId, I.quantity, NULLIF(LTRIM(RTRIM(I.note)), N'')
        FROM @pItems I;

        INSERT INTO dbo.PrinterStockMovements (
            supplyId, movementType, quantityDelta, refType, refId, note, createdByAccountId
        )
        SELECT
            I.supplyId,
            'receipt',
            I.quantity,
            'receipt',
            @vReceiptId,
            CONCAT(N'Nhập kho phiếu ', @vCode, CASE WHEN I.note IS NOT NULL AND LTRIM(RTRIM(I.note)) <> N'' THEN N' - ' + LTRIM(RTRIM(I.note)) ELSE N'' END),
            @pCreatedByAccountId
        FROM @pItems I;

        UPDATE PS
        SET stockQuantity = PS.stockQuantity + I.quantity
        FROM dbo.PrinterSupplies PS
        JOIN @pItems I ON I.supplyId = PS.id;

        COMMIT TRANSACTION;

        EXEC dbo.sp_PrinterStockReceipts_GetById @pId = @vReceiptId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterStockReceipts_Cancel
    @pId INT,
    @pCanceledByAccountId INT,
    @pCancelReason NVARCHAR(300)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vReason NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@pCancelReason, N'')));
    IF LEN(@vReason) < 3
        THROW 50001, N'Lý do hủy phiếu nhập kho là bắt buộc (tối thiểu 3 ký tự).', 1;

    IF @pCanceledByAccountId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pCanceledByAccountId)
        THROW 50001, N'Tài khoản thực hiện hủy phiếu không hợp lệ.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @vIsCanceled BIT;
        DECLARE @vReceiptCode VARCHAR(50);

        SELECT
            @vIsCanceled = isCanceled,
            @vReceiptCode = receiptCode
        FROM dbo.PrinterStockReceipts WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @pId;

        IF @vIsCanceled IS NULL
            THROW 50004, N'Không tìm thấy phiếu nhập kho.', 1;

        IF @vIsCanceled = 1
            THROW 50009, N'Phiếu nhập kho này đã được hủy trước đó.', 1;

        UPDATE dbo.PrinterStockReceipts
        SET isCanceled = 1,
            canceledAt = GETDATE(),
            canceledByAccountId = @pCanceledByAccountId,
            cancelReason = @vReason
        WHERE id = @pId;

        INSERT INTO dbo.PrinterStockMovements (
            supplyId, movementType, quantityDelta, refType, refId, note, createdByAccountId
        )
        SELECT
            RI.supplyId,
            'cancel_receipt',
            -RI.quantity,
            'receipt',
            @pId,
            CONCAT(N'Hủy phiếu nhập ', @vReceiptCode, N': ', @vReason),
            @pCanceledByAccountId
        FROM dbo.PrinterStockReceiptItems RI
        WHERE RI.receiptId = @pId;

        -- Relative reversal (allows negative stock cleanly if supplies were already consumed)
        UPDATE PS
        SET stockQuantity = PS.stockQuantity - RI.quantity
        FROM dbo.PrinterSupplies PS
        JOIN dbo.PrinterStockReceiptItems RI ON RI.supplyId = PS.id
        WHERE RI.receiptId = @pId;

        COMMIT TRANSACTION;

        EXEC dbo.sp_PrinterStockReceipts_GetById @pId = @pId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterStockMovements_GetPaged
    @pSupplyId INT = NULL,
    @pMovementType VARCHAR(30) = NULL,
    @pOffset INT = 0,
    @pLimit INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vType VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pMovementType)), ''));
    IF @vType = 'all' SET @vType = NULL;

    SELECT
        M.id,
        M.supplyId,
        PS.code AS supplyCode,
        PS.name AS supplyName,
        PS.unit,
        M.movementType,
        M.quantityDelta,
        M.refType,
        M.refId,
        M.note,
        M.createdByAccountId,
        A.username AS createdByUsername,
        M.createdAt
    FROM dbo.PrinterStockMovements M
    JOIN dbo.PrinterSupplies PS ON PS.id = M.supplyId
    JOIN dbo.Accounts A ON A.id = M.createdByAccountId
    WHERE (@pSupplyId IS NULL OR M.supplyId = @pSupplyId)
      AND (@vType IS NULL OR M.movementType = @vType)
    ORDER BY M.createdAt DESC, M.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM dbo.PrinterStockMovements M
    WHERE (@pSupplyId IS NULL OR M.supplyId = @pSupplyId)
      AND (@vType IS NULL OR M.movementType = @vType);
END
GO

-- ============================================================================
-- 4. PRINTER SERVICE LOGS (1-CLICK REFILL / REPLACE / SOFT CANCEL)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterServiceLogs_GetPaged
    @pSearch NVARCHAR(100) = NULL,
    @pDeviceId INT = NULL,
    @pDeptId INT = NULL,
    @pActionType VARCHAR(30) = NULL,
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pIncludeCanceled BIT = 1,
    @pOffset INT = 0,
    @pLimit INT = 20
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vAction VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pActionType)), ''));
    IF @vAction = 'all' SET @vAction = NULL;

    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = N'%' + LTRIM(RTRIM(@pSearch)) + N'%';

    -- Group C pagination
    SELECT
        L.id,
        L.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        L.deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        L.serviceDate,
        L.actionType,
        L.pageCounter,
        L.senderName,
        L.technicianId,
        U.name AS technicianName,
        L.note,
        L.createdByAccountId,
        AC.username AS createdByUsername,
        L.createdAt,
        L.isCanceled,
        L.canceledAt,
        L.canceledByAccountId,
        AX.username AS canceledByUsername,
        L.cancelReason,
        ISNULL(AGG.totalSupplyQty, 0) AS totalSupplyQty,
        ISNULL(AGG.itemsSummary, N'Không tiêu hao vật tư') AS itemsSummary
    FROM dbo.PrinterServiceLogs L
    JOIN dbo.Devices D ON D.id = L.deviceId
    JOIN dbo.Departments DP ON DP.id = L.deptId
    LEFT JOIN dbo.Users U ON U.Id = L.technicianId
    JOIN dbo.Accounts AC ON AC.id = L.createdByAccountId
    LEFT JOIN dbo.Accounts AX ON AX.id = L.canceledByAccountId
    OUTER APPLY (
        SELECT
            SUM(LI.quantity) AS totalSupplyQty,
            STRING_AGG(CONCAT(PS.name, N' ×', LI.quantity, N' ', PS.unit), N'; ')
                WITHIN GROUP (ORDER BY LI.id ASC) AS itemsSummary
        FROM dbo.PrinterServiceLogItems LI
        JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
        WHERE LI.serviceLogId = L.id
    ) AGG
    WHERE (@pIncludeCanceled = 1 OR L.isCanceled = 0)
      AND (@pDeviceId IS NULL OR L.deviceId = @pDeviceId)
      AND (@pDeptId IS NULL OR L.deptId = @pDeptId)
      AND (@vAction IS NULL OR L.actionType = @vAction)
      AND (@pStartDate IS NULL OR L.serviceDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR L.serviceDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (
            @vSearchPattern IS NULL
            OR D.code LIKE @vSearchPattern
            OR D.name LIKE @vSearchPattern
            OR DP.name LIKE @vSearchPattern
            OR ISNULL(L.senderName, N'') LIKE @vSearchPattern
            OR ISNULL(L.note, N'') LIKE @vSearchPattern
            OR ISNULL(AGG.itemsSummary, N'') LIKE @vSearchPattern
          )
    ORDER BY L.serviceDate DESC, L.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM dbo.PrinterServiceLogs L
    JOIN dbo.Devices D ON D.id = L.deviceId
    JOIN dbo.Departments DP ON DP.id = L.deptId
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(PS.name, N' ×', LI.quantity, N' ', PS.unit), N'; ')
                WITHIN GROUP (ORDER BY LI.id ASC) AS itemsSummary
        FROM dbo.PrinterServiceLogItems LI
        JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
        WHERE LI.serviceLogId = L.id
    ) AGG
    WHERE (@pIncludeCanceled = 1 OR L.isCanceled = 0)
      AND (@pDeviceId IS NULL OR L.deviceId = @pDeviceId)
      AND (@pDeptId IS NULL OR L.deptId = @pDeptId)
      AND (@vAction IS NULL OR L.actionType = @vAction)
      AND (@pStartDate IS NULL OR L.serviceDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR L.serviceDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (
            @vSearchPattern IS NULL
            OR D.code LIKE @vSearchPattern
            OR D.name LIKE @vSearchPattern
            OR DP.name LIKE @vSearchPattern
            OR ISNULL(L.senderName, N'') LIKE @vSearchPattern
            OR ISNULL(L.note, N'') LIKE @vSearchPattern
            OR ISNULL(AGG.itemsSummary, N'') LIKE @vSearchPattern
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterServiceLogs_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        L.id,
        L.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        L.deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        L.serviceDate,
        L.actionType,
        L.pageCounter,
        L.senderName,
        L.technicianId,
        U.name AS technicianName,
        L.note,
        L.createdByAccountId,
        AC.username AS createdByUsername,
        L.createdAt,
        L.isCanceled,
        L.canceledAt,
        L.canceledByAccountId,
        AX.username AS canceledByUsername,
        L.cancelReason,
        PP.refillCountSinceNewCartridge,
        PP.refillCountSinceNewDrum,
        PP.lastRefillDate,
        PP.lastDrumReplaceDate,
        PP.lastCartridgeReplaceDate
    FROM dbo.PrinterServiceLogs L
    JOIN dbo.Devices D ON D.id = L.deviceId
    JOIN dbo.Departments DP ON DP.id = L.deptId
    LEFT JOIN dbo.Users U ON U.Id = L.technicianId
    JOIN dbo.Accounts AC ON AC.id = L.createdByAccountId
    LEFT JOIN dbo.Accounts AX ON AX.id = L.canceledByAccountId
    LEFT JOIN dbo.PrinterProfiles PP ON PP.deviceId = L.deviceId
    WHERE L.id = @pId;

    SELECT
        LI.id,
        LI.serviceLogId,
        LI.supplyId,
        PS.code AS supplyCode,
        PS.name AS supplyName,
        PS.supplyType,
        PS.unit,
        LI.quantity,
        PS.stockQuantity AS currentStockAfter
    FROM dbo.PrinterServiceLogItems LI
    JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
    WHERE LI.serviceLogId = @pId
    ORDER BY LI.id ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterServiceLogs_Create
    @pDeviceId INT,
    @pDeptId INT = NULL,
    @pServiceDate DATETIME,
    @pActionType VARCHAR(30),
    @pPageCounter INT = NULL,
    @pSenderName NVARCHAR(100) = NULL,
    @pTechnicianId INT = NULL,
    @pNote NVARCHAR(300) = NULL,
    @pCreatedByAccountId INT,
    @pItems dbo.tt_SupplyQty READONLY
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL OR @pServiceDate IS NULL
        THROW 50001, N'Thiết bị máy in và ngày thực hiện là bắt buộc.', 1;

    DECLARE @vAction VARCHAR(30) = LOWER(LTRIM(RTRIM(ISNULL(@pActionType, ''))));
    IF @vAction NOT IN ('refill', 'replace_cartridge', 'replace_drum', 'replace_part', 'maintenance')
        THROW 50001, N'Loại dịch vụ máy in không hợp lệ.', 1;

    IF @pPageCounter IS NOT NULL AND @pPageCounter < 0
        THROW 50001, N'Số trang in (pageCounter) phải >= 0.', 1;

    IF @pCreatedByAccountId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pCreatedByAccountId)
        THROW 50001, N'Tài khoản ghi nhận nhật ký không hợp lệ.', 1;

    IF @pTechnicianId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pTechnicianId)
        THROW 50001, N'Kỹ thuật viên thực hiện không tồn tại.', 1;

    DECLARE @vDevInactive BIT;
    DECLARE @vIsPrinter BIT;
    DECLARE @vDeviceCode VARCHAR(50);

    SELECT
        @vDevInactive = D.isInactive,
        @vIsPrinter = ISNULL(DT.isPrinter, 0),
        @vDeviceCode = D.code
    FROM dbo.Devices D
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.id = @pDeviceId;

    IF @vDevInactive IS NULL
        THROW 50004, N'Không tìm thấy thiết bị máy in.', 1;

    IF @vIsPrinter = 0
        THROW 50009, N'Thiết bị được chọn không phải là Máy in (DeviceTypes.isPrinter = 1).', 1;

    IF @vDevInactive = 1
        THROW 50009, N'Không thể ghi nhận bơm mực cho máy in đang tạm ngưng.', 1;

    -- Resolve Department: explicit -> active assignment -> IT Department via SystemSettings.it_department_code
    DECLARE @vDeptId INT = @pDeptId;
    IF @vDeptId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @vDeptId)
            THROW 50004, N'Không tìm thấy Khoa/Phòng.', 1;
    END
    ELSE
    BEGIN
        SELECT TOP 1 @vDeptId = DA.deptId
        FROM dbo.DeviceAssignments DA
        WHERE DA.deviceId = @pDeviceId
          AND DA.isInactive = 0
          AND DA.endDate IS NULL
        ORDER BY DA.startDate DESC, DA.id DESC;

        IF @vDeptId IS NULL
        BEGIN
            DECLARE @vItDeptCode VARCHAR(20) = 'PCNTT';
            SELECT TOP 1 @vItDeptCode = ISNULL(NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), ''), 'PCNTT')
            FROM dbo.SystemSettings
            WHERE settingKey = 'it_department_code';

            SELECT TOP 1 @vDeptId = id FROM dbo.Departments WHERE code = @vItDeptCode;
        END

        IF @vDeptId IS NULL
            SELECT TOP 1 @vDeptId = id FROM dbo.Departments WHERE isInactive = 0 ORDER BY id ASC;
    END

    IF EXISTS (
        SELECT 1
        FROM @pItems I
        LEFT JOIN dbo.PrinterSupplies PS ON PS.id = I.supplyId
        WHERE PS.id IS NULL
    )
        THROW 50001, N'Danh sách vật tư tiêu hao chứa vật tư không tồn tại.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        INSERT INTO dbo.PrinterServiceLogs (
            deviceId, deptId, serviceDate, actionType, pageCounter,
            senderName, technicianId, note, createdByAccountId, isCanceled
        )
        VALUES (
            @pDeviceId,
            @vDeptId,
            @pServiceDate,
            @vAction,
            @pPageCounter,
            NULLIF(LTRIM(RTRIM(@pSenderName)), N''),
            @pTechnicianId,
            NULLIF(LTRIM(RTRIM(@pNote)), N''),
            @pCreatedByAccountId,
            0
        );

        DECLARE @vLogId INT = CAST(SCOPE_IDENTITY() AS INT);

        IF EXISTS (SELECT 1 FROM @pItems)
        BEGIN
            INSERT INTO dbo.PrinterServiceLogItems (serviceLogId, supplyId, quantity)
            SELECT @vLogId, I.supplyId, I.quantity
            FROM @pItems I;

            INSERT INTO dbo.PrinterStockMovements (
                supplyId, movementType, quantityDelta, refType, refId, note, createdByAccountId
            )
            SELECT
                I.supplyId,
                'service_out',
                -I.quantity,
                'service_log',
                @vLogId,
                CONCAT(N'Xuất vật tư dịch vụ máy in ', @vDeviceCode, N' (', @vAction, N')'),
                @pCreatedByAccountId
            FROM @pItems I;

            -- Soft stock deduction: relative update ALLOWING negative stock!
            UPDATE PS
            SET stockQuantity = PS.stockQuantity - I.quantity
            FROM dbo.PrinterSupplies PS
            JOIN @pItems I ON I.supplyId = PS.id;
        END

        EXEC dbo.sp_PrinterProfiles_RecalculateCounters @pDeviceId = @pDeviceId;

        COMMIT TRANSACTION;

        EXEC dbo.sp_PrinterServiceLogs_GetById @pId = @vLogId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterServiceLogs_Cancel
    @pId INT,
    @pCanceledByAccountId INT,
    @pCancelReason NVARCHAR(300)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vReason NVARCHAR(300) = LTRIM(RTRIM(ISNULL(@pCancelReason, N'')));
    IF LEN(@vReason) < 3
        THROW 50001, N'Lý do hủy nhật ký bơm mực/dịch vụ là bắt buộc (tối thiểu 3 ký tự).', 1;

    IF @pCanceledByAccountId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pCanceledByAccountId)
        THROW 50001, N'Tài khoản hủy nhật ký không hợp lệ.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @vIsCanceled BIT;
        DECLARE @vDeviceId INT;

        SELECT
            @vIsCanceled = isCanceled,
            @vDeviceId = deviceId
        FROM dbo.PrinterServiceLogs WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @pId;

        IF @vIsCanceled IS NULL
            THROW 50004, N'Không tìm thấy bản ghi nhật ký dịch vụ máy in.', 1;

        IF @vIsCanceled = 1
            THROW 50009, N'Bản ghi nhật ký dịch vụ này đã được hủy trước đó.', 1;

        UPDATE dbo.PrinterServiceLogs
        SET isCanceled = 1,
            canceledAt = GETDATE(),
            canceledByAccountId = @pCanceledByAccountId,
            cancelReason = @vReason
        WHERE id = @pId;

        IF EXISTS (SELECT 1 FROM dbo.PrinterServiceLogItems WHERE serviceLogId = @pId)
        BEGIN
            INSERT INTO dbo.PrinterStockMovements (
                supplyId, movementType, quantityDelta, refType, refId, note, createdByAccountId
            )
            SELECT
                LI.supplyId,
                'cancel_service',
                LI.quantity,
                'service_log',
                @pId,
                CONCAT(N'Hoàn kho do hủy nhật ký máy in #', @pId, N': ', @vReason),
                @pCanceledByAccountId
            FROM dbo.PrinterServiceLogItems LI
            WHERE LI.serviceLogId = @pId;

            UPDATE PS
            SET stockQuantity = PS.stockQuantity + LI.quantity
            FROM dbo.PrinterSupplies PS
            JOIN dbo.PrinterServiceLogItems LI ON LI.supplyId = PS.id
            WHERE LI.serviceLogId = @pId;
        END

        -- Recalculate refill counters & last dates from remaining active logs
        EXEC dbo.sp_PrinterProfiles_RecalculateCounters @pDeviceId = @vDeviceId;

        COMMIT TRANSACTION;

        EXEC dbo.sp_PrinterServiceLogs_GetById @pId = @pId;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

-- ============================================================================
-- 5. STATS BY DEPARTMENT & TAB 4 DASHBOARD REPORT (sp_Reports_PrinterInk)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_PrinterServiceLogs_GetStatsByDepartment
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        DP.id AS deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        COUNT(1) AS totalServices,
        SUM(CASE WHEN L.actionType = 'refill' THEN 1 ELSE 0 END) AS refillCount,
        SUM(CASE WHEN L.actionType = 'replace_drum' THEN 1 ELSE 0 END) AS replaceDrumCount,
        SUM(CASE WHEN L.actionType = 'replace_cartridge' THEN 1 ELSE 0 END) AS replaceCartridgeCount,
        SUM(CASE WHEN L.actionType IN ('replace_part', 'maintenance') THEN 1 ELSE 0 END) AS otherServiceCount,
        ISNULL(SUM(AGG.totalQty), 0) AS totalSuppliesConsumed
    FROM dbo.PrinterServiceLogs L
    JOIN dbo.Departments DP ON DP.id = L.deptId
    OUTER APPLY (
        SELECT SUM(LI.quantity) AS totalQty
        FROM dbo.PrinterServiceLogItems LI
        WHERE LI.serviceLogId = L.id
    ) AGG
    WHERE L.isCanceled = 0
      AND (@pStartDate IS NULL OR L.serviceDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR L.serviceDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
    GROUP BY DP.id, DP.code, DP.name
    ORDER BY totalServices DESC, DP.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Reports_PrinterInk
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pDeptId INT = NULL,
    @pSupplyType VARCHAR(30) = NULL,
    @pMaxRows INT = 5000
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vSupplyType VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pSupplyType)), ''));
    IF @vSupplyType = 'all' SET @vSupplyType = NULL;
    DECLARE @vMaxRows INT = CASE WHEN @pMaxRows IS NULL OR @pMaxRows < 1 THEN 5000 ELSE @pMaxRows END;

    -- Materialize filtered active log IDs into a lightweight table variable for consistent 5-recordset output
    DECLARE @FilteredLogs TABLE (
        logId INT NOT NULL PRIMARY KEY
    );

    INSERT INTO @FilteredLogs (logId)
    SELECT L.id
    FROM dbo.PrinterServiceLogs L
    WHERE L.isCanceled = 0
      AND (@pStartDate IS NULL OR L.serviceDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR L.serviceDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (@pDeptId IS NULL OR L.deptId = @pDeptId)
      AND (
            @vSupplyType IS NULL
            OR EXISTS (
                SELECT 1
                FROM dbo.PrinterServiceLogItems LI
                JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
                WHERE LI.serviceLogId = L.id
                  AND PS.supplyType = @vSupplyType
            )
          );

    DECLARE @vNegativeStockCount INT = (
        SELECT COUNT(1)
        FROM dbo.PrinterSupplies
        WHERE isInactive = 0 AND stockQuantity < 0
    );

    -- Recordset 1 (kpi)
    SELECT
        COUNT(1) AS totalServices,
        ISNULL(SUM(CASE WHEN L.actionType = 'refill' THEN 1 ELSE 0 END), 0) AS refillCount,
        ISNULL(SUM(CASE WHEN L.actionType = 'replace_drum' THEN 1 ELSE 0 END), 0) AS replaceDrumCount,
        ISNULL(SUM(CASE WHEN L.actionType = 'replace_cartridge' THEN 1 ELSE 0 END), 0) AS replaceCartridgeCount,
        ISNULL((
            SELECT SUM(LI.quantity)
            FROM dbo.PrinterServiceLogItems LI
            JOIN @FilteredLogs FL2 ON FL2.logId = LI.serviceLogId
            JOIN dbo.PrinterSupplies PS2 ON PS2.id = LI.supplyId
            WHERE @vSupplyType IS NULL OR PS2.supplyType = @vSupplyType
        ), 0) AS totalSuppliesConsumed,
        @vNegativeStockCount AS negativeStockSuppliesCount
    FROM @FilteredLogs FL
    JOIN dbo.PrinterServiceLogs L ON L.id = FL.logId;

    -- Recordset 2 (summaryByDept)
    SELECT
        DP.id AS deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        COUNT(1) AS totalServices,
        SUM(CASE WHEN L.actionType = 'refill' THEN 1 ELSE 0 END) AS refillCount,
        SUM(CASE WHEN L.actionType = 'replace_drum' THEN 1 ELSE 0 END) AS replaceDrumCount,
        SUM(CASE WHEN L.actionType = 'replace_cartridge' THEN 1 ELSE 0 END) AS replaceCartridgeCount,
        ISNULL(SUM(AGG.totalQty), 0) AS totalSuppliesConsumed
    FROM @FilteredLogs FL
    JOIN dbo.PrinterServiceLogs L ON L.id = FL.logId
    JOIN dbo.Departments DP ON DP.id = L.deptId
    OUTER APPLY (
        SELECT SUM(LI.quantity) AS totalQty
        FROM dbo.PrinterServiceLogItems LI
        JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
        WHERE LI.serviceLogId = L.id
          AND (@vSupplyType IS NULL OR PS.supplyType = @vSupplyType)
    ) AGG
    GROUP BY DP.id, DP.code, DP.name
    ORDER BY totalServices DESC, DP.name ASC;

    -- Recordset 3 (summaryBySupply)
    SELECT
        PS.id AS supplyId,
        PS.code AS supplyCode,
        PS.name AS supplyName,
        PS.supplyType,
        PS.unit,
        SUM(LI.quantity) AS totalConsumed,
        COUNT(DISTINCT LI.serviceLogId) AS serviceCount,
        PS.stockQuantity AS currentStock,
        PS.minStockThreshold
    FROM @FilteredLogs FL
    JOIN dbo.PrinterServiceLogItems LI ON LI.serviceLogId = FL.logId
    JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
    WHERE @vSupplyType IS NULL OR PS.supplyType = @vSupplyType
    GROUP BY PS.id, PS.code, PS.name, PS.supplyType, PS.unit, PS.stockQuantity, PS.minStockThreshold
    ORDER BY totalConsumed DESC, PS.code ASC;

    -- Recordset 4 (items — up to @vMaxRows)
    SELECT TOP (@vMaxRows)
        L.id AS logId,
        L.serviceDate,
        L.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        L.deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        L.actionType,
        L.pageCounter,
        L.senderName,
        L.technicianId,
        U.name AS technicianName,
        ISNULL(AGG.itemsSummary, N'Không tiêu hao vật tư') AS itemsSummary,
        ISNULL(AGG.totalQty, 0) AS totalSuppliesConsumed,
        L.note
    FROM @FilteredLogs FL
    JOIN dbo.PrinterServiceLogs L ON L.id = FL.logId
    JOIN dbo.Devices D ON D.id = L.deviceId
    JOIN dbo.Departments DP ON DP.id = L.deptId
    LEFT JOIN dbo.Users U ON U.Id = L.technicianId
    OUTER APPLY (
        SELECT
            SUM(LI.quantity) AS totalQty,
            STRING_AGG(CONCAT(PS.name, N' ×', LI.quantity, N' ', PS.unit), N'; ')
                WITHIN GROUP (ORDER BY LI.id ASC) AS itemsSummary
        FROM dbo.PrinterServiceLogItems LI
        JOIN dbo.PrinterSupplies PS ON PS.id = LI.supplyId
        WHERE LI.serviceLogId = L.id
          AND (@vSupplyType IS NULL OR PS.supplyType = @vSupplyType)
    ) AGG
    ORDER BY L.serviceDate DESC, L.id DESC;

    -- Recordset 5 (meta)
    DECLARE @vTotalItems INT = (SELECT COUNT(1) FROM @FilteredLogs);
    SELECT
        @vTotalItems AS totalItems,
        CASE WHEN @vTotalItems > @vMaxRows THEN @vMaxRows ELSE @vTotalItems END AS returnedItems,
        CASE WHEN @vTotalItems > @vMaxRows THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS truncated;
END
GO

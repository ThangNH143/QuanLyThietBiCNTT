/*
  03_sp_devices_units.sql
  Tasks T1.9, T1.10, T1.11 (DATA-SCHEMA.md 2.2, 2.5, 4, 4.1 & IMPLEMENTATION-PLAN.md T1.9–T1.11):
  - Part 1 (T1.9):
    + View dbo.vw_DeviceCurrentStatus (4 usageStatus priorities + warrantyStatus via SystemSettings.warranty_expiring_days)
    + sp_Devices_GetPaged (Group A: recordsets[0]=total, [1]=data + usageStatus, warrantyStatus, currentDept, hardwareSummary, rowVersion)
    + sp_Devices_GetById, sp_Devices_GetAssignable, sp_Devices_GetDropdown
    + sp_Devices_GetProfile360 (5 recordsets: device, hardwareUnits, assignments, repairs, printerLogs)
    + sp_Devices_Create, sp_Devices_Update, sp_Devices_ToggleInactive
    + sp_Devices_Delete (explicit FK checks on Devices_HardwareUnits, DeviceAssignments, Repairs, PrinterProfiles, PrinterServiceLogs -> 50009)
  - Part 2 (T1.10):
    + sp_Devices_SaveWithQuickConfig (@pWarrantyDate, TVP tt_HardwareItem, additive-only hardware generation with UPDLOCK/HOLDLOCK, rowVersion check -> 50010, immediate assignment/transfer)
  - Part 3 (T1.11):
    + sp_HardwareUnits_GetAll (Group A, VARCHAR(60) @pCode, warrantyDate/warrantyStatus, assignedDevice)
    + sp_HardwareUnits_GetDropdown, sp_HardwareUnits_GetById
    + sp_HardwareUnits_Create (VARCHAR(60) code auto-generation with UPDLOCK/HOLDLOCK, nullable serialNumber, warrantyDate)
    + sp_HardwareUnits_Update, sp_HardwareUnits_ToggleStatus
    + sp_HardwareUnits_Delete (explicit FK checks on Devices_HardwareUnits, Repairs, RepairHardwareUnits -> 50009)
    + sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged (Group A), _GetDevicesWithoutHardware,
      _GetForCreate, _GetForEdit, _GetAssigned
    + sp_DeviceHardwareUnits_UpdateAssigned (Diff algorithm preserving attachedDate, soft-detach with detachedDate, blocks detaching units under open repair -> 50009)
    + sp_DeviceHardwareUnits_Detach (soft-detach setting isInactive=1 & detachedDate=GETDATE(), blocks when under open repair -> 50009)
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- PART 1 (T1.9): VIEW dbo.vw_DeviceCurrentStatus & DEVICE READ/DELETE/360 SPs
-- ============================================================================

CREATE OR ALTER VIEW dbo.vw_DeviceCurrentStatus
AS
SELECT
    D.id,
    D.code,
    D.name,
    D.deviceTypeId,
    DT.code AS deviceTypeCode,
    DT.name AS deviceTypeName,
    DT.isPrinter,
    D.purchaseDate,
    D.warrantyDate,
    D.note,
    D.isInactive,
    D.rowVersion,
    DA.id AS currentAssignmentId,
    DA.deptId AS currentDeptId,
    DP.code AS currentDeptCode,
    DP.name AS currentDeptName,
    DA.startDate AS currentAssignmentStartDate,
    CASE
        WHEN REP.activeRepairCount > 0 THEN CAST(1 AS BIT)
        ELSE CAST(0 AS BIT)
    END AS isUnderRepair,
    -- Priority (PRD 4.2): inactive > under_repair > in_use > in_stock
    CASE
        WHEN D.isInactive = 1 THEN 'inactive'
        WHEN REP.activeRepairCount > 0 THEN 'under_repair'
        WHEN DA.id IS NOT NULL THEN 'in_use'
        ELSE 'in_stock'
    END AS usageStatus,
    -- warrantyStatus (DATA-SCHEMA 2.5): none | expired | expiring | valid
    CASE
        WHEN D.warrantyDate IS NULL THEN 'none'
        WHEN CAST(D.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
        WHEN CAST(D.warrantyDate AS DATE) <= DATEADD(
                DAY,
                ISNULL(W.expiringDays, 30),
                CAST(GETDATE() AS DATE)
             ) THEN 'expiring'
        ELSE 'valid'
    END AS warrantyStatus
FROM dbo.Devices D
LEFT JOIN dbo.DeviceTypes DT
    ON DT.id = D.deviceTypeId
LEFT JOIN dbo.DeviceAssignments DA
    ON DA.deviceId = D.id
   AND DA.isInactive = 0
   AND DA.endDate IS NULL
LEFT JOIN dbo.Departments DP
    ON DP.id = DA.deptId
OUTER APPLY (
    SELECT COUNT(1) AS activeRepairCount
    FROM dbo.Repairs R
    WHERE R.deviceId = D.id
      AND R.isInactive = 0
      AND R.status IN ('opened', 'in-progress')
) REP
OUTER APPLY (
    SELECT TOP 1 TRY_CAST(SS.settingValue AS INT) AS expiringDays
    FROM dbo.SystemSettings SS
    WHERE SS.settingKey = 'warranty_expiring_days'
) W;
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_GetPaged
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pFilterStatus VARCHAR(10) = 'all', -- 'active', 'inactive', 'all'
    @pCode NVARCHAR(50) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pDeviceTypeId INT = NULL,
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pDeptId INT = NULL,
    @pUsageStatus VARCHAR(20) = NULL,
    @pWarrantyStatus VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(10) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilterStatus)), ''), 'all'));
    DECLARE @vUsageStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pUsageStatus)), ''));
    DECLARE @vWarrantyStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pWarrantyStatus)), ''));

    IF @vUsageStatus = 'all' SET @vUsageStatus = NULL;
    IF @vWarrantyStatus = 'all' SET @vWarrantyStatus = NULL;

    DECLARE @vCodePattern NVARCHAR(60) = NULL;
    DECLARE @vNamePattern NVARCHAR(110) = NULL;

    IF @pCode IS NOT NULL AND LTRIM(RTRIM(@pCode)) <> N''
        SET @vCodePattern = CASE
            WHEN CHARINDEX(N'%', @pCode) > 0 THEN @pCode
            ELSE N'%' + LTRIM(RTRIM(@pCode)) + N'%'
        END;

    IF @pName IS NOT NULL AND LTRIM(RTRIM(@pName)) <> N''
        SET @vNamePattern = CASE
            WHEN CHARINDEX(N'%', @pName) > 0 THEN @pName
            ELSE N'%' + LTRIM(RTRIM(@pName)) + N'%'
        END;

    -- Materialize matching devices ONCE so total count and paginated slice avoid scanning vw_DeviceCurrentStatus twice
    SELECT
        V.id,
        V.code,
        V.name,
        V.deviceTypeId,
        V.purchaseDate,
        V.note,
        V.isInactive,
        V.warrantyDate,
        V.rowVersion,
        V.deviceTypeName,
        V.deviceTypeCode,
        V.isPrinter,
        V.currentAssignmentId,
        V.currentDeptId,
        V.currentDeptCode,
        V.currentDeptName,
        V.currentAssignmentStartDate,
        V.isUnderRepair,
        V.usageStatus,
        V.warrantyStatus
    INTO #MatchedDevices
    FROM dbo.vw_DeviceCurrentStatus V
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND V.isInactive = 0)
           OR (@vFilter = 'inactive' AND V.isInactive = 1))
      AND (@vCodePattern IS NULL OR V.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR V.name LIKE @vNamePattern)
      AND (@pDeviceTypeId IS NULL OR V.deviceTypeId = @pDeviceTypeId)
      AND (@pStartDate IS NULL OR V.purchaseDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR V.purchaseDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (@pDeptId IS NULL OR V.currentDeptId = @pDeptId)
      AND (@vUsageStatus IS NULL OR V.usageStatus = @vUsageStatus)
      AND (@vWarrantyStatus IS NULL OR V.warrantyStatus = @vWarrantyStatus);

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(id) AS total, COUNT(id) AS totalItems
    FROM #MatchedDevices;

    -- Paginate matching devices first so OUTER APPLY STRING_AGG runs only on @vLimit rows instead of full table
    ;WITH PageRows AS (
        SELECT
            M.id,
            M.code,
            M.name,
            M.deviceTypeId,
            M.purchaseDate,
            M.note,
            M.isInactive,
            M.warrantyDate,
            M.rowVersion,
            M.deviceTypeName,
            M.deviceTypeCode,
            M.isPrinter,
            M.currentAssignmentId,
            M.currentDeptId,
            M.currentDeptCode,
            M.currentDeptName,
            M.currentAssignmentStartDate,
            M.isUnderRepair,
            M.usageStatus,
            M.warrantyStatus
        FROM #MatchedDevices M
        ORDER BY M.id DESC
        OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY
    )
    SELECT
        P.id,
        P.code,
        P.name,
        P.deviceTypeId,
        P.purchaseDate,
        P.note,
        P.isInactive,
        P.warrantyDate,
        P.rowVersion,
        P.deviceTypeName,
        P.deviceTypeCode,
        P.isPrinter,
        P.currentAssignmentId,
        P.currentDeptId,
        P.currentDeptCode,
        P.currentDeptName,
        P.currentAssignmentStartDate,
        P.isUnderRepair,
        P.usageStatus,
        P.warrantyStatus,
        ISNULL(HW.hardwareSummary, N'') AS hardwareSummary,
        ISNULL(HW.hardwareCount, 0) AS hardwareCount
    FROM PageRows P
    OUTER APPLY (
        SELECT
            STRING_AGG(
                CONCAT(H.name, CASE WHEN HU.code IS NOT NULL THEN CONCAT(N' (', HU.code, N')') ELSE N'' END),
                N', '
            ) WITHIN GROUP (ORDER BY H.name ASC, HU.id ASC) AS hardwareSummary,
            COUNT(1) AS hardwareCount
        FROM dbo.Devices_HardwareUnits DH
        JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
        JOIN dbo.Hardwares H ON H.id = HU.hardwareId
        WHERE DH.deviceId = P.id
          AND DH.isInactive = 0
    ) HW
    ORDER BY P.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        V.id,
        V.code,
        V.name,
        V.deviceTypeId,
        V.deviceTypeCode,
        V.deviceTypeName,
        V.isPrinter,
        V.purchaseDate,
        V.warrantyDate,
        V.note,
        V.isInactive,
        V.rowVersion,
        V.currentAssignmentId,
        V.currentDeptId,
        V.currentDeptCode,
        V.currentDeptName,
        V.currentAssignmentStartDate,
        V.isUnderRepair,
        V.usageStatus,
        V.warrantyStatus
    FROM dbo.vw_DeviceCurrentStatus V
    WHERE V.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_GetAssignable
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        V.id,
        V.code AS deviceCode,
        V.name AS deviceName,
        V.deviceTypeName AS deviceType,
        V.code,
        V.name,
        V.deviceTypeId,
        V.deviceTypeName,
        V.isPrinter,
        V.usageStatus
    FROM dbo.vw_DeviceCurrentStatus V
    WHERE V.usageStatus = 'in_stock'
       OR (@pIncludeId IS NOT NULL AND V.id = @pIncludeId)
    ORDER BY V.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_GetDropdown
    @pAvailableForAssign BIT = 0,
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        V.id,
        V.code,
        V.name,
        V.code AS deviceCode,
        V.name AS deviceName,
        V.deviceTypeId,
        V.deviceTypeCode,
        V.deviceTypeName,
        V.isPrinter,
        V.currentDeptId,
        V.currentDeptName,
        V.usageStatus,
        V.warrantyStatus
    FROM dbo.vw_DeviceCurrentStatus V
    WHERE (
            V.isInactive = 0
            AND (@pAvailableForAssign = 0 OR V.usageStatus = 'in_stock')
          )
       OR (@pIncludeId IS NOT NULL AND V.id = @pIncludeId)
    ORDER BY V.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_GetProfile360
    @pDeviceId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pDeviceId)
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    DECLARE @vExpiringDays INT = 30;
    SELECT TOP 1 @vExpiringDays = ISNULL(TRY_CAST(settingValue AS INT), 30)
    FROM dbo.SystemSettings
    WHERE settingKey = 'warranty_expiring_days';

    -- Recordset 1 (device): Full device status + hardware summary + printer profile if any
    SELECT
        V.id,
        V.code,
        V.name,
        V.deviceTypeId,
        V.deviceTypeCode,
        V.deviceTypeName,
        V.isPrinter,
        V.purchaseDate,
        V.warrantyDate,
        V.note,
        V.isInactive,
        V.rowVersion,
        V.currentAssignmentId,
        V.currentDeptId,
        V.currentDeptCode,
        V.currentDeptName,
        V.currentAssignmentStartDate,
        V.isUnderRepair,
        V.usageStatus,
        V.warrantyStatus,
        ISNULL(HW.hardwareSummary, N'') AS hardwareSummary,
        PP.cartridgeSupplyId,
        PS.code AS cartridgeSupplyCode,
        PS.name AS cartridgeSupplyName,
        PP.ipAddress AS printerIpAddress,
        PP.connectionType AS printerConnectionType,
        PP.refillCountSinceNewCartridge,
        PP.refillCountSinceNewDrum,
        PP.lastRefillDate,
        PP.lastDrumReplaceDate,
        PP.lastCartridgeReplaceDate,
        PP.note AS printerProfileNote
    FROM dbo.vw_DeviceCurrentStatus V
    LEFT JOIN dbo.PrinterProfiles PP ON PP.deviceId = V.id
    LEFT JOIN dbo.PrinterSupplies PS ON PS.id = PP.cartridgeSupplyId
    OUTER APPLY (
        SELECT
            STRING_AGG(
                CONCAT(H.name, CASE WHEN HU.code IS NOT NULL THEN CONCAT(N' (', HU.code, N')') ELSE N'' END),
                N', '
            ) WITHIN GROUP (ORDER BY H.name ASC, HU.id ASC) AS hardwareSummary
        FROM dbo.Devices_HardwareUnits DH
        JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
        JOIN dbo.Hardwares H ON H.id = HU.hardwareId
        WHERE DH.deviceId = V.id
          AND DH.isInactive = 0
    ) HW
    WHERE V.id = @pDeviceId;

    -- Recordset 2 (hardwareUnits): Active and historical hardware units attached to this device
    SELECT
        DH.id AS linkId,
        DH.deviceId,
        HU.id AS hardwareUnitId,
        HU.id,
        HU.code,
        HU.serialNumber,
        HU.hardwareId,
        H.code AS hardwareCode,
        H.name AS hardwareName,
        H.hardwareTypeId,
        HT.code AS hardwareTypeCode,
        HT.name AS hardwareTypeName,
        HU.purchaseDate,
        HU.warrantyDate,
        HU.note,
        HU.isInactive AS unitIsInactive,
        DH.isInactive AS isDetached,
        DH.isInactive,
        DH.attachedDate,
        DH.detachedDate,
        CASE
            WHEN HU.warrantyDate IS NULL THEN 'none'
            WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.deviceId = @pDeviceId
                  AND R.isInactive = 0
                  AND R.status IN ('opened', 'in-progress')
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            ) THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
        END AS isUnderRepair
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    LEFT JOIN dbo.HardwareTypes HT ON HT.id = H.hardwareTypeId
    WHERE DH.deviceId = @pDeviceId
    ORDER BY DH.isInactive ASC, ISNULL(DH.attachedDate, HU.purchaseDate) DESC, DH.id DESC;

    -- Recordset 3 (assignments): Assignment & transfer history
    SELECT
        DA.id,
        DA.deviceId,
        DA.deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        DA.startDate,
        DA.endDate,
        DA.note,
        DA.isInactive,
        DA.rowVersion
    FROM dbo.DeviceAssignments DA
    JOIN dbo.Departments DP ON DP.id = DA.deptId
    WHERE DA.deviceId = @pDeviceId
    ORDER BY CASE WHEN DA.isInactive = 0 AND DA.endDate IS NULL THEN 0 ELSE 1 END ASC,
             DA.startDate DESC,
             DA.id DESC;

    -- Recordset 4 (repairs): Repair tickets with aggregated hardware units
    SELECT
        R.id,
        R.deviceId,
        R.brokenDate,
        R.repairDate,
        R.status,
        R.note,
        R.userCreateName,
        R.userResolveId,
        U.name AS userResolveName,
        R.rowVersion,
        COALESCE(RHU_AGG.hardwareSummary, CASE WHEN H_SINGLE.name IS NOT NULL THEN CONCAT(H_SINGLE.name, N' (', HU_SINGLE.code, N')') ELSE NULL END, N'Toàn bộ thiết bị') AS hardwareSummary,
        RD.damageDescription,
        RD.repairContent,
        RD.repairMethod,
        RD.estimatedCost,
        RD.expectedRepairHours,
        RD.actualRepairHours
    FROM dbo.Repairs R
    LEFT JOIN dbo.Users U ON U.Id = R.userResolveId
    LEFT JOIN dbo.HardwareUnits HU_SINGLE ON HU_SINGLE.id = R.hardwareUnitId
    LEFT JOIN dbo.Hardwares H_SINGLE ON H_SINGLE.id = HU_SINGLE.hardwareId
    LEFT JOIN dbo.RepairReportDetails RD ON RD.repairId = R.id
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(H2.name, N' (', HU2.code, N')'), N', ')
                WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareSummary
        FROM dbo.RepairHardwareUnits RHU
        JOIN dbo.HardwareUnits HU2 ON HU2.id = RHU.hardwareUnitId
        JOIN dbo.Hardwares H2 ON H2.id = HU2.hardwareId
        WHERE RHU.repairId = R.id
    ) RHU_AGG
    WHERE R.deviceId = @pDeviceId
      AND R.isInactive = 0
    ORDER BY R.brokenDate DESC, R.id DESC;

    -- Recordset 5 (printerLogs): Printer service logs (empty for non-printers)
    SELECT
        PSL.id,
        PSL.deviceId,
        PSL.deptId,
        DP.code AS deptCode,
        DP.name AS deptName,
        PSL.serviceDate,
        PSL.actionType,
        PSL.pageCounter,
        PSL.senderName,
        PSL.technicianId,
        U.name AS technicianName,
        PSL.note,
        PSL.createdByAccountId,
        PSL.createdAt,
        PSL.isCanceled,
        PSL.canceledAt,
        PSL.cancelReason,
        ISNULL(SUP_AGG.suppliesSummary, N'') AS suppliesSummary
    FROM dbo.PrinterServiceLogs PSL
    LEFT JOIN dbo.Departments DP ON DP.id = PSL.deptId
    LEFT JOIN dbo.Users U ON U.Id = PSL.technicianId
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(PS.name, N' x', PSLI.quantity), N', ')
                WITHIN GROUP (ORDER BY PS.name ASC) AS suppliesSummary
        FROM dbo.PrinterServiceLogItems PSLI
        JOIN dbo.PrinterSupplies PS ON PS.id = PSLI.supplyId
        WHERE PSLI.serviceLogId = PSL.id
    ) SUP_AGG
    WHERE PSL.deviceId = @pDeviceId
    ORDER BY PSL.serviceDate DESC, PSL.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_Create
    @pCode VARCHAR(50),
    @pName NVARCHAR(200),
    @pDeviceTypeId INT,
    @pPurchaseDate DATETIME,
    @pNote NVARCHAR(200) = NULL,
    @pWarrantyDate DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N'' OR @pPurchaseDate IS NULL
        THROW 50001, N'Mã, tên thiết bị và ngày mua là bắt buộc.', 1;

    IF @pDeviceTypeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pDeviceTypeId)
        THROW 50001, N'Loại thiết bị không tồn tại.', 1;

    IF @pWarrantyDate IS NOT NULL AND @pWarrantyDate < @pPurchaseDate
        THROW 50001, N'Hạn bảo hành không được nhỏ hơn ngày mua.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Devices WHERE code = @vCode)
        THROW 50009, N'Mã thiết bị đã tồn tại.', 1;

    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, warrantyDate, note, isInactive)
    VALUES (@vCode, @vName, @pDeviceTypeId, @pPurchaseDate, @pWarrantyDate, @pNote, 0);

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        D.id,
        D.code,
        D.name,
        D.deviceTypeId,
        D.purchaseDate,
        D.warrantyDate,
        D.note,
        D.isInactive,
        D.rowVersion
    FROM dbo.Devices D
    WHERE D.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_Update
    @pId INT,
    @pCode VARCHAR(50),
    @pName NVARCHAR(200),
    @pDeviceTypeId INT,
    @pPurchaseDate DATETIME,
    @pNote NVARCHAR(200) = NULL,
    @pWarrantyDate DATETIME = NULL,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCurrentRv BINARY(8);
    SELECT @vCurrentRv = rowVersion FROM dbo.Devices WHERE id = @pId;

    IF @vCurrentRv IS NULL
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
        THROW 50010, N'Thiết bị đã được người khác cập nhật. Vui lòng tải lại.', 1;

    DECLARE @vCode VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N'' OR @pPurchaseDate IS NULL
        THROW 50001, N'Mã, tên thiết bị và ngày mua là bắt buộc.', 1;

    IF @pDeviceTypeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pDeviceTypeId)
        THROW 50001, N'Loại thiết bị không tồn tại.', 1;

    IF @pWarrantyDate IS NOT NULL AND @pWarrantyDate < @pPurchaseDate
        THROW 50001, N'Hạn bảo hành không được nhỏ hơn ngày mua.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Devices WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã thiết bị đã tồn tại.', 1;

    UPDATE dbo.Devices
    SET code = @vCode,
        name = @vName,
        deviceTypeId = @pDeviceTypeId,
        purchaseDate = @pPurchaseDate,
        warrantyDate = COALESCE(@pWarrantyDate, warrantyDate),
        note = @pNote
    WHERE id = @pId;

    SELECT
        D.id,
        D.code,
        D.name,
        D.deviceTypeId,
        D.purchaseDate,
        D.warrantyDate,
        D.note,
        D.isInactive,
        D.rowVersion
    FROM dbo.Devices D
    WHERE D.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_ToggleInactive
    @pId INT,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCurrentRv BINARY(8);
    SELECT @vCurrentRv = rowVersion FROM dbo.Devices WHERE id = @pId;

    IF @vCurrentRv IS NULL
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
        THROW 50010, N'Thiết bị đã được người khác cập nhật. Vui lòng tải lại.', 1;

    UPDATE dbo.Devices
    SET isInactive = CASE WHEN isInactive = 0 THEN 1 ELSE 0 END
    WHERE id = @pId;

    SELECT
        D.id,
        D.code,
        D.name,
        D.isInactive,
        D.rowVersion
    FROM dbo.Devices D
    WHERE D.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pId)
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Devices_HardwareUnits WHERE deviceId = @pId)
        THROW 50009, N'Không thể xóa: Thiết bị đang có cấu hình hoặc lịch sử gắn linh kiện.', 1;

    IF EXISTS (SELECT 1 FROM dbo.DeviceAssignments WHERE deviceId = @pId)
        THROW 50009, N'Không thể xóa: Thiết bị đã có lịch sử bàn giao.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Repairs WHERE deviceId = @pId)
        THROW 50009, N'Không thể xóa: Thiết bị đã có phiếu sửa chữa liên kết.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterProfiles WHERE deviceId = @pId)
        THROW 50009, N'Không thể xóa: Thiết bị đang có hồ sơ kỹ thuật máy in.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterServiceLogs WHERE deviceId = @pId)
        THROW 50009, N'Không thể xóa: Thiết bị đã có nhật ký dịch vụ máy in.', 1;

    DELETE FROM dbo.Devices
    WHERE id = @pId;
END
GO

-- ============================================================================
-- PART 2 (T1.10): sp_Devices_SaveWithQuickConfig (1-Step Quick Hardware Config)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Devices_SaveWithQuickConfig
    @pId INT = NULL,
    @pCode VARCHAR(50),
    @pName NVARCHAR(200),
    @pDeviceTypeId INT,
    @pPurchaseDate DATETIME,
    @pWarrantyDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pDeptId INT = NULL,
    @pHardwareItems dbo.tt_HardwareItem READONLY,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));
    DECLARE @vDeviceId INT = @pId;

    IF @vCode = '' OR @vName = N'' OR @pPurchaseDate IS NULL
        THROW 50001, N'Mã, tên thiết bị và ngày mua không được để trống.', 1;

    IF @pDeviceTypeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pDeviceTypeId)
        THROW 50001, N'Loại thiết bị không tồn tại.', 1;

    IF @pWarrantyDate IS NOT NULL AND @pWarrantyDate < @pPurchaseDate
        THROW 50001, N'Hạn bảo hành không được nhỏ hơn ngày mua.', 1;

    IF @pDeptId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pDeptId AND isInactive = 0)
        THROW 50001, N'Khoa/Phòng bàn giao không tồn tại hoặc đang tạm ngưng.', 1;

    IF EXISTS (
        SELECT 1
        FROM @pHardwareItems HI
        LEFT JOIN dbo.Hardwares H ON H.id = HI.hardwareId
        WHERE H.id IS NULL OR HI.qty < 1 OR HI.qty > 20
    )
        THROW 50001, N'Danh sách mẫu linh kiện cấu hình nhanh không hợp lệ.', 1;

    DECLARE @CreatedUnits TABLE (
        id INT NOT NULL PRIMARY KEY,
        code VARCHAR(60) NOT NULL,
        hardwareId INT NOT NULL,
        hardwareCode VARCHAR(10) NOT NULL,
        hardwareName NVARCHAR(200) NOT NULL,
        purchaseDate DATETIME NOT NULL,
        warrantyDate DATETIME NULL
    );

    DECLARE @Warnings TABLE (
        id INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        warningCode VARCHAR(40) NOT NULL,
        hardwareId INT NULL,
        message NVARCHAR(400) NOT NULL
    );

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @vDeviceId IS NULL
        BEGIN
            -- CREATE mode
            IF EXISTS (SELECT 1 FROM dbo.Devices WITH (UPDLOCK, HOLDLOCK) WHERE code = @vCode)
                THROW 50009, N'Mã thiết bị đã tồn tại.', 1;

            INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, warrantyDate, note, isInactive)
            VALUES (@vCode, @vName, @pDeviceTypeId, @pPurchaseDate, @pWarrantyDate, @pNote, 0);

            SET @vDeviceId = CAST(SCOPE_IDENTITY() AS INT);
        END
        ELSE
        BEGIN
            -- UPDATE mode
            DECLARE @vCurrentRv BINARY(8);
            SELECT @vCurrentRv = rowVersion
            FROM dbo.Devices WITH (UPDLOCK, HOLDLOCK)
            WHERE id = @vDeviceId;

            IF @vCurrentRv IS NULL
                THROW 50004, N'Không tìm thấy thiết bị.', 1;

            IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
                THROW 50010, N'Thiết bị đã được người khác cập nhật. Vui lòng tải lại.', 1;

            IF EXISTS (SELECT 1 FROM dbo.Devices WITH (UPDLOCK, HOLDLOCK) WHERE code = @vCode AND id <> @vDeviceId)
                THROW 50009, N'Mã thiết bị đã tồn tại.', 1;

            UPDATE dbo.Devices
            SET code = @vCode,
                name = @vName,
                deviceTypeId = @pDeviceTypeId,
                purchaseDate = @pPurchaseDate,
                warrantyDate = @pWarrantyDate,
                note = @pNote
            WHERE id = @vDeviceId;
        END

        -- Process Quick Config hardware items (Additive-only: only add missing quantity, never auto-detach)
        DECLARE @WorkItems TABLE (
            rowNum INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
            hardwareId INT NOT NULL,
            hardwareCode VARCHAR(10) NOT NULL,
            hardwareName NVARCHAR(200) NOT NULL,
            requestedQty INT NOT NULL
        );

        INSERT INTO @WorkItems (hardwareId, hardwareCode, hardwareName, requestedQty)
        SELECT HI.hardwareId, H.code, H.name, HI.qty
        FROM @pHardwareItems HI
        JOIN dbo.Hardwares H ON H.id = HI.hardwareId
        ORDER BY HI.hardwareId ASC;

        DECLARE @vIdx INT = 1;
        DECLARE @vTotalItems INT = (SELECT COUNT(1) FROM @WorkItems);

        WHILE @vIdx <= @vTotalItems
        BEGIN
            DECLARE @vHwId INT;
            DECLARE @vHwCode VARCHAR(10);
            DECLARE @vHwName NVARCHAR(200);
            DECLARE @vReqQty INT;
            DECLARE @vCurrQty INT = 0;

            SELECT
                @vHwId = hardwareId,
                @vHwCode = LTRIM(RTRIM(hardwareCode)),
                @vHwName = hardwareName,
                @vReqQty = requestedQty
            FROM @WorkItems
            WHERE rowNum = @vIdx;

            SELECT @vCurrQty = COUNT(1)
            FROM dbo.Devices_HardwareUnits DH
            JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
            WHERE DH.deviceId = @vDeviceId
              AND DH.isInactive = 0
              AND HU.hardwareId = @vHwId;

            IF @vReqQty < @vCurrQty
            BEGIN
                INSERT INTO @Warnings (warningCode, hardwareId, message)
                VALUES (
                    'KEEP_EXISTING_UNITS',
                    @vHwId,
                    CONCAT(
                        N'Mẫu linh kiện ', @vHwName, N' (', @vHwCode, N') đang gắn ',
                        @vCurrQty, N' cái (> ', @vReqQty,
                        N' yêu cầu); hệ thống giữ nguyên không tự gỡ.'
                    )
                );
            END
            ELSE IF @vReqQty > @vCurrQty
            BEGIN
                DECLARE @vToAdd INT = @vReqQty - @vCurrQty;
                DECLARE @vAddStep INT = 1;
                DECLARE @vSeq INT = @vCurrQty;

                WHILE @vAddStep <= @vToAdd
                BEGIN
                    SET @vSeq = @vSeq + 1;
                    DECLARE @vSeqStr VARCHAR(10) = CASE
                        WHEN @vSeq < 10 THEN '0' + CAST(@vSeq AS VARCHAR(10))
                        ELSE CAST(@vSeq AS VARCHAR(10))
                    END;

                    DECLARE @vCandidate VARCHAR(100) = CONCAT(@vCode, '-', @vHwCode, '-', @vSeqStr);
                    DECLARE @vNewUnitId INT = NULL;
                    DECLARE @vFinalUnitCode VARCHAR(60) = NULL;

                    IF LEN(@vCandidate) <= 60
                    BEGIN
                        WHILE EXISTS (
                            SELECT 1
                            FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK)
                            WHERE code = @vCandidate
                        )
                        BEGIN
                            SET @vSeq = @vSeq + 1;
                            SET @vSeqStr = CASE
                                WHEN @vSeq < 10 THEN '0' + CAST(@vSeq AS VARCHAR(10))
                                ELSE CAST(@vSeq AS VARCHAR(10))
                            END;
                            SET @vCandidate = CONCAT(@vCode, '-', @vHwCode, '-', @vSeqStr);
                            IF LEN(@vCandidate) > 60
                                BREAK;
                        END
                    END

                    IF LEN(@vCandidate) <= 60
                    BEGIN
                        SET @vFinalUnitCode = CAST(@vCandidate AS VARCHAR(60));
                        INSERT INTO dbo.HardwareUnits (
                            code, hardwareId, serialNumber, purchaseDate, warrantyDate, note, isInactive
                        )
                        VALUES (
                            @vFinalUnitCode,
                            @vHwId,
                            NULL,
                            @pPurchaseDate,
                            @pWarrantyDate,
                            CONCAT(N'Tự sinh từ Quick Config thiết bị ', @vCode),
                            0
                        );
                        SET @vNewUnitId = CAST(SCOPE_IDENTITY() AS INT);
                    END
                    ELSE
                    BEGIN
                        -- Fallback to LK-<id> when <DeviceCode>-<HardwareCode>-<STT> exceeds 60 chars
                        DECLARE @vTmpCode VARCHAR(60) = CONCAT('TMP-', CONVERT(VARCHAR(36), NEWID()));
                        INSERT INTO dbo.HardwareUnits (
                            code, hardwareId, serialNumber, purchaseDate, warrantyDate, note, isInactive
                        )
                        VALUES (
                            @vTmpCode,
                            @vHwId,
                            NULL,
                            @pPurchaseDate,
                            @pWarrantyDate,
                            CONCAT(N'Tự sinh từ Quick Config thiết bị ', @vCode),
                            0
                        );
                        SET @vNewUnitId = CAST(SCOPE_IDENTITY() AS INT);
                        SET @vFinalUnitCode = CONCAT('LK-', CAST(@vNewUnitId AS VARCHAR(20)));

                        UPDATE dbo.HardwareUnits
                        SET code = @vFinalUnitCode
                        WHERE id = @vNewUnitId;
                    END

                    INSERT INTO dbo.Devices_HardwareUnits (
                        deviceId, hardwareUnitId, isInactive, attachedDate, detachedDate
                    )
                    VALUES (
                        @vDeviceId, @vNewUnitId, 0, GETDATE(), NULL
                    );

                    INSERT INTO @CreatedUnits (
                        id, code, hardwareId, hardwareCode, hardwareName, purchaseDate, warrantyDate
                    )
                    VALUES (
                        @vNewUnitId, @vFinalUnitCode, @vHwId, @vHwCode, @vHwName, @pPurchaseDate, @pWarrantyDate
                    );

                    SET @vAddStep = @vAddStep + 1;
                END
            END

            SET @vIdx = @vIdx + 1;
        END

        -- Optional department assignment / transfer in the same transaction
        IF @pDeptId IS NOT NULL
        BEGIN
            DECLARE @vActiveAssignId INT = NULL;
            DECLARE @vActiveDeptId INT = NULL;

            SELECT TOP 1
                @vActiveAssignId = DA.id,
                @vActiveDeptId = DA.deptId
            FROM dbo.DeviceAssignments DA WITH (UPDLOCK, HOLDLOCK)
            WHERE DA.deviceId = @vDeviceId
              AND DA.isInactive = 0
              AND DA.endDate IS NULL;

            IF @vActiveAssignId IS NULL
            BEGIN
                INSERT INTO dbo.DeviceAssignments (
                    deviceId, deptId, startDate, endDate, note, isInactive
                )
                VALUES (
                    @vDeviceId, @pDeptId, GETDATE(), NULL, N'Bàn giao từ cấu hình nhanh thiết bị', 0
                );
            END
            ELSE IF @vActiveDeptId <> @pDeptId
            BEGIN
                UPDATE dbo.DeviceAssignments
                SET endDate = GETDATE(),
                    isInactive = 1
                WHERE id = @vActiveAssignId;

                INSERT INTO dbo.DeviceAssignments (
                    deviceId, deptId, startDate, endDate, note, isInactive
                )
                VALUES (
                    @vDeviceId, @pDeptId, GETDATE(), NULL, N'Luân chuyển từ cấu hình nhanh thiết bị', 0
                );
            END
        END

        COMMIT TRANSACTION;

        DECLARE @vCreatedCount INT = (SELECT COUNT(1) FROM @CreatedUnits);
        DECLARE @vWarningSummary NVARCHAR(MAX) = (
            SELECT STRING_AGG(message, N' | ') WITHIN GROUP (ORDER BY id ASC)
            FROM @Warnings
        );

        -- Recordset 1: Device status & summary
        SELECT
            V.id,
            V.id AS newId,
            V.code,
            V.name,
            V.deviceTypeId,
            V.deviceTypeCode,
            V.deviceTypeName,
            V.isPrinter,
            V.purchaseDate,
            V.warrantyDate,
            V.note,
            V.isInactive,
            V.rowVersion,
            V.currentAssignmentId,
            V.currentDeptId,
            V.currentDeptCode,
            V.currentDeptName,
            V.isUnderRepair,
            V.usageStatus,
            V.warrantyStatus,
            @vCreatedCount AS createdUnitsCount,
            @vWarningSummary AS warningsSummary
        FROM dbo.vw_DeviceCurrentStatus V
        WHERE V.id = @vDeviceId;

        -- Recordset 2: Newly created HardwareUnits
        SELECT
            id,
            code,
            hardwareId,
            hardwareCode,
            hardwareName,
            purchaseDate,
            warrantyDate
        FROM @CreatedUnits
        ORDER BY id ASC;

        -- Recordset 3: Additive-only warnings
        SELECT
            id,
            warningCode,
            hardwareId,
            message
        FROM @Warnings
        ORDER BY id ASC;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;
        THROW;
    END CATCH
END
GO

-- ============================================================================
-- PART 3 (T1.11): HARDWARE UNITS & DIFF ATTACH/DETACH SPs
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_GetAll
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pCode VARCHAR(60) = NULL,
    @pSerialNumber VARCHAR(100) = NULL,
    @pHardwareName NVARCHAR(100) = NULL,
    @pStartDate DATETIME = NULL,
    @pEndDate DATETIME = NULL,
    @pFilter VARCHAR(20) = NULL,
    @pHardwareId INT = NULL,
    @pHardwareTypeId INT = NULL,
    @pWarrantyStatus VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(20) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilter)), ''), 'all'));
    DECLARE @vWarrantyFilter VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pWarrantyStatus)), ''));
    IF @vWarrantyFilter = 'all' SET @vWarrantyFilter = NULL;

    DECLARE @vCodePattern VARCHAR(70) = NULL;
    DECLARE @vSerialPattern VARCHAR(110) = NULL;
    DECLARE @vHwNamePattern NVARCHAR(110) = NULL;

    IF @pCode IS NOT NULL AND LTRIM(RTRIM(@pCode)) <> ''
        SET @vCodePattern = CASE
            WHEN CHARINDEX('%', @pCode) > 0 THEN @pCode
            ELSE '%' + LTRIM(RTRIM(@pCode)) + '%'
        END;

    IF @pSerialNumber IS NOT NULL AND LTRIM(RTRIM(@pSerialNumber)) <> ''
        SET @vSerialPattern = CASE
            WHEN CHARINDEX('%', @pSerialNumber) > 0 THEN @pSerialNumber
            ELSE '%' + LTRIM(RTRIM(@pSerialNumber)) + '%'
        END;

    IF @pHardwareName IS NOT NULL AND LTRIM(RTRIM(@pHardwareName)) <> N''
        SET @vHwNamePattern = CASE
            WHEN CHARINDEX(N'%', @pHardwareName) > 0 THEN @pHardwareName
            ELSE N'%' + LTRIM(RTRIM(@pHardwareName)) + N'%'
        END;

    DECLARE @vExpiringDays INT = 30;
    SELECT TOP 1 @vExpiringDays = ISNULL(TRY_CAST(settingValue AS INT), 30)
    FROM dbo.SystemSettings
    WHERE settingKey = 'warranty_expiring_days';

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(HU.id) AS total, COUNT(HU.id) AS totalItems
    FROM dbo.HardwareUnits HU
    JOIN dbo.Hardwares H ON HU.hardwareId = H.id
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND HU.isInactive = 0)
           OR (@vFilter = 'inactive' AND HU.isInactive = 1))
      AND (@vCodePattern IS NULL OR HU.code LIKE @vCodePattern)
      AND (@vSerialPattern IS NULL OR ISNULL(HU.serialNumber, '') LIKE @vSerialPattern)
      AND (@vHwNamePattern IS NULL OR H.name LIKE @vHwNamePattern)
      AND (@pStartDate IS NULL OR HU.purchaseDate >= @pStartDate)
      AND (@pEndDate IS NULL OR HU.purchaseDate < DATEADD(DAY, 1, @pEndDate))
      AND (@pHardwareId IS NULL OR HU.hardwareId = @pHardwareId)
      AND (@pHardwareTypeId IS NULL OR H.hardwareTypeId = @pHardwareTypeId)
      AND (
            @vWarrantyFilter IS NULL
            OR (
                CASE
                    WHEN HU.warrantyDate IS NULL THEN 'none'
                    WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
                    WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
                    ELSE 'valid'
                END = @vWarrantyFilter
            )
          );

    -- Paginate matching hardware units first so device assignment & open-repair lookups run only on @vLimit rows
    ;WITH PageUnits AS (
        SELECT
            HU.id,
            HU.code,
            HU.hardwareId,
            HU.serialNumber,
            HU.purchaseDate,
            HU.note,
            HU.isInactive,
            HU.warrantyDate,
            H.name AS hardwareName,
            H.code AS hardwareCode,
            H.hardwareTypeId
        FROM dbo.HardwareUnits HU
        JOIN dbo.Hardwares H ON HU.hardwareId = H.id
        WHERE (@vFilter = 'all'
               OR (@vFilter = 'active' AND HU.isInactive = 0)
               OR (@vFilter = 'inactive' AND HU.isInactive = 1))
          AND (@vCodePattern IS NULL OR HU.code LIKE @vCodePattern)
          AND (@vSerialPattern IS NULL OR ISNULL(HU.serialNumber, '') LIKE @vSerialPattern)
          AND (@vHwNamePattern IS NULL OR H.name LIKE @vHwNamePattern)
          AND (@pStartDate IS NULL OR HU.purchaseDate >= @pStartDate)
          AND (@pEndDate IS NULL OR HU.purchaseDate < DATEADD(DAY, 1, @pEndDate))
          AND (@pHardwareId IS NULL OR HU.hardwareId = @pHardwareId)
          AND (@pHardwareTypeId IS NULL OR H.hardwareTypeId = @pHardwareTypeId)
          AND (
                @vWarrantyFilter IS NULL
                OR (
                    CASE
                        WHEN HU.warrantyDate IS NULL THEN 'none'
                        WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
                        WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
                        ELSE 'valid'
                    END = @vWarrantyFilter
                )
              )
        ORDER BY HU.id DESC
        OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY
    )
    SELECT
        P.id,
        P.code,
        P.hardwareId,
        P.serialNumber,
        P.purchaseDate,
        P.note,
        P.isInactive,
        P.warrantyDate,
        P.hardwareName,
        P.hardwareCode,
        P.hardwareTypeId,
        HT.name AS hardwareTypeName,
        HT.code AS hardwareTypeCode,
        D.id AS assignedDeviceId,
        D.code AS assignedDeviceCode,
        D.name AS assignedDeviceName,
        DH.attachedDate,
        CASE
            WHEN P.warrantyDate IS NULL THEN 'none'
            WHEN CAST(P.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(P.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.isInactive = 0
                  AND R.status IN ('opened', 'in-progress')
                  AND (R.hardwareUnitId = P.id OR RHU.hardwareUnitId = P.id)
            ) THEN CAST(1 AS BIT)
            ELSE CAST(0 AS BIT)
        END AS isUnderRepair
    FROM PageUnits P
    LEFT JOIN dbo.HardwareTypes HT ON HT.id = P.hardwareTypeId
    LEFT JOIN dbo.Devices_HardwareUnits DH ON DH.hardwareUnitId = P.id AND DH.isInactive = 0
    LEFT JOIN dbo.Devices D ON D.id = DH.deviceId
    ORDER BY P.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vExpiringDays INT = 30;
    SELECT TOP 1 @vExpiringDays = ISNULL(TRY_CAST(settingValue AS INT), 30)
    FROM dbo.SystemSettings
    WHERE settingKey = 'warranty_expiring_days';

    SELECT
        HU.id,
        HU.code,
        HU.hardwareId,
        HU.serialNumber,
        HU.purchaseDate,
        HU.note,
        HU.isInactive,
        HU.warrantyDate,
        H.name AS hardwareName,
        H.code AS hardwareCode,
        H.hardwareTypeId,
        HT.name AS hardwareTypeName,
        D.id AS assignedDeviceId,
        D.code AS assignedDeviceCode,
        D.name AS assignedDeviceName,
        DH.attachedDate,
        CASE
            WHEN HU.warrantyDate IS NULL THEN 'none'
            WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus
    FROM dbo.HardwareUnits HU
    JOIN dbo.Hardwares H ON HU.hardwareId = H.id
    LEFT JOIN dbo.HardwareTypes HT ON HT.id = H.hardwareTypeId
    LEFT JOIN dbo.Devices_HardwareUnits DH ON DH.hardwareUnitId = HU.id AND DH.isInactive = 0
    LEFT JOIN dbo.Devices D ON D.id = DH.deviceId
    WHERE HU.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_GetDropdown
    @pAvailableOnly BIT = 1,
    @pIncludeDeviceId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        HU.id,
        HU.code,
        HU.serialNumber,
        HU.hardwareId,
        H.code AS hardwareCode,
        H.name AS hardwareName,
        HU.warrantyDate,
        HU.isInactive
    FROM dbo.HardwareUnits HU
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE HU.isInactive = 0
      AND (
            @pAvailableOnly = 0
            OR NOT EXISTS (
                SELECT 1
                FROM dbo.Devices_HardwareUnits DH
                WHERE DH.hardwareUnitId = HU.id
                  AND DH.isInactive = 0
                  AND (@pIncludeDeviceId IS NULL OR DH.deviceId <> @pIncludeDeviceId)
            )
          )
    ORDER BY HU.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_Create
    @pCode VARCHAR(60) = NULL,
    @pSerialNumber VARCHAR(100) = NULL,
    @pHardwareId INT,
    @pPurchaseDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pWarrantyDate DATETIME = NULL,
    @pDeviceId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vHwCode VARCHAR(10);
    SELECT @vHwCode = LTRIM(RTRIM(code))
    FROM dbo.Hardwares
    WHERE id = @pHardwareId;

    IF @vHwCode IS NULL
        THROW 50001, N'Lỗi: Phần cứng không tồn tại.', 1;

    DECLARE @vPurchaseDate DATETIME = ISNULL(@pPurchaseDate, GETDATE());
    IF @pWarrantyDate IS NOT NULL AND @pWarrantyDate < @vPurchaseDate
        THROW 50001, N'Hạn bảo hành không được nhỏ hơn ngày mua.', 1;

    DECLARE @vCode VARCHAR(60) = NULLIF(LTRIM(RTRIM(@pCode)), '');
    DECLARE @vSerial VARCHAR(100) = NULLIF(LTRIM(RTRIM(@pSerialNumber)), '');
    DECLARE @vDeviceCode VARCHAR(50) = NULL;

    IF @pDeviceId IS NOT NULL
    BEGIN
        SELECT @vDeviceCode = LTRIM(RTRIM(code))
        FROM dbo.Devices
        WHERE id = @pDeviceId;
    END

    BEGIN TRY
        BEGIN TRANSACTION;

        IF @vSerial IS NOT NULL
           AND EXISTS (SELECT 1 FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK) WHERE serialNumber = @vSerial)
            THROW 50009, N'Số Serial linh kiện đã tồn tại.', 1;

        DECLARE @vNewId INT = NULL;
        DECLARE @vFinalCode VARCHAR(60) = NULL;

        IF @vCode IS NOT NULL
        BEGIN
            IF EXISTS (SELECT 1 FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK) WHERE code = @vCode)
                THROW 50009, N'Mã cá thể linh kiện đã tồn tại.', 1;

            SET @vFinalCode = @vCode;

            INSERT INTO dbo.HardwareUnits (
                code, serialNumber, hardwareId, purchaseDate, warrantyDate, note, isInactive
            )
            VALUES (
                @vFinalCode, @vSerial, @pHardwareId, @vPurchaseDate, @pWarrantyDate, @pNote, 0
            );
            SET @vNewId = CAST(SCOPE_IDENTITY() AS INT);
        END
        ELSE
        BEGIN
            -- Auto-generate code (DATA-SCHEMA 2.2 #12):
            -- If @vDeviceCode is present and <DeviceCode>-<HardwareCode>-<STT> <= 60 chars, use it; else LK-<id>.
            DECLARE @vUsePrefix BIT = 0;
            DECLARE @vCandidate VARCHAR(100) = NULL;

            IF @vDeviceCode IS NOT NULL AND @vDeviceCode <> ''
            BEGIN
                DECLARE @vSeq INT = 1;
                DECLARE @vSeqStr VARCHAR(10) = '01';
                SET @vCandidate = CONCAT(@vDeviceCode, '-', @vHwCode, '-', @vSeqStr);

                IF LEN(@vCandidate) <= 60
                BEGIN
                    WHILE EXISTS (
                        SELECT 1
                        FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK)
                        WHERE code = @vCandidate
                    )
                    BEGIN
                        SET @vSeq = @vSeq + 1;
                        SET @vSeqStr = CASE
                            WHEN @vSeq < 10 THEN '0' + CAST(@vSeq AS VARCHAR(10))
                            ELSE CAST(@vSeq AS VARCHAR(10))
                        END;
                        SET @vCandidate = CONCAT(@vDeviceCode, '-', @vHwCode, '-', @vSeqStr);
                        IF LEN(@vCandidate) > 60
                            BREAK;
                    END

                    IF LEN(@vCandidate) <= 60
                        SET @vUsePrefix = 1;
                END
            END

            IF @vUsePrefix = 1
            BEGIN
                SET @vFinalCode = CAST(@vCandidate AS VARCHAR(60));
                INSERT INTO dbo.HardwareUnits (
                    code, serialNumber, hardwareId, purchaseDate, warrantyDate, note, isInactive
                )
                VALUES (
                    @vFinalCode, @vSerial, @pHardwareId, @vPurchaseDate, @pWarrantyDate, @pNote, 0
                );
                SET @vNewId = CAST(SCOPE_IDENTITY() AS INT);
            END
            ELSE
            BEGIN
                -- Acquire UPDLOCK, HOLDLOCK during sequence/code generation (DATA-SCHEMA 2.2 #12)
                DECLARE @vLockDummy INT = (
                    SELECT COUNT(1)
                    FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK)
                    WHERE id = -1
                );
                DECLARE @vTmpCode VARCHAR(60) = CONCAT('TMP-', CONVERT(VARCHAR(36), NEWID()));
                INSERT INTO dbo.HardwareUnits (
                    code, serialNumber, hardwareId, purchaseDate, warrantyDate, note, isInactive
                )
                VALUES (
                    @vTmpCode, @vSerial, @pHardwareId, @vPurchaseDate, @pWarrantyDate, @pNote, 0
                );
                SET @vNewId = CAST(SCOPE_IDENTITY() AS INT);
                SET @vFinalCode = CONCAT('LK-', CAST(@vNewId AS VARCHAR(20)));

                IF EXISTS (
                    SELECT 1
                    FROM dbo.HardwareUnits WITH (UPDLOCK, HOLDLOCK)
                    WHERE code = @vFinalCode
                      AND id <> @vNewId
                )
                BEGIN
                    SET @vFinalCode = CONCAT('LK-', CAST(@vNewId AS VARCHAR(20)), '-', RIGHT(CONVERT(VARCHAR(36), NEWID()), 4));
                END

                UPDATE dbo.HardwareUnits
                SET code = @vFinalCode
                WHERE id = @vNewId;
            END
        END

        COMMIT TRANSACTION;

        SELECT
            @vNewId AS newId,
            HU.id,
            HU.code,
            HU.serialNumber,
            HU.hardwareId,
            HU.purchaseDate,
            HU.warrantyDate,
            HU.note,
            HU.isInactive
        FROM dbo.HardwareUnits HU
        WHERE HU.id = @vNewId;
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

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_Update
    @pId INT,
    @pCode VARCHAR(60) = NULL,
    @pSerialNumber VARCHAR(100) = NULL,
    @pHardwareId INT,
    @pPurchaseDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pWarrantyDate DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE id = @pId)
        THROW 50004, N'Không tìm thấy cá thể linh kiện.', 1;

    IF @pHardwareId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Hardwares WHERE id = @pHardwareId)
        THROW 50001, N'Lỗi: Phần cứng không tồn tại.', 1;

    DECLARE @vPurchaseDate DATETIME = ISNULL(@pPurchaseDate, (SELECT purchaseDate FROM dbo.HardwareUnits WHERE id = @pId));
    IF @pWarrantyDate IS NOT NULL AND @vPurchaseDate IS NOT NULL AND @pWarrantyDate < @vPurchaseDate
        THROW 50001, N'Hạn bảo hành không được nhỏ hơn ngày mua.', 1;

    DECLARE @vCode VARCHAR(60) = NULLIF(LTRIM(RTRIM(@pCode)), '');
    IF @vCode IS NULL
        SET @vCode = CONCAT('LK-', CAST(@pId AS VARCHAR(20)));

    DECLARE @vSerial VARCHAR(100) = NULLIF(LTRIM(RTRIM(@pSerialNumber)), '');

    IF EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã cá thể linh kiện đã tồn tại.', 1;

    IF @vSerial IS NOT NULL
       AND EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE serialNumber = @vSerial AND id <> @pId)
        THROW 50009, N'Số Serial linh kiện đã tồn tại.', 1;

    UPDATE dbo.HardwareUnits
    SET code = @vCode,
        serialNumber = @vSerial,
        hardwareId = @pHardwareId,
        purchaseDate = @vPurchaseDate,
        warrantyDate = @pWarrantyDate,
        note = @pNote
    WHERE id = @pId;

    SELECT
        HU.id,
        HU.code,
        HU.serialNumber,
        HU.hardwareId,
        HU.purchaseDate,
        HU.warrantyDate,
        HU.note,
        HU.isInactive
    FROM dbo.HardwareUnits HU
    WHERE HU.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE id = @pId)
        THROW 50004, N'Không tìm thấy cá thể linh kiện.', 1;

    UPDATE dbo.HardwareUnits
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        HU.id,
        HU.code,
        HU.serialNumber,
        HU.hardwareId,
        HU.isInactive
    FROM dbo.HardwareUnits HU
    WHERE HU.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareUnits_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE id = @pId)
        THROW 50004, N'Không tìm thấy cá thể linh kiện.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Devices_HardwareUnits WHERE hardwareUnitId = @pId)
        THROW 50009, N'Không thể xóa: Đơn vị phần cứng đang hoặc đã từng được gán cho thiết bị.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Repairs WHERE hardwareUnitId = @pId)
        THROW 50009, N'Không thể xóa: Đơn vị phần cứng đang có phiếu sửa chữa liên kết.', 1;

    IF EXISTS (SELECT 1 FROM dbo.RepairHardwareUnits WHERE hardwareUnitId = @pId)
        THROW 50009, N'Không thể xóa: Đơn vị phần cứng đang nằm trong chi tiết phiếu sửa chữa.', 1;

    DELETE FROM dbo.HardwareUnits
    WHERE id = @pId;
END
GO

-- ============================================================================
-- 7 ACTIVE sp_DeviceHardwareUnits_* STORED PROCEDURES (G3 & G4)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged
    @pDeviceName NVARCHAR(100) = NULL,
    @pHardwareKeyword NVARCHAR(100) = NULL,
    @pPage INT = 1,
    @pLimit INT = 10
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF (@pDeviceName IS NULL OR LTRIM(RTRIM(@pDeviceName)) = N'')
        SET @pDeviceName = N'%';
    ELSE IF (@pDeviceName <> N'%' AND CHARINDEX(N'%', @pDeviceName) = 0)
        SET @pDeviceName = N'%' + LTRIM(RTRIM(@pDeviceName)) + N'%';

    IF (@pHardwareKeyword IS NULL OR LTRIM(RTRIM(@pHardwareKeyword)) = N'')
        SET @pHardwareKeyword = N'%';
    ELSE IF (@pHardwareKeyword <> N'%' AND CHARINDEX(N'%', @pHardwareKeyword) = 0)
        SET @pHardwareKeyword = N'%' + LTRIM(RTRIM(@pHardwareKeyword)) + N'%';

    SET @pPage = CASE WHEN @pPage IS NULL OR @pPage < 1 THEN 1 ELSE @pPage END;
    SET @pLimit = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;

    DECLARE @vOffset INT = (@pPage - 1) * @pLimit;

    SELECT DISTINCT D.id
    INTO #FilteredDevices
    FROM dbo.Devices D
    LEFT JOIN dbo.Devices_HardwareUnits DH ON DH.deviceId = D.id AND DH.isInactive = 0
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE D.isInactive = 0
      AND (D.name LIKE @pDeviceName OR D.code LIKE @pDeviceName)
      AND (
            @pHardwareKeyword = N'%'
            OR H.name LIKE @pHardwareKeyword
            OR HU.serialNumber LIKE @pHardwareKeyword
            OR HU.code LIKE @pHardwareKeyword
          );

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ totalRecords, total, totalItems }]
    SELECT
        COUNT(1) AS totalRecords,
        COUNT(1) AS total,
        COUNT(1) AS totalItems
    FROM #FilteredDevices;

    SELECT id
    INTO #PagedDevices
    FROM #FilteredDevices
    ORDER BY id ASC
    OFFSET @vOffset ROWS FETCH NEXT @pLimit ROWS ONLY;

    -- recordsets[1] = detailed device & active hardware rows
    SELECT
        D.id AS deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        DT.name AS deviceType,
        HU.id AS hwId,
        H.name AS hardwareName,
        HU.serialNumber,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            )
            THEN 1 ELSE 0
        END AS isUnderRepair,
        HU.code AS hardwareUnitCode,
        DH.attachedDate,
        HU.warrantyDate
    FROM dbo.Devices D
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    LEFT JOIN dbo.Devices_HardwareUnits DH ON DH.deviceId = D.id AND DH.isInactive = 0
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE D.id IN (SELECT id FROM #PagedDevices)
      AND D.isInactive = 0
      AND (D.name LIKE @pDeviceName OR D.code LIKE @pDeviceName)
      AND (
            @pHardwareKeyword = N'%'
            OR H.name LIKE @pHardwareKeyword
            OR HU.serialNumber LIKE @pHardwareKeyword
            OR HU.code LIKE @pHardwareKeyword
          )
    ORDER BY D.id ASC, HU.id ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_GetDevicesWithoutHardware
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        D.id,
        D.code,
        D.name,
        DT.name AS deviceType
    FROM dbo.Devices D
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.isInactive = 0
      AND (
            (
                NOT EXISTS (
                    SELECT 1 FROM dbo.Devices_HardwareUnits DH
                    WHERE DH.deviceId = D.id AND DH.isInactive = 0
                )
                AND NOT EXISTS (
                    SELECT 1 FROM dbo.Repairs R
                    WHERE R.deviceId = D.id
                      AND R.isInactive = 0
                      AND R.status NOT IN ('completed', 'canceled')
                )
            )
            OR (@pIncludeId IS NOT NULL AND D.id = @pIncludeId)
          )
    ORDER BY D.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_GetForCreate
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        HU.id,
        H.name AS hardwareName,
        HU.serialNumber,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            )
            THEN 1 ELSE 0
        END AS isUnderRepair,
        HU.code,
        HU.warrantyDate
    FROM dbo.HardwareUnits HU
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE HU.isInactive = 0
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.Devices_HardwareUnits DH
          WHERE DH.hardwareUnitId = HU.id
            AND DH.isInactive = 0
      )
    ORDER BY HU.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_GetForEdit
    @pDeviceId INT,
    @pIncludeIds VARCHAR(MAX) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        HU.id,
        H.name AS hardwareName,
        HU.serialNumber,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            )
            THEN 1 ELSE 0
        END AS isUnderRepair,
        HU.code,
        HU.warrantyDate
    FROM dbo.HardwareUnits HU
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE HU.isInactive = 0
      AND (
            NOT EXISTS (
                SELECT 1
                FROM dbo.Devices_HardwareUnits DH
                WHERE DH.hardwareUnitId = HU.id
                  AND DH.isInactive = 0
                  AND (@pDeviceId IS NULL OR DH.deviceId <> @pDeviceId)
            )
            OR (
                @pIncludeIds IS NOT NULL
                AND HU.id IN (
                    SELECT TRY_CAST(NULLIF(LTRIM(RTRIM(value)), '') AS INT)
                    FROM STRING_SPLIT(@pIncludeIds, ',')
                    WHERE TRY_CAST(NULLIF(LTRIM(RTRIM(value)), '') AS INT) IS NOT NULL
                )
            )
          )
    ORDER BY HU.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_GetAssigned
    @pDeviceId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        HU.id,
        H.name AS hardwareName,
        HU.serialNumber,
        HU.code,
        HU.hardwareId,
        H.code AS hardwareCode,
        HU.purchaseDate,
        HU.warrantyDate,
        DH.attachedDate,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.deviceId = @pDeviceId
                  AND R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            )
            THEN 1 ELSE 0
        END AS isUnderRepair
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId
      AND DH.isInactive = 0
    ORDER BY DH.attachedDate ASC, HU.id ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_UpdateAssigned
    @pDeviceId INT,
    @pHardwareUnitIds VARCHAR(MAX) = NULL, -- Legacy CSV string support ('1,5,10')
    @pUnitIdList dbo.tt_IdList READONLY    -- v3.0 TVP support
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pDeviceId)
        THROW 50004, N'Không tìm thấy thiết bị.', 1;

    DECLARE @TargetUnits TABLE (
        hardwareUnitId INT NOT NULL PRIMARY KEY
    );

    INSERT INTO @TargetUnits (hardwareUnitId)
    SELECT id FROM @pUnitIdList
    UNION
    SELECT DISTINCT TRY_CAST(NULLIF(LTRIM(RTRIM(value)), '') AS INT)
    FROM STRING_SPLIT(ISNULL(@pHardwareUnitIds, ''), ',')
    WHERE TRY_CAST(NULLIF(LTRIM(RTRIM(value)), '') AS INT) IS NOT NULL;

    IF EXISTS (
        SELECT 1
        FROM @TargetUnits T
        LEFT JOIN dbo.HardwareUnits HU ON HU.id = T.hardwareUnitId
        WHERE HU.id IS NULL
    )
        THROW 50001, N'Có cá thể linh kiện không tồn tại.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- 1. Block if any target unit is currently active on ANOTHER device
        IF EXISTS (
            SELECT 1
            FROM dbo.Devices_HardwareUnits DH WITH (UPDLOCK, HOLDLOCK)
            JOIN @TargetUnits T ON T.hardwareUnitId = DH.hardwareUnitId
            WHERE DH.isInactive = 0
              AND DH.deviceId <> @pDeviceId
        )
            THROW 50009, N'Cá thể linh kiện đang được gắn trên một thiết bị khác.', 1;

        -- 2. Block if any unit being detached from @pDeviceId is currently locked by an open repair ticket
        IF EXISTS (
            SELECT 1
            FROM dbo.Devices_HardwareUnits DH WITH (UPDLOCK, HOLDLOCK)
            WHERE DH.deviceId = @pDeviceId
              AND DH.isInactive = 0
              AND NOT EXISTS (
                  SELECT 1 FROM @TargetUnits T WHERE T.hardwareUnitId = DH.hardwareUnitId
              )
              AND EXISTS (
                  SELECT 1
                  FROM dbo.Repairs R
                  LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                  WHERE R.deviceId = @pDeviceId
                    AND R.isInactive = 0
                    AND R.status IN ('opened', 'in-progress')
                    AND (R.hardwareUnitId = DH.hardwareUnitId OR RHU.hardwareUnitId = DH.hardwareUnitId)
              )
        )
            THROW 50009, N'Không thể gỡ linh kiện đang nằm trong phiếu sửa chữa đang mở.', 1;

        -- 3. DIFF STEP A (Soft-Detach removed units; preserve history row)
        UPDATE DH
        SET DH.isInactive = 1,
            DH.detachedDate = GETDATE()
        FROM dbo.Devices_HardwareUnits DH
        WHERE DH.deviceId = @pDeviceId
          AND DH.isInactive = 0
          AND NOT EXISTS (
              SELECT 1 FROM @TargetUnits T WHERE T.hardwareUnitId = DH.hardwareUnitId
          );

        -- 4. DIFF STEP B (Keep unchanged active units untouched -> preserves attachedDate!)

        -- 5. DIFF STEP C (Insert newly added units with attachedDate = GETDATE())
        INSERT INTO dbo.Devices_HardwareUnits (
            deviceId, hardwareUnitId, isInactive, attachedDate, detachedDate
        )
        SELECT
            @pDeviceId,
            T.hardwareUnitId,
            0,
            GETDATE(),
            NULL
        FROM @TargetUnits T
        WHERE NOT EXISTS (
            SELECT 1
            FROM dbo.Devices_HardwareUnits DH
            WHERE DH.deviceId = @pDeviceId
              AND DH.hardwareUnitId = T.hardwareUnitId
              AND DH.isInactive = 0
        );

        COMMIT TRANSACTION;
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

CREATE OR ALTER PROCEDURE dbo.sp_DeviceHardwareUnits_Detach
    @pDeviceId INT,
    @pHardwareUnitId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @pDeviceId
          AND hardwareUnitId = @pHardwareUnitId
          AND isInactive = 0
    )
        THROW 50004, N'Không tìm thấy liên kết linh kiện đang hoạt động trên thiết bị này.', 1;

    IF EXISTS (
        SELECT 1
        FROM dbo.Repairs R
        LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
        WHERE R.deviceId = @pDeviceId
          AND R.isInactive = 0
          AND R.status IN ('opened', 'in-progress')
          AND (R.hardwareUnitId = @pHardwareUnitId OR RHU.hardwareUnitId = @pHardwareUnitId)
    )
        THROW 50009, N'Không thể gỡ linh kiện đang nằm trong phiếu sửa chữa đang mở.', 1;

    UPDATE dbo.Devices_HardwareUnits
    SET isInactive = 1,
        detachedDate = GETDATE()
    WHERE deviceId = @pDeviceId
      AND hardwareUnitId = @pHardwareUnitId
      AND isInactive = 0;
END
GO

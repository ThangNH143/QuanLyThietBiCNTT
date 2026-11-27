/*
  05_sp_repairs_print.sql
  Task T1.13 (DATA-SCHEMA.md 2.3 #15-#17, 4, 4.1, 4.2 & IMPLEMENTATION-PLAN.md T1.13):
  - sp_Repairs_GetAll_Paged (Group B: recordsets[0]=data with STRING_AGG multi-hardware & rowVersion, recordsets[1]=[{ total, totalItems }])
  - sp_Repairs_GetById (recordsets[0]=repair detail, recordsets[1]=RepairHardwareUnits list)
  - sp_Repairs_Create (supports TVP @pHardwareUnits dbo.tt_IdList + legacy @pHardwareUnitId in 1 Transaction)
  - sp_Repairs_Update (supports TVP @pHardwareUnits dbo.tt_IdList, @pRowVersion -> 50010, and final param
    @pDetachAndDeactivateUnits BIT = 0 which atomically soft-detaches damaged units from Devices_HardwareUnits
    and sets HardwareUnits.isInactive = 1 in 1 Transaction when @pStatus = 'completed')
  - sp_Repairs_Delete (explicit child cleanup RepairHardwareUnits -> RepairReportDetails -> Repairs, only when status = 'opened' -> 50009)
  - sp_Repairs_GetAvailableDevices, sp_Repairs_GetActiveUsers, sp_Repairs_GetHardwareUnitsForCreate, sp_Repairs_GetHardwareUnitsForEdit
  - sp_Repairs_GetPrintDataById (OUTER APPLY DeviceAssignments by brokenDate + STRING_AGG RepairHardwareUnits + SystemSettings signers)
  - sp_RepairReportDetails_GetByRepairId, sp_RepairReportDetails_GetDefaultDeviceUseDate,
    sp_RepairReportDetails_GetSurveyUsers (via SystemSettings.it_department_code, zero hardcoded 295),
    sp_RepairReportDetails_Upsert
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetAll_Paged
    @pDeviceKeyword NVARCHAR(100) = NULL,
    @pHardwareKeyword NVARCHAR(100) = NULL,
    @pStatus VARCHAR(20) = NULL,
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pDeptId INT = NULL,
    @pDeviceTypeId INT = NULL,
    @pUserResolveId INT = NULL,
    @pStartDate DATETIME = NULL,
    @pEndDate DATETIME = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pStatus)), ''));
    IF @vStatus = 'all' SET @vStatus = NULL;

    DECLARE @vDevPattern NVARCHAR(110) = NULL;
    DECLARE @vHwPattern NVARCHAR(110) = NULL;

    IF @pDeviceKeyword IS NOT NULL AND LTRIM(RTRIM(@pDeviceKeyword)) <> N''
        SET @vDevPattern = CASE
            WHEN CHARINDEX(N'%', @pDeviceKeyword) > 0 THEN @pDeviceKeyword
            ELSE N'%' + LTRIM(RTRIM(@pDeviceKeyword)) + N'%'
        END;

    IF @pHardwareKeyword IS NOT NULL AND LTRIM(RTRIM(@pHardwareKeyword)) <> N''
        SET @vHwPattern = CASE
            WHEN CHARINDEX(N'%', @pHardwareKeyword) > 0 THEN @pHardwareKeyword
            ELSE N'%' + LTRIM(RTRIM(@pHardwareKeyword)) + N'%'
        END;

    -- Group B (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ total, totalItems }]
    SELECT
        R.id,
        R.brokenDate,
        R.repairDate,
        R.status,
        R.note,
        D.id AS deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        DT.name AS deviceType,
        DA.deptId,
        DP.name AS deptName,
        HU.id AS hardwareUnitId,
        COALESCE(RHU_AGG.hardwareCodes, HU.code) AS hardwareCode,
        COALESCE(RHU_AGG.serialNumbers, HU.serialNumber) AS serialNumber,
        COALESCE(RHU_AGG.hardwareNames, H.name) AS hardwareName,
        R.userCreateName AS senderName,
        U2.Id AS receiverId,
        U2.name AS receiverName,
        -- v3.0 appended columns
        R.userCreateName,
        R.userResolveId,
        U2.name AS userResolveName,
        R.rowVersion,
        COALESCE(
            RHU_AGG.hardwareSummary,
            CASE WHEN H.name IS NOT NULL THEN CONCAT(H.name, N' (', HU.code, N')') ELSE NULL END,
            N'Toàn bộ thiết bị'
        ) AS hardwareSummary,
        ISNULL(RHU_AGG.hardwareUnitIdsCsv, CASE WHEN R.hardwareUnitId IS NOT NULL THEN CAST(R.hardwareUnitId AS VARCHAR(20)) ELSE '' END) AS hardwareUnitIdsCsv,
        ISNULL(RHU_AGG.unitCount, CASE WHEN R.hardwareUnitId IS NOT NULL THEN 1 ELSE 0 END) AS hardwareUnitsCount,
        D.warrantyDate AS deviceWarrantyDate,
        RD.estimatedCost,
        COALESCE(RD.actualRepairHours, RD.expectedRepairHours) AS repairHours
    FROM dbo.Repairs R
    JOIN dbo.Devices D ON D.id = R.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    LEFT JOIN dbo.DeviceAssignments DA ON DA.deviceId = D.id AND DA.isInactive = 0 AND DA.endDate IS NULL
    LEFT JOIN dbo.Departments DP ON DP.id = DA.deptId
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = R.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    LEFT JOIN dbo.Users U2 ON U2.Id = R.userResolveId
    LEFT JOIN dbo.RepairReportDetails RD ON RD.repairId = R.id
    OUTER APPLY (
        SELECT
            STRING_AGG(H2.name, N', ') WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareNames,
            STRING_AGG(HU2.code, ', ') WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareCodes,
            STRING_AGG(ISNULL(HU2.serialNumber, HU2.code), ', ') WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS serialNumbers,
            STRING_AGG(CONCAT(H2.name, N' (', HU2.code, N')'), N', ') WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareSummary,
            STRING_AGG(CAST(HU2.id AS VARCHAR(20)), ',') WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareUnitIdsCsv,
            COUNT(1) AS unitCount
        FROM dbo.RepairHardwareUnits RHU
        JOIN dbo.HardwareUnits HU2 ON HU2.id = RHU.hardwareUnitId
        JOIN dbo.Hardwares H2 ON H2.id = HU2.hardwareId
        WHERE RHU.repairId = R.id
    ) RHU_AGG
    WHERE R.isInactive = 0
      AND (@vStatus IS NULL OR R.status = @vStatus)
      AND (@vDevPattern IS NULL OR D.name LIKE @vDevPattern OR D.code LIKE @vDevPattern)
      AND (
            @vHwPattern IS NULL
            OR HU.serialNumber LIKE @vHwPattern
            OR HU.code LIKE @vHwPattern
            OR H.name LIKE @vHwPattern
            OR EXISTS (
                SELECT 1
                FROM dbo.RepairHardwareUnits RHU_F
                JOIN dbo.HardwareUnits HU_F ON HU_F.id = RHU_F.hardwareUnitId
                JOIN dbo.Hardwares H_F ON H_F.id = HU_F.hardwareId
                WHERE RHU_F.repairId = R.id
                  AND (
                      HU_F.serialNumber LIKE @vHwPattern
                      OR HU_F.code LIKE @vHwPattern
                      OR H_F.name LIKE @vHwPattern
                  )
            )
          )
      AND (@pDeptId IS NULL OR DA.deptId = @pDeptId)
      AND (@pDeviceTypeId IS NULL OR D.deviceTypeId = @pDeviceTypeId)
      AND (@pUserResolveId IS NULL OR R.userResolveId = @pUserResolveId)
      AND (@pStartDate IS NULL OR R.brokenDate >= @pStartDate)
      AND (@pEndDate IS NULL OR R.brokenDate < DATEADD(DAY, 1, @pEndDate))
    ORDER BY R.brokenDate DESC, R.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS total,
        COUNT(1) AS totalItems
    FROM dbo.Repairs R
    JOIN dbo.Devices D ON D.id = R.deviceId
    LEFT JOIN dbo.DeviceAssignments DA ON DA.deviceId = D.id AND DA.isInactive = 0 AND DA.endDate IS NULL
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = R.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE R.isInactive = 0
      AND (@vStatus IS NULL OR R.status = @vStatus)
      AND (@vDevPattern IS NULL OR D.name LIKE @vDevPattern OR D.code LIKE @vDevPattern)
      AND (
            @vHwPattern IS NULL
            OR HU.serialNumber LIKE @vHwPattern
            OR HU.code LIKE @vHwPattern
            OR H.name LIKE @vHwPattern
            OR EXISTS (
                SELECT 1
                FROM dbo.RepairHardwareUnits RHU_F
                JOIN dbo.HardwareUnits HU_F ON HU_F.id = RHU_F.hardwareUnitId
                JOIN dbo.Hardwares H_F ON H_F.id = HU_F.hardwareId
                WHERE RHU_F.repairId = R.id
                  AND (
                      HU_F.serialNumber LIKE @vHwPattern
                      OR HU_F.code LIKE @vHwPattern
                      OR H_F.name LIKE @vHwPattern
                  )
            )
          )
      AND (@pDeptId IS NULL OR DA.deptId = @pDeptId)
      AND (@pDeviceTypeId IS NULL OR D.deviceTypeId = @pDeviceTypeId)
      AND (@pUserResolveId IS NULL OR R.userResolveId = @pUserResolveId)
      AND (@pStartDate IS NULL OR R.brokenDate >= @pStartDate)
      AND (@pEndDate IS NULL OR R.brokenDate < DATEADD(DAY, 1, @pEndDate));
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vExpiringDays INT = 30;
    SELECT TOP 1 @vExpiringDays = ISNULL(TRY_CAST(settingValue AS INT), 30)
    FROM dbo.SystemSettings
    WHERE settingKey = 'warranty_expiring_days';

    -- Recordset 1: Repair header (backward compatible with legacy repairService.js)
    SELECT
        R.id,
        R.deviceId,
        R.hardwareUnitId,
        R.brokenDate,
        R.repairDate,
        R.note,
        R.isInactive,
        R.status,
        R.userCreateName,
        R.userResolveId,
        R.rowVersion,
        D.code AS deviceCode,
        D.name AS deviceName,
        D.warrantyDate AS deviceWarrantyDate,
        DT.name AS deviceType,
        DA.deptId,
        DP.name AS deptName,
        U.name AS userResolveName,
        COALESCE(
            RHU_AGG.hardwareSummary,
            CASE WHEN H.name IS NOT NULL THEN CONCAT(H.name, N' (', HU.code, N')') ELSE NULL END,
            N'Toàn bộ thiết bị'
        ) AS hardwareSummary,
        ISNULL(RHU_AGG.hardwareUnitIdsCsv, CASE WHEN R.hardwareUnitId IS NOT NULL THEN CAST(R.hardwareUnitId AS VARCHAR(20)) ELSE '' END) AS hardwareUnitIdsCsv
    FROM dbo.Repairs R
    JOIN dbo.Devices D ON D.id = R.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    LEFT JOIN dbo.DeviceAssignments DA ON DA.deviceId = D.id AND DA.isInactive = 0 AND DA.endDate IS NULL
    LEFT JOIN dbo.Departments DP ON DP.id = DA.deptId
    LEFT JOIN dbo.Users U ON U.Id = R.userResolveId
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = R.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(H2.name, N' (', HU2.code, N')'), N', ')
                WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareSummary,
            STRING_AGG(CAST(HU2.id AS VARCHAR(20)), ',')
                WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareUnitIdsCsv
        FROM dbo.RepairHardwareUnits RHU
        JOIN dbo.HardwareUnits HU2 ON HU2.id = RHU.hardwareUnitId
        JOIN dbo.Hardwares H2 ON H2.id = HU2.hardwareId
        WHERE RHU.repairId = R.id
    ) RHU_AGG
    WHERE R.id = @pId;

    -- Recordset 2: Hardware units linked in RepairHardwareUnits
    SELECT
        RHU.id AS repairHardwareUnitId,
        RHU.repairId,
        RHU.hardwareUnitId,
        HU.id,
        HU.code,
        HU.serialNumber,
        HU.hardwareId,
        H.code AS hardwareCode,
        H.name AS hardwareName,
        HU.warrantyDate,
        HU.isInactive,
        CASE
            WHEN HU.warrantyDate IS NULL THEN 'none'
            WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus
    FROM dbo.RepairHardwareUnits RHU
    JOIN dbo.HardwareUnits HU ON HU.id = RHU.hardwareUnitId
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE RHU.repairId = @pId
    ORDER BY H.name ASC, HU.id ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_Create
    @pDeviceId INT,
    @pHardwareUnitId INT = NULL,
    @pBrokenDate DATETIME,
    @pRepairDate DATETIME = NULL,
    @pStatus VARCHAR(20) = 'opened',
    @pNote NVARCHAR(200) = '',
    @pUserCreateName NVARCHAR(100) = NULL,
    @pUserResolveId INT = NULL,
    @pHardwareUnits dbo.tt_IdList READONLY
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL OR @pBrokenDate IS NULL
        THROW 50001, N'Thiết bị và ngày hư hỏng là bắt buộc.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pDeviceId)
        THROW 50004, N'Lỗi: Thiết bị không tồn tại.', 1;

    IF @pStatus IS NULL OR @pStatus NOT IN ('opened', 'in-progress', 'completed', 'canceled')
        THROW 50001, N'Lỗi: Trạng thái sửa chữa không hợp lệ.', 1;

    IF @pStatus IN ('completed', 'canceled') AND @pRepairDate IS NULL
        THROW 50001, N'Trạng thái hoàn tất hoặc hủy bỏ cần có ngày sửa chữa.', 1;

    IF @pRepairDate IS NOT NULL AND @pRepairDate < @pBrokenDate
        THROW 50001, N'Ngày sửa chữa không được nhỏ hơn ngày hư hỏng.', 1;

    IF @pUserResolveId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pUserResolveId)
        THROW 50001, N'Người xử lý không tồn tại.', 1;

    DECLARE @UnitIds TABLE (
        hardwareUnitId INT NOT NULL PRIMARY KEY
    );

    INSERT INTO @UnitIds (hardwareUnitId)
    SELECT id FROM @pHardwareUnits
    UNION
    SELECT @pHardwareUnitId WHERE @pHardwareUnitId IS NOT NULL;

    DECLARE @vUnitCount INT = (SELECT COUNT(1) FROM @UnitIds);
    IF @vUnitCount > 20
        THROW 50001, N'Một phiếu sửa chữa chỉ được chọn tối đa 20 linh kiện.', 1;

    IF EXISTS (
        SELECT 1
        FROM @UnitIds U
        LEFT JOIN dbo.HardwareUnits HU ON HU.id = U.hardwareUnitId
        WHERE HU.id IS NULL
    )
        THROW 50001, N'Lỗi: Đơn vị phần cứng không tồn tại.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- If status is active ('opened' or 'in-progress'), verify none of the units is already locked in another open repair
        IF @pStatus IN ('opened', 'in-progress')
           AND EXISTS (
               SELECT 1
               FROM @UnitIds U
               JOIN dbo.Repairs R WITH (UPDLOCK, HOLDLOCK)
                 ON R.isInactive = 0
                AND R.status IN ('opened', 'in-progress')
               LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
               WHERE R.hardwareUnitId = U.hardwareUnitId
                  OR RHU.hardwareUnitId = U.hardwareUnitId
           )
            THROW 50009, N'Linh kiện đã chọn đang nằm trong một phiếu sửa chữa đang mở khác.', 1;

        DECLARE @vPrimaryUnitId INT = COALESCE(
            @pHardwareUnitId,
            (SELECT TOP 1 hardwareUnitId FROM @UnitIds ORDER BY hardwareUnitId ASC)
        );

        INSERT INTO dbo.Repairs (
            deviceId, hardwareUnitId, brokenDate, repairDate, status, note, userCreateName, userResolveId, isInactive
        )
        VALUES (
            @pDeviceId, @vPrimaryUnitId, @pBrokenDate, @pRepairDate, @pStatus, ISNULL(@pNote, N''), @pUserCreateName, @pUserResolveId, 0
        );

        DECLARE @vNewRepairId INT = CAST(SCOPE_IDENTITY() AS INT);

        IF @vUnitCount > 0
        BEGIN
            INSERT INTO dbo.RepairHardwareUnits (repairId, hardwareUnitId)
            SELECT @vNewRepairId, hardwareUnitId
            FROM @UnitIds;
        END

        COMMIT TRANSACTION;

        SELECT
            @vNewRepairId AS newId,
            R.id,
            R.deviceId,
            R.hardwareUnitId,
            R.brokenDate,
            R.repairDate,
            R.status,
            R.note,
            R.userCreateName,
            R.userResolveId,
            R.isInactive,
            R.rowVersion
        FROM dbo.Repairs R
        WHERE R.id = @vNewRepairId;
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

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_Update
    @pId INT,
    @pDeviceId INT,
    @pHardwareUnitId INT = NULL,
    @pBrokenDate DATETIME,
    @pRepairDate DATETIME = NULL,
    @pStatus VARCHAR(20),
    @pNote NVARCHAR(200) = '',
    @pUserCreateName NVARCHAR(100) = NULL,
    @pUserResolveId INT = NULL,
    @pHardwareUnits dbo.tt_IdList READONLY,
    @pRowVersion BINARY(8) = NULL,
    @pDetachAndDeactivateUnits BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL OR @pBrokenDate IS NULL
        THROW 50001, N'Thiết bị và ngày hư hỏng là bắt buộc.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @pDeviceId)
        THROW 50004, N'Lỗi: Thiết bị không tồn tại.', 1;

    IF @pStatus IS NULL OR @pStatus NOT IN ('opened', 'in-progress', 'completed', 'canceled')
        THROW 50001, N'Lỗi: Trạng thái sửa chữa không hợp lệ.', 1;

    IF @pStatus IN ('completed', 'canceled') AND @pRepairDate IS NULL
        THROW 50001, N'Trạng thái hoàn tất hoặc hủy bỏ cần có ngày sửa chữa.', 1;

    IF @pRepairDate IS NOT NULL AND @pRepairDate < @pBrokenDate
        THROW 50001, N'Ngày sửa chữa không được nhỏ hơn ngày hư hỏng.', 1;

    IF @pUserResolveId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pUserResolveId)
        THROW 50001, N'Người xử lý không tồn tại.', 1;

    DECLARE @vHasTvp BIT = CASE WHEN EXISTS (SELECT 1 FROM @pHardwareUnits) THEN 1 ELSE 0 END;

    DECLARE @UnitIds TABLE (
        hardwareUnitId INT NOT NULL PRIMARY KEY
    );

    INSERT INTO @UnitIds (hardwareUnitId)
    SELECT id FROM @pHardwareUnits
    UNION
    SELECT @pHardwareUnitId WHERE @pHardwareUnitId IS NOT NULL;

    DECLARE @vUnitCount INT = (SELECT COUNT(1) FROM @UnitIds);
    IF @vUnitCount > 20
        THROW 50001, N'Một phiếu sửa chữa chỉ được chọn tối đa 20 linh kiện.', 1;

    IF EXISTS (
        SELECT 1
        FROM @UnitIds U
        LEFT JOIN dbo.HardwareUnits HU ON HU.id = U.hardwareUnitId
        WHERE HU.id IS NULL
    )
        THROW 50001, N'Lỗi: Đơn vị phần cứng không tồn tại.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @vCurrentRv BINARY(8);
        SELECT @vCurrentRv = rowVersion
        FROM dbo.Repairs WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @pId;

        IF @vCurrentRv IS NULL
            THROW 50004, N'Lỗi: Phiếu sửa chữa không tồn tại.', 1;

        IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
            THROW 50010, N'Phiếu sửa chữa đã được người khác cập nhật. Vui lòng tải lại.', 1;

        -- Sync RepairHardwareUnits with @UnitIds (union of @pHardwareUnits TVP and @pHardwareUnitId).
        -- When @vUnitCount = 0 (caller cleared hardware units to repair whole device), clear RepairHardwareUnits
        -- unless completing with @pDetachAndDeactivateUnits = 1 and caller omitted @pHardwareUnits.
        DECLARE @vPreserveExistingOnComplete BIT = CASE
            WHEN @vUnitCount = 0 AND @pStatus = 'completed' AND ISNULL(@pDetachAndDeactivateUnits, 0) = 1 THEN 1
            ELSE 0
        END;

        IF @vPreserveExistingOnComplete = 0
        BEGIN
            IF @pStatus IN ('opened', 'in-progress')
               AND @vUnitCount > 0
               AND EXISTS (
                   SELECT 1
                   FROM @UnitIds U
                   JOIN dbo.Repairs R
                     ON R.id <> @pId
                    AND R.isInactive = 0
                    AND R.status IN ('opened', 'in-progress')
                   LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                   WHERE R.hardwareUnitId = U.hardwareUnitId
                      OR RHU.hardwareUnitId = U.hardwareUnitId
               )
                THROW 50009, N'Linh kiện đã chọn đang nằm trong một phiếu sửa chữa đang mở khác.', 1;

            DELETE FROM dbo.RepairHardwareUnits
            WHERE repairId = @pId
              AND hardwareUnitId NOT IN (SELECT hardwareUnitId FROM @UnitIds);

            INSERT INTO dbo.RepairHardwareUnits (repairId, hardwareUnitId)
            SELECT @pId, U.hardwareUnitId
            FROM @UnitIds U
            WHERE NOT EXISTS (
                SELECT 1
                FROM dbo.RepairHardwareUnits RHU
                WHERE RHU.repairId = @pId
                  AND RHU.hardwareUnitId = U.hardwareUnitId
            );
        END

        DECLARE @vPrimaryUnitId INT = CASE
            WHEN @vPreserveExistingOnComplete = 1 THEN COALESCE(
                @pHardwareUnitId,
                (SELECT TOP 1 hardwareUnitId FROM dbo.RepairHardwareUnits WHERE repairId = @pId ORDER BY hardwareUnitId ASC)
            )
            ELSE COALESCE(
                @pHardwareUnitId,
                (SELECT TOP 1 hardwareUnitId FROM @UnitIds ORDER BY hardwareUnitId ASC)
            )
        END;

        UPDATE dbo.Repairs
        SET deviceId = @pDeviceId,
            hardwareUnitId = @vPrimaryUnitId,
            brokenDate = @pBrokenDate,
            repairDate = @pRepairDate,
            status = @pStatus,
            note = ISNULL(@pNote, N''),
            userCreateName = @pUserCreateName,
            userResolveId = @pUserResolveId
        WHERE id = @pId;

        -- 1-Click Detach & Deactivate damaged units when repair is completed (Decision 37 / T1.13)
        IF @pStatus = 'completed' AND ISNULL(@pDetachAndDeactivateUnits, 0) = 1
        BEGIN
            DECLARE @vDetachTime DATETIME = ISNULL(@pRepairDate, GETDATE());

            DECLARE @DamagedUnits TABLE (
                hardwareUnitId INT NOT NULL PRIMARY KEY
            );

            INSERT INTO @DamagedUnits (hardwareUnitId)
            SELECT RHU.hardwareUnitId
            FROM dbo.RepairHardwareUnits RHU
            WHERE RHU.repairId = @pId
            UNION
            SELECT @vPrimaryUnitId
            WHERE @vPrimaryUnitId IS NOT NULL;

            -- Soft-detach from Devices_HardwareUnits
            UPDATE DH
            SET DH.isInactive = 1,
                DH.detachedDate = @vDetachTime
            FROM dbo.Devices_HardwareUnits DH
            JOIN @DamagedUnits DU ON DU.hardwareUnitId = DH.hardwareUnitId
            WHERE DH.deviceId = @pDeviceId
              AND DH.isInactive = 0;

            -- Deactivate damaged HardwareUnits
            UPDATE HU
            SET HU.isInactive = 1
            FROM dbo.HardwareUnits HU
            JOIN @DamagedUnits DU ON DU.hardwareUnitId = HU.id;
        END

        COMMIT TRANSACTION;

        SELECT
            R.id,
            R.deviceId,
            R.hardwareUnitId,
            R.brokenDate,
            R.repairDate,
            R.status,
            R.note,
            R.userCreateName,
            R.userResolveId,
            R.isInactive,
            R.rowVersion
        FROM dbo.Repairs R
        WHERE R.id = @pId;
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

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vStatus VARCHAR(20);
    SELECT @vStatus = status
    FROM dbo.Repairs
    WHERE id = @pId;

    IF @vStatus IS NULL
        THROW 50004, N'Không tìm thấy phiếu sửa chữa.', 1;

    IF @vStatus <> 'opened'
        THROW 50009, N'Chỉ được xóa phiếu sửa chữa ở trạng thái mới tiếp nhận (opened).', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        -- Explicit child cleanup (DATA-SCHEMA 0.1 #9: zero ON DELETE CASCADE)
        DELETE FROM dbo.RepairHardwareUnits
        WHERE repairId = @pId;

        DELETE FROM dbo.RepairReportDetails
        WHERE repairId = @pId;

        DELETE FROM dbo.Repairs
        WHERE id = @pId;

        COMMIT TRANSACTION;

        SELECT
            CAST(1 AS BIT) AS success,
            N'Đã xóa phiếu sửa chữa' AS message;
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

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetAvailableDevices
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        D.id,
        D.code,
        D.name,
        DT.name AS deviceType,
        D.warrantyDate
    FROM dbo.Devices D
    JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.isInactive = 0
      AND (
            NOT EXISTS (
                SELECT 1
                FROM dbo.Devices_HardwareUnits DH
                WHERE DH.deviceId = D.id AND DH.isInactive = 0
            )
            OR EXISTS (
                SELECT 1
                FROM dbo.Devices_HardwareUnits DH
                WHERE DH.deviceId = D.id
                  AND DH.isInactive = 0
                  AND NOT EXISTS (
                      SELECT 1
                      FROM dbo.Repairs R
                      LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                      WHERE R.isInactive = 0
                        AND R.status IN ('opened', 'in-progress')
                        AND (R.hardwareUnitId = DH.hardwareUnitId OR RHU.hardwareUnitId = DH.hardwareUnitId)
                  )
            )
          )
    ORDER BY D.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetActiveUsers
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vItDeptCode VARCHAR(20) = 'PCNTT';
    SELECT TOP 1 @vItDeptCode = ISNULL(NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), ''), 'PCNTT')
    FROM dbo.SystemSettings
    WHERE settingKey = 'it_department_code';

    SELECT
        U.Id AS id,
        U.code,
        U.name,
        DP.name AS deptName,
        U.deptId,
        DP.code AS deptCode
    FROM dbo.Users U
    LEFT JOIN dbo.Departments DP ON DP.id = U.deptId
    WHERE U.IsInactive = 0
      AND (DP.code = @vItDeptCode OR NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE code = @vItDeptCode))
    ORDER BY U.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetHardwareUnitsForCreate
    @pDeviceId INT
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
        HU.serialNumber,
        H.name AS hardwareName,
        H.code AS hardwareCode,
        HU.warrantyDate,
        CASE
            WHEN HU.warrantyDate IS NULL THEN 'none'
            WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId
      AND DH.isInactive = 0
      AND NOT EXISTS (
          SELECT 1
          FROM dbo.Repairs R
          LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
          WHERE R.isInactive = 0
            AND R.status IN ('opened', 'in-progress')
            AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
      )
    ORDER BY HU.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetHardwareUnitsForEdit
    @pDeviceId INT,
    @pCurrentRepairId INT = NULL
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
        HU.serialNumber,
        H.name AS hardwareName,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                LEFT JOIN dbo.RepairHardwareUnits RHU ON RHU.repairId = R.id
                WHERE R.isInactive = 0
                  AND R.status IN ('opened', 'in-progress')
                  AND (@pCurrentRepairId IS NULL OR R.id <> @pCurrentRepairId)
                  AND (R.hardwareUnitId = HU.id OR RHU.hardwareUnitId = HU.id)
            )
            THEN 1 ELSE 0
        END AS isLocked,
        H.code AS hardwareCode,
        HU.warrantyDate,
        CASE
            WHEN HU.warrantyDate IS NULL THEN 'none'
            WHEN CAST(HU.warrantyDate AS DATE) < CAST(GETDATE() AS DATE) THEN 'expired'
            WHEN CAST(HU.warrantyDate AS DATE) <= DATEADD(DAY, @vExpiringDays, CAST(GETDATE() AS DATE)) THEN 'expiring'
            ELSE 'valid'
        END AS warrantyStatus
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId
      AND DH.isInactive = 0
    ORDER BY HU.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Repairs_GetPrintDataById
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vDefaultDirector NVARCHAR(200) = N'';
    DECLARE @vDefaultFinanceHead NVARCHAR(200) = N'';
    DECLARE @vDefaultAdminHead NVARCHAR(200) = N'';
    DECLARE @vDefaultItRep NVARCHAR(200) = N'';

    SELECT TOP 1 @vDefaultDirector = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_director_name';

    SELECT TOP 1 @vDefaultFinanceHead = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_finance_head_name';

    SELECT TOP 1 @vDefaultAdminHead = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_admin_head_name';

    SELECT TOP 1 @vDefaultItRep = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_it_rep_name';

    SELECT
        r.id AS repairId,

        -- Device & Type
        d.code AS deviceCode,
        d.name AS deviceName,
        dt.name AS deviceType,

        -- Aggregated multi-hardware from RepairHardwareUnits with fallback to Repairs.hardwareUnitId
        COALESCE(RHU_PRINT.serialNumberAgg, hu.serialNumber, hu.code, '') AS serialNumber,
        COALESCE(RHU_PRINT.hardwareNameAgg, h.name, N'Toàn bộ thiết bị') AS hardwareName,

        -- Department at brokenDate via OUTER APPLY (never duplicates rows)
        COALESCE(ASG_AT_BROKEN.deptName, ASG_FALLBACK.deptName, N'') AS deptName,

        r.brokenDate,
        r.repairDate,
        r.status,
        r.note,

        r.userCreateName,
        u.name AS userResolveName,

        -- Report Detail fields + fallback deviceUseDate & default signers from SystemSettings
        COALESCE(rd.deviceUseDate, CAST(ASG_AT_BROKEN.startDate AS DATE), CAST(ASG_FALLBACK.startDate AS DATE)) AS deviceUseDate,
        rd.damageDescription,

        rd.surveyResult,
        rd.surveyPerson1Name,
        rd.surveyPerson1Date,
        rd.surveyPerson2Name,
        rd.surveyPerson2Date,
        rd.surveyPerson3Name,
        rd.surveyPerson3Date,

        rd.repairMethod,

        rd.expectedRepairHours,
        rd.expectedStartTime,
        rd.expectedEndTime,
        rd.estimatedCost,

        rd.actualRepairHours,
        rd.actualStartTime,
        rd.actualEndTime,

        rd.repairResult,
        rd.repairResultOther,

        rd.repairContent,

        rd.operationStatus,
        rd.acceptanceResult,
        rd.acceptanceNote,

        rd.departmentRepresentativeName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.financeDeptHeadName)), N''), @vDefaultFinanceHead) AS financeDeptHeadName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.adminDeptHeadName)), N''), @vDefaultAdminHead) AS adminDeptHeadName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.directorName)), N''), @vDefaultDirector) AS directorName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.repairTechnicianName)), N''), u.name) AS repairTechnicianName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.itRepresentativeName)), N''), @vDefaultItRep) AS itRepresentativeName,

        -- Mapping for Inspection Report
        rd.damageDescription AS inspectionResult,
        rd.repairContent AS repairSuggestion
    FROM dbo.Repairs r
    LEFT JOIN dbo.Devices d ON r.deviceId = d.id
    LEFT JOIN dbo.DeviceTypes dt ON d.deviceTypeId = dt.id
    LEFT JOIN dbo.HardwareUnits hu ON r.hardwareUnitId = hu.id
    LEFT JOIN dbo.Hardwares h ON hu.hardwareId = h.id
    LEFT JOIN dbo.Users u ON r.userResolveId = u.Id
    LEFT JOIN dbo.RepairReportDetails rd ON r.id = rd.repairId
    OUTER APPLY (
        SELECT TOP 1
            da.deptId,
            da.startDate,
            dep.name AS deptName
        FROM dbo.DeviceAssignments da
        JOIN dbo.Departments dep ON dep.id = da.deptId
        WHERE da.deviceId = r.deviceId
          AND da.startDate <= COALESCE(r.brokenDate, GETDATE())
          AND (da.endDate IS NULL OR da.endDate >= COALESCE(r.brokenDate, GETDATE()))
        ORDER BY
            CASE WHEN da.isInactive = 0 AND da.endDate IS NULL THEN 0 ELSE 1 END ASC,
            da.startDate DESC,
            da.id DESC
    ) ASG_AT_BROKEN
    OUTER APPLY (
        SELECT TOP 1
            da2.deptId,
            da2.startDate,
            dep2.name AS deptName
        FROM dbo.DeviceAssignments da2
        JOIN dbo.Departments dep2 ON dep2.id = da2.deptId
        WHERE da2.deviceId = r.deviceId
        ORDER BY
            CASE WHEN da2.isInactive = 0 AND da2.endDate IS NULL THEN 0 ELSE 1 END ASC,
            da2.startDate DESC,
            da2.id DESC
    ) ASG_FALLBACK
    OUTER APPLY (
        SELECT
            STRING_AGG(
                CONCAT(h2.name, CASE WHEN hu2.code IS NOT NULL THEN CONCAT(N' (', hu2.code, N')') ELSE N'' END),
                N', '
            ) WITHIN GROUP (ORDER BY h2.name ASC, hu2.id ASC) AS hardwareNameAgg,
            STRING_AGG(ISNULL(hu2.serialNumber, hu2.code), ', ')
                WITHIN GROUP (ORDER BY h2.name ASC, hu2.id ASC) AS serialNumberAgg
        FROM dbo.RepairHardwareUnits rhu
        JOIN dbo.HardwareUnits hu2 ON hu2.id = rhu.hardwareUnitId
        JOIN dbo.Hardwares h2 ON h2.id = hu2.hardwareId
        WHERE rhu.repairId = r.id
    ) RHU_PRINT
    WHERE r.id = @pRepairId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RepairReportDetails_GetByRepairId
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vDefaultDirector NVARCHAR(200) = N'';
    DECLARE @vDefaultFinanceHead NVARCHAR(200) = N'';
    DECLARE @vDefaultAdminHead NVARCHAR(200) = N'';
    DECLARE @vDefaultItRep NVARCHAR(200) = N'';

    SELECT TOP 1 @vDefaultDirector = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_director_name';

    SELECT TOP 1 @vDefaultFinanceHead = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_finance_head_name';

    SELECT TOP 1 @vDefaultAdminHead = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_admin_head_name';

    SELECT TOP 1 @vDefaultItRep = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings WHERE settingKey = 'default_it_rep_name';

    SELECT
        rd.id,
        rd.repairId,
        rd.deviceUseDate,
        rd.damageDescription,
        rd.surveyResult,
        rd.surveyPerson1Name,
        rd.surveyPerson1Date,
        rd.surveyPerson2Name,
        rd.surveyPerson2Date,
        rd.surveyPerson3Name,
        rd.surveyPerson3Date,
        rd.repairMethod,
        rd.expectedRepairHours,
        rd.expectedStartTime,
        rd.expectedEndTime,
        rd.estimatedCost,
        rd.actualRepairHours,
        rd.actualStartTime,
        rd.actualEndTime,
        rd.repairResult,
        rd.repairResultOther,
        rd.repairContent,
        rd.operationStatus,
        rd.acceptanceResult,
        rd.acceptanceNote,
        rd.departmentRepresentativeName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.financeDeptHeadName)), N''), @vDefaultFinanceHead) AS financeDeptHeadName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.adminDeptHeadName)), N''), @vDefaultAdminHead) AS adminDeptHeadName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.directorName)), N''), @vDefaultDirector) AS directorName,
        rd.repairTechnicianName,
        COALESCE(NULLIF(LTRIM(RTRIM(rd.itRepresentativeName)), N''), @vDefaultItRep) AS itRepresentativeName,
        rd.createdAt,
        rd.updatedAt
    FROM dbo.RepairReportDetails rd
    WHERE rd.repairId = @pRepairId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RepairReportDetails_GetDefaultDeviceUseDate
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT TOP 1
        da.startDate AS defaultDeviceUseDate
    FROM dbo.Repairs r
    INNER JOIN dbo.DeviceAssignments da
        ON r.deviceId = da.deviceId
    WHERE r.id = @pRepairId
    ORDER BY
        CASE
            WHEN da.startDate <= COALESCE(r.brokenDate, GETDATE())
                 AND (da.endDate IS NULL OR da.endDate >= COALESCE(r.brokenDate, GETDATE()))
            THEN 0
            WHEN da.endDate IS NULL THEN 1
            ELSE 2
        END ASC,
        da.startDate DESC,
        da.id DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RepairReportDetails_GetSurveyUsers
    @pDeptId INT = NULL,
    @pDeptCode VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vTargetDeptId INT = @pDeptId;
    DECLARE @vTargetDeptCode VARCHAR(20) = NULLIF(LTRIM(RTRIM(@pDeptCode)), '');

    IF @vTargetDeptCode IS NOT NULL
    BEGIN
        SELECT TOP 1 @vTargetDeptId = id
        FROM dbo.Departments
        WHERE code = @vTargetDeptCode;
    END
    ELSE IF @vTargetDeptId IS NULL
    BEGIN
        SELECT TOP 1 @vTargetDeptCode = ISNULL(NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), ''), 'PCNTT')
        FROM dbo.SystemSettings
        WHERE settingKey = 'it_department_code';

        SELECT TOP 1 @vTargetDeptId = id
        FROM dbo.Departments
        WHERE code = ISNULL(@vTargetDeptCode, 'PCNTT');
    END

    SELECT
        U.Id AS id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE (@vTargetDeptId IS NULL OR U.deptId = @vTargetDeptId)
      AND (U.IsInactive IS NULL OR U.IsInactive = 0)
    ORDER BY U.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_RepairReportDetails_Upsert
    @pRepairId INT,
    @pDeviceUseDate DATE = NULL,
    @pDamageDescription NVARCHAR(1000) = NULL,
    @pSurveyResult NVARCHAR(1000) = NULL,
    @pSurveyPerson1Name NVARCHAR(100) = NULL,
    @pSurveyPerson1Date DATE = NULL,
    @pSurveyPerson2Name NVARCHAR(100) = NULL,
    @pSurveyPerson2Date DATE = NULL,
    @pSurveyPerson3Name NVARCHAR(100) = NULL,
    @pSurveyPerson3Date DATE = NULL,
    @pRepairMethod NVARCHAR(20) = NULL,
    @pExpectedRepairHours DECIMAL(10,2) = NULL,
    @pExpectedStartTime NVARCHAR(50) = NULL,
    @pExpectedEndTime NVARCHAR(50) = NULL,
    @pEstimatedCost DECIMAL(18,0) = NULL,
    @pActualRepairHours DECIMAL(10,2) = NULL,
    @pActualStartTime NVARCHAR(50) = NULL,
    @pActualEndTime NVARCHAR(50) = NULL,
    @pRepairResult NVARCHAR(20) = NULL,
    @pRepairResultOther NVARCHAR(255) = NULL,
    @pRepairContent NVARCHAR(1000) = NULL,
    @pOperationStatus NVARCHAR(20) = NULL,
    @pAcceptanceResult NVARCHAR(20) = NULL,
    @pAcceptanceNote NVARCHAR(1000) = NULL,
    @pDepartmentRepresentativeName NVARCHAR(100) = NULL,
    @pFinanceDeptHeadName NVARCHAR(100) = NULL,
    @pAdminDeptHeadName NVARCHAR(100) = NULL,
    @pDirectorName NVARCHAR(100) = NULL,
    @pRepairTechnicianName NVARCHAR(100) = NULL,
    @pItRepresentativeName NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Repairs WHERE id = @pRepairId)
        THROW 50004, N'Phiếu sửa chữa không tồn tại.', 1;

    IF EXISTS (SELECT 1 FROM dbo.RepairReportDetails WHERE repairId = @pRepairId)
    BEGIN
        UPDATE dbo.RepairReportDetails
        SET deviceUseDate = @pDeviceUseDate,
            damageDescription = @pDamageDescription,
            surveyResult = @pSurveyResult,
            surveyPerson1Name = @pSurveyPerson1Name,
            surveyPerson1Date = @pSurveyPerson1Date,
            surveyPerson2Name = @pSurveyPerson2Name,
            surveyPerson2Date = @pSurveyPerson2Date,
            surveyPerson3Name = @pSurveyPerson3Name,
            surveyPerson3Date = @pSurveyPerson3Date,
            repairMethod = @pRepairMethod,
            expectedRepairHours = @pExpectedRepairHours,
            expectedStartTime = @pExpectedStartTime,
            expectedEndTime = @pExpectedEndTime,
            estimatedCost = @pEstimatedCost,
            actualRepairHours = @pActualRepairHours,
            actualStartTime = @pActualStartTime,
            actualEndTime = @pActualEndTime,
            repairResult = @pRepairResult,
            repairResultOther = @pRepairResultOther,
            repairContent = @pRepairContent,
            operationStatus = @pOperationStatus,
            acceptanceResult = @pAcceptanceResult,
            acceptanceNote = @pAcceptanceNote,
            departmentRepresentativeName = @pDepartmentRepresentativeName,
            financeDeptHeadName = @pFinanceDeptHeadName,
            adminDeptHeadName = @pAdminDeptHeadName,
            directorName = @pDirectorName,
            repairTechnicianName = @pRepairTechnicianName,
            itRepresentativeName = @pItRepresentativeName,
            updatedAt = GETDATE()
        WHERE repairId = @pRepairId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.RepairReportDetails (
            repairId, deviceUseDate, damageDescription, surveyResult,
            surveyPerson1Name, surveyPerson1Date, surveyPerson2Name, surveyPerson2Date,
            surveyPerson3Name, surveyPerson3Date, repairMethod,
            expectedRepairHours, expectedStartTime, expectedEndTime, estimatedCost,
            actualRepairHours, actualStartTime, actualEndTime,
            repairResult, repairResultOther, repairContent,
            operationStatus, acceptanceResult, acceptanceNote,
            departmentRepresentativeName, financeDeptHeadName, adminDeptHeadName,
            directorName, repairTechnicianName, itRepresentativeName
        )
        VALUES (
            @pRepairId, @pDeviceUseDate, @pDamageDescription, @pSurveyResult,
            @pSurveyPerson1Name, @pSurveyPerson1Date, @pSurveyPerson2Name, @pSurveyPerson2Date,
            @pSurveyPerson3Name, @pSurveyPerson3Date, @pRepairMethod,
            @pExpectedRepairHours, @pExpectedStartTime, @pExpectedEndTime, @pEstimatedCost,
            @pActualRepairHours, @pActualStartTime, @pActualEndTime,
            @pRepairResult, @pRepairResultOther, @pRepairContent,
            @pOperationStatus, @pAcceptanceResult, @pAcceptanceNote,
            @pDepartmentRepresentativeName, @pFinanceDeptHeadName, @pAdminDeptHeadName,
            @pDirectorName, @pRepairTechnicianName, @pItRepresentativeName
        );
    END

    SELECT
        CAST(1 AS BIT) AS success,
        N'Lưu thông tin biểu mẫu sửa chữa thành công' AS message;
END
GO

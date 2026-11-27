/*
  04_sp_assignments.sql
  Task T1.12 (DATA-SCHEMA.md 2.3 #14, 4, 4.1, 4.2 & IMPLEMENTATION-PLAN.md T1.12):
  - sp_DeviceAssignments_Get_Paged (Group B: recordsets[0]=data + rowVersion, recordsets[1]=[{ total, totalItems }])
  - sp_DeviceAssignments_GetById
  - sp_DeviceAssignments_Create (blocks duplicate active assignment -> 50009, blocks inactive/under-repair device -> 50009)
  - sp_DeviceAssignments_Update (rowVersion check -> 50010, endDate >= startDate -> 50001)
  - sp_DeviceAssignments_Revoke (rowVersion check -> 50010, preserves history with endDate & isInactive=1)
  - sp_DeviceAssignments_Transfer (1 Transaction: checks rowVersion -> 50010, closes old assignment, opens new assignment)
  - sp_DeviceAssignments_Delete
  - sp_DeviceAssignments_GetPrintDataById (exact 1-1 {{placeholder}} columns per DATA-SCHEMA.md 4.2 #1,
    STRING_AGG hardwareSummary + default signers from dbo.SystemSettings)
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Get_Paged
    @pStatus VARCHAR(10) = 'active', -- 'active', 'revoked', 'all'
    @pDeviceNameSearch NVARCHAR(100) = NULL,
    @pDeptNameSearch NVARCHAR(100) = NULL,
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pDeptId INT = NULL,
    @pDeviceId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vStatus VARCHAR(10) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pStatus)), ''), 'active'));

    DECLARE @vDevicePattern NVARCHAR(110) = NULL;
    DECLARE @vDeptPattern NVARCHAR(110) = NULL;

    IF @pDeviceNameSearch IS NOT NULL AND LTRIM(RTRIM(@pDeviceNameSearch)) <> N''
        SET @vDevicePattern = CASE
            WHEN CHARINDEX(N'%', @pDeviceNameSearch) > 0 THEN @pDeviceNameSearch
            ELSE N'%' + LTRIM(RTRIM(@pDeviceNameSearch)) + N'%'
        END;

    IF @pDeptNameSearch IS NOT NULL AND LTRIM(RTRIM(@pDeptNameSearch)) <> N''
        SET @vDeptPattern = CASE
            WHEN CHARINDEX(N'%', @pDeptNameSearch) > 0 THEN @pDeptNameSearch
            ELSE N'%' + LTRIM(RTRIM(@pDeptNameSearch)) + N'%'
        END;

    -- Group B (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ total, totalItems }]
    SELECT
        a.id,
        a.deviceId,
        a.deptId,
        a.startDate,
        a.endDate,
        a.note,
        a.isInactive,
        a.rowVersion,
        D.code AS deviceCode,
        D.name AS deviceName,
        de.name AS deptName,
        DT.name AS deviceType,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                WHERE R.deviceId = D.id
                  AND R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
            ) THEN 1 ELSE 0
        END AS isUnderRepair,
        de.code AS deptCode,
        DT.code AS deviceTypeCode,
        DT.isPrinter
    FROM dbo.DeviceAssignments a
    JOIN dbo.Devices D ON D.id = a.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    JOIN dbo.Departments de ON de.id = a.deptId
    WHERE (
            @vStatus = 'all'
            OR (@vStatus = 'active' AND a.endDate IS NULL AND a.isInactive = 0)
            OR (@vStatus = 'revoked' AND (a.endDate IS NOT NULL OR a.isInactive = 1))
          )
      AND (@vDevicePattern IS NULL OR D.name LIKE @vDevicePattern OR D.code LIKE @vDevicePattern)
      AND (@vDeptPattern IS NULL OR de.name LIKE @vDeptPattern OR de.code LIKE @vDeptPattern)
      AND (@pDeptId IS NULL OR a.deptId = @pDeptId)
      AND (@pDeviceId IS NULL OR a.deviceId = @pDeviceId)
    ORDER BY a.startDate DESC, a.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS total,
        COUNT(1) AS totalItems
    FROM dbo.DeviceAssignments a
    JOIN dbo.Devices D ON D.id = a.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    JOIN dbo.Departments de ON de.id = a.deptId
    WHERE (
            @vStatus = 'all'
            OR (@vStatus = 'active' AND a.endDate IS NULL AND a.isInactive = 0)
            OR (@vStatus = 'revoked' AND (a.endDate IS NOT NULL OR a.isInactive = 1))
          )
      AND (@vDevicePattern IS NULL OR D.name LIKE @vDevicePattern OR D.code LIKE @vDevicePattern)
      AND (@vDeptPattern IS NULL OR de.name LIKE @vDeptPattern OR de.code LIKE @vDeptPattern)
      AND (@pDeptId IS NULL OR a.deptId = @pDeptId)
      AND (@pDeviceId IS NULL OR a.deviceId = @pDeviceId);
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        a.id,
        a.deviceId,
        a.deptId,
        a.startDate,
        a.endDate,
        a.note,
        a.isInactive,
        a.rowVersion,
        D.code AS deviceCode,
        D.name AS deviceName,
        de.code AS deptCode,
        de.name AS deptName,
        DT.name AS deviceType,
        DT.isPrinter,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM dbo.Repairs R
                WHERE R.deviceId = D.id
                  AND R.isInactive = 0
                  AND R.status NOT IN ('completed', 'canceled')
            ) THEN 1 ELSE 0
        END AS isUnderRepair
    FROM dbo.DeviceAssignments a
    JOIN dbo.Devices D ON D.id = a.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    JOIN dbo.Departments de ON de.id = a.deptId
    WHERE a.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Create
    @pDeviceId INT,
    @pDeptId INT,
    @pStartDate DATETIME,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pDeviceId IS NULL OR @pDeptId IS NULL OR @pStartDate IS NULL
        THROW 50001, N'Thiết bị, Khoa/Phòng và ngày bàn giao không được để trống.', 1;

    DECLARE @vDevInactive BIT;
    SELECT @vDevInactive = isInactive FROM dbo.Devices WHERE id = @pDeviceId;
    IF @vDevInactive IS NULL
        THROW 50004, N'Không tìm thấy thiết bị.', 1;
    IF @vDevInactive = 1
        THROW 50009, N'Không thể bàn giao thiết bị đang ở trạng thái tạm ngưng.', 1;

    DECLARE @vDeptInactive BIT;
    SELECT @vDeptInactive = isInactive FROM dbo.Departments WHERE id = @pDeptId;
    IF @vDeptInactive IS NULL
        THROW 50004, N'Không tìm thấy Khoa/Phòng.', 1;
    IF @vDeptInactive = 1
        THROW 50009, N'Không thể bàn giao cho Khoa/Phòng đang tạm ngưng.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (
            SELECT 1
            FROM dbo.DeviceAssignments WITH (UPDLOCK, HOLDLOCK)
            WHERE deviceId = @pDeviceId
              AND isInactive = 0
              AND endDate IS NULL
        )
            THROW 50009, N'Thiết bị đang được bàn giao cho một Khoa/Phòng khác. Vui lòng luân chuyển hoặc thu hồi trước.', 1;

        IF EXISTS (
            SELECT 1
            FROM dbo.Repairs
            WHERE deviceId = @pDeviceId
              AND isInactive = 0
              AND status IN ('opened', 'in-progress')
        )
            THROW 50009, N'Không thể bàn giao thiết bị đang có phiếu sửa chữa chưa hoàn tất.', 1;

        INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, endDate, isInactive, note)
        VALUES (@pDeviceId, @pDeptId, @pStartDate, NULL, 0, @pNote);

        DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

        COMMIT TRANSACTION;

        SELECT
            @vNewId AS newId,
            a.id,
            a.deviceId,
            a.deptId,
            a.startDate,
            a.endDate,
            a.note,
            a.isInactive,
            a.rowVersion
        FROM dbo.DeviceAssignments a
        WHERE a.id = @vNewId;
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

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Update
    @pId INT,
    @pDeptId INT,
    @pStartDate DATETIME,
    @pEndDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vDeviceId INT;
    DECLARE @vCurrentRv BINARY(8);

    SELECT
        @vDeviceId = deviceId,
        @vCurrentRv = rowVersion
    FROM dbo.DeviceAssignments
    WHERE id = @pId;

    IF @vDeviceId IS NULL
        THROW 50004, N'Không tìm thấy bản ghi bàn giao.', 1;

    IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
        THROW 50010, N'Bản ghi bàn giao đã được người khác cập nhật. Vui lòng tải lại.', 1;

    IF @pDeptId IS NULL OR @pStartDate IS NULL
        THROW 50001, N'Khoa/Phòng và ngày bắt đầu là bắt buộc.', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pDeptId)
        THROW 50001, N'Khoa/Phòng không tồn tại.', 1;

    IF @pEndDate IS NOT NULL AND @pEndDate < @pStartDate
        THROW 50001, N'Ngày kết thúc không được nhỏ hơn ngày bàn giao.', 1;

    DECLARE @vIsInactive BIT = CASE WHEN @pEndDate IS NOT NULL THEN 1 ELSE 0 END;

    IF @vIsInactive = 0
       AND EXISTS (
           SELECT 1
           FROM dbo.DeviceAssignments
           WHERE deviceId = @vDeviceId
             AND id <> @pId
             AND isInactive = 0
             AND endDate IS NULL
       )
        THROW 50009, N'Thiết bị đã có một lượt bàn giao đang hiệu lực khác.', 1;

    UPDATE dbo.DeviceAssignments
    SET deptId = @pDeptId,
        startDate = @pStartDate,
        endDate = @pEndDate,
        note = @pNote,
        isInactive = @vIsInactive
    WHERE id = @pId;

    SELECT
        a.id,
        a.deviceId,
        a.deptId,
        a.startDate,
        a.endDate,
        a.note,
        a.isInactive,
        a.rowVersion
    FROM dbo.DeviceAssignments a
    WHERE a.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Revoke
    @pId INT,
    @pEndDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vStartDate DATETIME;
    DECLARE @vEndDate DATETIME;
    DECLARE @vIsInactive BIT;
    DECLARE @vCurrentRv BINARY(8);

    SELECT
        @vStartDate = startDate,
        @vEndDate = endDate,
        @vIsInactive = isInactive,
        @vCurrentRv = rowVersion
    FROM dbo.DeviceAssignments
    WHERE id = @pId;

    IF @vStartDate IS NULL
        THROW 50004, N'Không tìm thấy bản ghi bàn giao.', 1;

    IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
        THROW 50010, N'Bản ghi bàn giao đã được người khác cập nhật. Vui lòng tải lại.', 1;

    IF @vIsInactive = 1 OR @vEndDate IS NOT NULL
        THROW 50009, N'Lượt bàn giao này đã được thu hồi trước đó.', 1;

    DECLARE @vEffectiveEndDate DATETIME = ISNULL(@pEndDate, GETDATE());
    IF @vEffectiveEndDate < @vStartDate
        THROW 50001, N'Ngày thu hồi không được nhỏ hơn ngày bàn giao.', 1;

    UPDATE dbo.DeviceAssignments
    SET endDate = @vEffectiveEndDate,
        isInactive = 1,
        note = COALESCE(@pNote, note)
    WHERE id = @pId;

    SELECT
        a.id,
        a.deviceId,
        a.deptId,
        a.startDate,
        a.endDate,
        a.note,
        a.isInactive,
        a.rowVersion
    FROM dbo.DeviceAssignments a
    WHERE a.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Transfer
    @pAssignmentId INT,
    @pNewDeptId INT,
    @pTransferDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL,
    @pRowVersion BINARY(8) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @pAssignmentId IS NULL OR @pNewDeptId IS NULL
        THROW 50001, N'Mã lượt bàn giao và Khoa/Phòng nhận mới là bắt buộc.', 1;

    DECLARE @vNewDeptInactive BIT;
    SELECT @vNewDeptInactive = isInactive FROM dbo.Departments WHERE id = @pNewDeptId;
    IF @vNewDeptInactive IS NULL
        THROW 50004, N'Không tìm thấy Khoa/Phòng nhận luân chuyển.', 1;
    IF @vNewDeptInactive = 1
        THROW 50009, N'Không thể luân chuyển sang Khoa/Phòng đang tạm ngưng.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        DECLARE @vDeviceId INT;
        DECLARE @vOldDeptId INT;
        DECLARE @vOldStartDate DATETIME;
        DECLARE @vOldEndDate DATETIME;
        DECLARE @vOldInactive BIT;
        DECLARE @vCurrentRv BINARY(8);

        SELECT
            @vDeviceId = deviceId,
            @vOldDeptId = deptId,
            @vOldStartDate = startDate,
            @vOldEndDate = endDate,
            @vOldInactive = isInactive,
            @vCurrentRv = rowVersion
        FROM dbo.DeviceAssignments WITH (UPDLOCK, HOLDLOCK)
        WHERE id = @pAssignmentId;

        IF @vDeviceId IS NULL
            THROW 50004, N'Không tìm thấy bản ghi bàn giao cần luân chuyển.', 1;

        IF @pRowVersion IS NOT NULL AND @vCurrentRv <> @pRowVersion
            THROW 50010, N'Bản ghi bàn giao đã được người khác cập nhật. Vui lòng tải lại.', 1;

        IF @vOldInactive = 1 OR @vOldEndDate IS NOT NULL
            THROW 50009, N'Chỉ được luân chuyển bản ghi bàn giao đang hiệu lực.', 1;

        IF @pNewDeptId = @vOldDeptId
            THROW 50009, N'Khoa/Phòng nhận mới phải khác Khoa/Phòng đang sử dụng.', 1;

        DECLARE @vTransferDate DATETIME = ISNULL(@pTransferDate, GETDATE());
        IF @vTransferDate < @vOldStartDate
            THROW 50001, N'Ngày luân chuyển không được nhỏ hơn ngày bàn giao hiện tại.', 1;

        -- Step 1: Close current active assignment
        UPDATE dbo.DeviceAssignments
        SET endDate = @vTransferDate,
            isInactive = 1
        WHERE id = @pAssignmentId;

        -- Step 2: Open new active assignment to @pNewDeptId
        INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, endDate, note, isInactive)
        VALUES (@vDeviceId, @pNewDeptId, @vTransferDate, NULL, @pNote, 0);

        DECLARE @vNewAssignmentId INT = CAST(SCOPE_IDENTITY() AS INT);

        COMMIT TRANSACTION;

        SELECT
            @pAssignmentId AS oldAssignmentId,
            @vNewAssignmentId AS newAssignmentId,
            a.id,
            a.deviceId,
            @vOldDeptId AS oldDeptId,
            a.deptId AS newDeptId,
            a.deptId,
            a.startDate,
            a.endDate,
            a.note,
            a.isInactive,
            a.rowVersion
        FROM dbo.DeviceAssignments a
        WHERE a.id = @vNewAssignmentId;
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

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceAssignments WHERE id = @pId)
        THROW 50004, N'Không tìm thấy bản ghi bàn giao.', 1;

    DELETE FROM dbo.DeviceAssignments
    WHERE id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceAssignments_GetPrintDataById
    @pAssignmentId INT,
    @pDeptRepName NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceAssignments WHERE id = @pAssignmentId)
        THROW 50004, N'Không tìm thấy bản ghi bàn giao.', 1;

    DECLARE @vItDeptCode VARCHAR(20) = 'PCNTT';
    DECLARE @vItDeptName NVARCHAR(200) = N'Phòng Công Nghệ Thông Tin';
    DECLARE @vItRepName NVARCHAR(200) = N'';
    DECLARE @vAdminHeadName NVARCHAR(200) = N'';
    DECLARE @vDirectorName NVARCHAR(200) = N'';

    SELECT TOP 1 @vItDeptCode = ISNULL(NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), ''), 'PCNTT')
    FROM dbo.SystemSettings
    WHERE settingKey = 'it_department_code';

    SELECT TOP 1 @vItDeptName = name
    FROM dbo.Departments
    WHERE code = @vItDeptCode;
    SET @vItDeptName = ISNULL(@vItDeptName, N'Phòng Công Nghệ Thông Tin');

    SELECT TOP 1 @vItRepName = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings
    WHERE settingKey = 'default_it_rep_name';

    SELECT TOP 1 @vAdminHeadName = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings
    WHERE settingKey = 'default_admin_head_name';

    SELECT TOP 1 @vDirectorName = ISNULL(settingValue, N'')
    FROM dbo.SystemSettings
    WHERE settingKey = 'default_director_name';

    -- Exact 1-1 {{placeholder}} columns per DATA-SCHEMA.md 4.2 #1
    SELECT
        DA.id AS assignmentId,
        CONVERT(VARCHAR(10), DA.startDate, 103) AS handoverDate,
        ISNULL(CONVERT(VARCHAR(10), DA.endDate, 103), '') AS revokeDate,
        RIGHT('0' + CAST(DAY(GETDATE()) AS VARCHAR(2)), 2) AS [day],
        RIGHT('0' + CAST(MONTH(GETDATE()) AS VARCHAR(2)), 2) AS [month],
        CAST(YEAR(GETDATE()) AS VARCHAR(4)) AS [year],
        ISNULL(DA.note, N'') AS note,
        ISNULL(D.code, '') AS deviceCode,
        ISNULL(D.name, N'') AS deviceName,
        ISNULL(DT.name, N'') AS deviceTypeName,
        ISNULL(CONVERT(VARCHAR(10), D.purchaseDate, 103), '') AS purchaseDate,
        ISNULL(CONVERT(VARCHAR(10), D.warrantyDate, 103), N'Không có') AS warrantyDate,
        ISNULL(HW.hardwareSummary, N'Không có linh kiện rời') AS hardwareSummary,
        COALESCE(PREV.fromDeptCode, @vItDeptCode) AS fromDeptCode,
        COALESCE(PREV.fromDeptName, @vItDeptName) AS fromDeptName,
        DP.code AS toDeptCode,
        DP.name AS toDeptName,
        @vItRepName AS itRepName,
        ISNULL(@pDeptRepName, N'') AS deptRepName,
        @vAdminHeadName AS adminHeadName,
        @vDirectorName AS directorName,
        -- Extra raw columns at the end for convenience
        DA.deviceId,
        DA.deptId,
        DA.startDate AS rawStartDate,
        DA.endDate AS rawEndDate,
        DA.isInactive
    FROM dbo.DeviceAssignments DA
    JOIN dbo.Devices D ON D.id = DA.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    JOIN dbo.Departments DP ON DP.id = DA.deptId
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(h.name, N' (', hu.code, N')'), N', ')
                WITHIN GROUP (ORDER BY h.name ASC, hu.id ASC) AS hardwareSummary
        FROM dbo.Devices_HardwareUnits dh
        JOIN dbo.HardwareUnits hu ON hu.id = dh.hardwareUnitId
        JOIN dbo.Hardwares h ON h.id = hu.hardwareId
        WHERE dh.deviceId = D.id
          AND dh.isInactive = 0
    ) HW
    OUTER APPLY (
        SELECT TOP 1
            DP_PREV.code AS fromDeptCode,
            DP_PREV.name AS fromDeptName
        FROM dbo.DeviceAssignments DA_PREV
        JOIN dbo.Departments DP_PREV ON DP_PREV.id = DA_PREV.deptId
        WHERE DA_PREV.deviceId = DA.deviceId
          AND DA_PREV.id <> DA.id
          AND DA_PREV.endDate IS NOT NULL
          AND DA_PREV.endDate <= DA.startDate
        ORDER BY DA_PREV.endDate DESC, DA_PREV.id DESC
    ) PREV
    WHERE DA.id = @pAssignmentId;
END
GO

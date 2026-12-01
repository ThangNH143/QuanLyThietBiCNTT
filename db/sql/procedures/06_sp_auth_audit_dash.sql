/*
  06_sp_auth_audit_dash.sql
  Task T1.14 (DATA-SCHEMA.md 2.1 #4, #5, #7, 4, 4.1 & IMPLEMENTATION-PLAN.md T1.14):
  - Auth / SSO:
    + sp_Auth_GetByUsername
    + sp_Auth_GetAccountById
    + sp_Auth_RecordLoginAttempt (5 failed attempts -> 15-minute temporary lock)
    + sp_Auth_ChangePassword (sets mustChangePassword = 0, passwordChangedAt = GETDATE())
  - Accounts Management:
    + sp_Accounts_GetPaged (Group C: recordsets[0]=data, recordsets[1]=[{ totalItems, total }])
    + sp_Accounts_GetById
    + sp_Accounts_Create
    + sp_Accounts_Update
    + sp_Accounts_ToggleLock
    + sp_Accounts_Unlock
    + sp_Accounts_ResetPassword (sets mustChangePassword = 1)
  - SystemSettings:
    + sp_SystemSettings_GetAll (@pAppCode optional filter)
    + sp_SystemSettings_Upsert (@pAppCode support + valueType validation)
  - AuditLogs:
    + sp_AuditLogs_Create (@pAppCode DEFAULT 'itam')
    + sp_AuditLogs_GetPaged (Group C: recordsets[0]=data, recordsets[1]=[{ totalItems, total }], filters by @pAppCode, date range, etc.)
    + sp_AuditLogs_Purge (24-month retention cleanup, optional @pAppCode)
  - Dashboard & Multi-Dimensional Reports:
    + sp_Dashboard_GetSummary (4 recordsets: kpi, devicesByType, pendingRepairs, printerWarnings)
    + sp_Reports_DeviceUsage (summaryByDeptAndType + items up to 5000 rows + meta.truncated)
    + sp_Reports_RepairSummary (kpi + summaryByType + summaryByDept + items up to 5000 rows using COALESCE(actualRepairHours, expectedRepairHours) & estimatedCost)
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 1. AUTH / SSO (sp_Auth_*)
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.sp_Auth_GetByUsername
    @pUsername VARCHAR(50)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vUsername VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pUsername, '')));

    SELECT
        A.id,
        A.username,
        A.passwordHash,
        A.fullName,
        A.role,
        A.userId,
        U.code AS userCode,
        U.name AS userName,
        U.deptId,
        D.code AS deptCode,
        ISNULL(D.name, N'Phòng Công Nghệ Thông Tin') AS deptName,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.mustChangePassword,
        A.passwordChangedAt,
        A.lastLoginAt,
        A.createdAt,
        A.updatedAt
    FROM dbo.Accounts A
    LEFT JOIN dbo.Users U ON U.Id = A.userId
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE A.username = @vUsername;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Auth_GetAccountById
    @pAccountId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.userId,
        U.code AS userCode,
        U.name AS userName,
        U.deptId,
        D.code AS deptCode,
        ISNULL(D.name, N'Phòng Công Nghệ Thông Tin') AS deptName,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.mustChangePassword,
        A.passwordChangedAt,
        A.lastLoginAt,
        A.createdAt,
        A.updatedAt
    FROM dbo.Accounts A
    LEFT JOIN dbo.Users U ON U.Id = A.userId
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE A.id = @pAccountId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Auth_RecordLoginAttempt
    @pAccountId INT,
    @pIsSuccess BIT,
    @pMaxAttempts INT = 5,
    @pLockoutMinutes INT = 15
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pAccountId)
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    DECLARE @vMax INT = CASE WHEN @pMaxAttempts IS NULL OR @pMaxAttempts < 1 THEN 5 ELSE @pMaxAttempts END;
    DECLARE @vLockMins INT = CASE WHEN @pLockoutMinutes IS NULL OR @pLockoutMinutes < 1 THEN 15 ELSE @pLockoutMinutes END;

    IF @pIsSuccess = 1
    BEGIN
        UPDATE dbo.Accounts
        SET failedLoginAttempts = 0,
            lockedUntil = NULL,
            lastLoginAt = GETDATE(),
            updatedAt = GETDATE()
        WHERE id = @pAccountId;
    END
    ELSE
    BEGIN
        DECLARE @vCurrAttempts INT;
        DECLARE @vCurrLockedUntil DATETIME;

        SELECT
            @vCurrAttempts = failedLoginAttempts,
            @vCurrLockedUntil = lockedUntil
        FROM dbo.Accounts
        WHERE id = @pAccountId;

        -- If a previous temporary lock has already expired, reset counter to 1 on new failure
        DECLARE @vNextAttempts INT = CASE
            WHEN @vCurrLockedUntil IS NOT NULL AND @vCurrLockedUntil <= GETDATE() THEN 1
            ELSE ISNULL(@vCurrAttempts, 0) + 1
        END;

        UPDATE dbo.Accounts
        SET failedLoginAttempts = @vNextAttempts,
            lockedUntil = CASE
                WHEN @vNextAttempts >= @vMax THEN DATEADD(MINUTE, @vLockMins, GETDATE())
                WHEN @vCurrLockedUntil IS NOT NULL AND @vCurrLockedUntil <= GETDATE() THEN NULL
                ELSE @vCurrLockedUntil
            END,
            updatedAt = GETDATE()
        WHERE id = @pAccountId;
    END

    SELECT
        A.id,
        A.username,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.lastLoginAt
    FROM dbo.Accounts A
    WHERE A.id = @pAccountId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Auth_ChangePassword
    @pAccountId INT,
    @pNewPasswordHash VARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pAccountId)
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    DECLARE @vHash VARCHAR(255) = LTRIM(RTRIM(ISNULL(@pNewPasswordHash, '')));
    IF @vHash = ''
        THROW 50001, N'Mật khẩu băm mới không được để trống.', 1;

    UPDATE dbo.Accounts
    SET passwordHash = @vHash,
        mustChangePassword = 0,
        passwordChangedAt = GETDATE(),
        updatedAt = GETDATE()
    WHERE id = @pAccountId;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.mustChangePassword,
        A.passwordChangedAt
    FROM dbo.Accounts A
    WHERE A.id = @pAccountId;
END
GO

-- ============================================================================
-- 2. ACCOUNTS MANAGEMENT (sp_Accounts_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_GetPaged
    @pOffset INT = 0,
    @pLimit INT = 20,
    @pSearch NVARCHAR(100) = NULL,
    @pRole VARCHAR(20) = NULL,
    @pIsLocked BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vRole VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pRole)), ''));
    IF @vRole = 'all' SET @vRole = NULL;

    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = CASE
            WHEN CHARINDEX(N'%', @pSearch) > 0 THEN @pSearch
            ELSE N'%' + LTRIM(RTRIM(@pSearch)) + N'%'
        END;

    -- Group C (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ totalItems, total }]
    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.userId,
        U.code AS userCode,
        U.name AS userName,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.mustChangePassword,
        A.passwordChangedAt,
        A.lastLoginAt,
        A.createdAt,
        A.updatedAt
    FROM dbo.Accounts A
    LEFT JOIN dbo.Users U ON U.Id = A.userId
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE (@vRole IS NULL OR A.role = @vRole)
      AND (@pIsLocked IS NULL OR A.isLocked = @pIsLocked)
      AND (
            @vSearchPattern IS NULL
            OR A.username LIKE @vSearchPattern
            OR A.fullName LIKE @vSearchPattern
            OR ISNULL(U.name, N'') LIKE @vSearchPattern
            OR ISNULL(U.code, '') LIKE @vSearchPattern
          )
    ORDER BY A.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(A.id) AS totalItems,
        COUNT(A.id) AS total
    FROM dbo.Accounts A
    LEFT JOIN dbo.Users U ON U.Id = A.userId
    WHERE (@vRole IS NULL OR A.role = @vRole)
      AND (@pIsLocked IS NULL OR A.isLocked = @pIsLocked)
      AND (
            @vSearchPattern IS NULL
            OR A.username LIKE @vSearchPattern
            OR A.fullName LIKE @vSearchPattern
            OR ISNULL(U.name, N'') LIKE @vSearchPattern
            OR ISNULL(U.code, '') LIKE @vSearchPattern
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.userId,
        U.code AS userCode,
        U.name AS userName,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.mustChangePassword,
        A.passwordChangedAt,
        A.lastLoginAt,
        A.createdAt,
        A.updatedAt
    FROM dbo.Accounts A
    LEFT JOIN dbo.Users U ON U.Id = A.userId
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE A.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_Create
    @pUsername VARCHAR(50),
    @pPasswordHash VARCHAR(255),
    @pFullName NVARCHAR(150),
    @pRole VARCHAR(20),
    @pUserId INT = NULL,
    @pMustChangePassword BIT = 1
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vUsername VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pUsername, '')));
    DECLARE @vHash VARCHAR(255) = LTRIM(RTRIM(ISNULL(@pPasswordHash, '')));
    DECLARE @vFullName NVARCHAR(150) = LTRIM(RTRIM(ISNULL(@pFullName, N'')));
    DECLARE @vRole VARCHAR(20) = LOWER(LTRIM(RTRIM(ISNULL(@pRole, ''))));

    IF @vUsername = '' OR @vHash = '' OR @vFullName = N''
        THROW 50001, N'Tên đăng nhập, mật khẩu và họ tên không được để trống.', 1;

    IF @vRole NOT IN ('admin', 'technician', 'viewer')
        THROW 50001, N'Vai trò không hợp lệ (chỉ nhận admin, technician, viewer).', 1;

    IF EXISTS (SELECT 1 FROM dbo.Accounts WHERE username = @vUsername)
        THROW 50009, N'Tên đăng nhập đã tồn tại.', 1;

    IF @pUserId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pUserId)
            THROW 50001, N'Nhân sự liên kết không tồn tại.', 1;

        IF EXISTS (SELECT 1 FROM dbo.Accounts WHERE userId = @pUserId)
            THROW 50009, N'Nhân sự này đã được liên kết với một tài khoản khác.', 1;
    END

    INSERT INTO dbo.Accounts (
        username, passwordHash, fullName, role, userId, isLocked,
        failedLoginAttempts, lockedUntil, mustChangePassword, createdAt
    )
    VALUES (
        @vUsername, @vHash, @vFullName, @vRole, @pUserId, 0,
        0, NULL, ISNULL(@pMustChangePassword, 1), GETDATE()
    );

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.userId,
        A.isLocked,
        A.mustChangePassword,
        A.createdAt
    FROM dbo.Accounts A
    WHERE A.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_Update
    @pId INT,
    @pFullName NVARCHAR(150),
    @pRole VARCHAR(20),
    @pUserId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCurrRole VARCHAR(20);
    SELECT @vCurrRole = role FROM dbo.Accounts WHERE id = @pId;

    IF @vCurrRole IS NULL
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    DECLARE @vFullName NVARCHAR(150) = LTRIM(RTRIM(ISNULL(@pFullName, N'')));
    DECLARE @vRole VARCHAR(20) = LOWER(LTRIM(RTRIM(ISNULL(@pRole, ''))));

    IF @vFullName = N''
        THROW 50001, N'Họ tên không được để trống.', 1;

    IF @vRole NOT IN ('admin', 'technician', 'viewer')
        THROW 50001, N'Vai trò không hợp lệ (chỉ nhận admin, technician, viewer).', 1;

    IF @pUserId IS NOT NULL
    BEGIN
        IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pUserId)
            THROW 50001, N'Nhân sự liên kết không tồn tại.', 1;

        IF EXISTS (SELECT 1 FROM dbo.Accounts WHERE userId = @pUserId AND id <> @pId)
            THROW 50009, N'Nhân sự này đã được liên kết với một tài khoản khác.', 1;
    END

    IF @vCurrRole = 'admin' AND @vRole <> 'admin'
       AND NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE role = 'admin' AND isLocked = 0 AND id <> @pId)
        THROW 50009, N'Không thể hạ quyền tài khoản Quản trị viên hoạt động cuối cùng.', 1;

    UPDATE dbo.Accounts
    SET fullName = @vFullName,
        role = @vRole,
        userId = @pUserId,
        updatedAt = GETDATE()
    WHERE id = @pId;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.userId,
        A.isLocked,
        A.mustChangePassword,
        A.updatedAt
    FROM dbo.Accounts A
    WHERE A.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_ToggleLock
    @pId INT,
    @pActorAccountId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCurrLocked BIT;
    DECLARE @vCurrRole VARCHAR(20);

    SELECT
        @vCurrLocked = isLocked,
        @vCurrRole = role
    FROM dbo.Accounts
    WHERE id = @pId;

    IF @vCurrLocked IS NULL
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    IF @pActorAccountId IS NOT NULL AND @pId = @pActorAccountId
        THROW 50009, N'Không thể tự khóa tài khoản đang đăng nhập của chính mình.', 1;

    IF @vCurrLocked = 0 AND @vCurrRole = 'admin'
       AND NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE role = 'admin' AND isLocked = 0 AND id <> @pId)
        THROW 50009, N'Không thể khóa tài khoản Quản trị viên hoạt động cuối cùng.', 1;

    DECLARE @vNextLocked BIT = CASE WHEN @vCurrLocked = 1 THEN 0 ELSE 1 END;

    UPDATE dbo.Accounts
    SET isLocked = @vNextLocked,
        failedLoginAttempts = CASE WHEN @vNextLocked = 0 THEN 0 ELSE failedLoginAttempts END,
        lockedUntil = CASE WHEN @vNextLocked = 0 THEN NULL ELSE lockedUntil END,
        updatedAt = GETDATE()
    WHERE id = @pId;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.updatedAt
    FROM dbo.Accounts A
    WHERE A.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_Unlock
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pId)
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    UPDATE dbo.Accounts
    SET isLocked = 0,
        failedLoginAttempts = 0,
        lockedUntil = NULL,
        updatedAt = GETDATE()
    WHERE id = @pId;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.isLocked,
        A.failedLoginAttempts,
        A.lockedUntil,
        A.updatedAt
    FROM dbo.Accounts A
    WHERE A.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Accounts_ResetPassword
    @pId INT,
    @pNewPasswordHash VARCHAR(255)
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @pId)
        THROW 50004, N'Không tìm thấy tài khoản.', 1;

    DECLARE @vHash VARCHAR(255) = LTRIM(RTRIM(ISNULL(@pNewPasswordHash, '')));
    IF @vHash = ''
        THROW 50001, N'Mật khẩu băm mới không được để trống.', 1;

    UPDATE dbo.Accounts
    SET passwordHash = @vHash,
        mustChangePassword = 1,
        failedLoginAttempts = 0,
        lockedUntil = NULL,
        updatedAt = GETDATE()
    WHERE id = @pId;

    SELECT
        A.id,
        A.username,
        A.fullName,
        A.role,
        A.mustChangePassword,
        A.updatedAt
    FROM dbo.Accounts A
    WHERE A.id = @pId;
END
GO

-- ============================================================================
-- 3. SYSTEM SETTINGS (sp_SystemSettings_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_SystemSettings_GetAll
    @pAppCode VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vAppCode VARCHAR(30) = LOWER(NULLIF(LTRIM(RTRIM(@pAppCode)), ''));
    IF @vAppCode = 'all' SET @vAppCode = NULL;

    SELECT
        SS.settingKey,
        SS.settingValue,
        SS.appCode,
        SS.groupName,
        SS.label,
        SS.description,
        SS.valueType,
        SS.updatedByAccountId,
        A.username AS updatedByUsername,
        SS.updatedAt
    FROM dbo.SystemSettings SS
    LEFT JOIN dbo.Accounts A ON A.id = SS.updatedByAccountId
    WHERE @vAppCode IS NULL
       OR SS.appCode = @vAppCode
       OR SS.appCode = 'global'
    ORDER BY SS.groupName ASC, SS.settingKey ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_SystemSettings_Upsert
    @pSettingKey VARCHAR(100),
    @pSettingValue NVARCHAR(500) = NULL,
    @pUpdatedByAccountId INT = NULL,
    @pAppCode VARCHAR(30) = NULL,
    @pGroupName VARCHAR(50) = NULL,
    @pLabel NVARCHAR(200) = NULL,
    @pDescription NVARCHAR(300) = NULL,
    @pValueType VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vKey VARCHAR(100) = LTRIM(RTRIM(ISNULL(@pSettingKey, '')));
    IF @vKey = ''
        THROW 50001, N'Khóa cấu hình (settingKey) không được để trống.', 1;

    DECLARE @vExistingType VARCHAR(20);
    SELECT @vExistingType = valueType
    FROM dbo.SystemSettings
    WHERE settingKey = @vKey;

    DECLARE @vEffectiveType VARCHAR(20) = LOWER(COALESCE(@vExistingType, NULLIF(LTRIM(RTRIM(@pValueType)), ''), 'string'));
    IF @vEffectiveType NOT IN ('string', 'int', 'bool')
        THROW 50001, N'Kiểu giá trị cấu hình (valueType) không hợp lệ.', 1;

    IF @vEffectiveType = 'int' AND TRY_CAST(NULLIF(LTRIM(RTRIM(@pSettingValue)), N'') AS INT) IS NULL
        THROW 50001, N'Giá trị cấu hình phải là số nguyên hợp lệ.', 1;

    IF @vEffectiveType = 'bool' AND LOWER(LTRIM(RTRIM(ISNULL(@pSettingValue, '')))) NOT IN ('true', 'false', '1', '0')
        THROW 50001, N'Giá trị cấu hình kiểu bool phải là true/false hoặc 1/0.', 1;

    IF @vExistingType IS NOT NULL
    BEGIN
        UPDATE dbo.SystemSettings
        SET settingValue = ISNULL(@pSettingValue, N''),
            appCode = COALESCE(NULLIF(LTRIM(RTRIM(@pAppCode)), ''), appCode),
            groupName = COALESCE(NULLIF(LTRIM(RTRIM(@pGroupName)), ''), groupName),
            label = COALESCE(NULLIF(LTRIM(RTRIM(@pLabel)), N''), label),
            description = COALESCE(@pDescription, description),
            updatedByAccountId = COALESCE(@pUpdatedByAccountId, updatedByAccountId),
            updatedAt = GETDATE()
        WHERE settingKey = @vKey;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.SystemSettings (
            settingKey, settingValue, appCode, groupName, label, description, valueType, updatedByAccountId, updatedAt
        )
        VALUES (
            @vKey,
            ISNULL(@pSettingValue, N''),
            ISNULL(NULLIF(LTRIM(RTRIM(@pAppCode)), ''), 'global'),
            ISNULL(NULLIF(LTRIM(RTRIM(@pGroupName)), ''), 'general'),
            ISNULL(NULLIF(LTRIM(RTRIM(@pLabel)), N''), @vKey),
            @pDescription,
            @vEffectiveType,
            @pUpdatedByAccountId,
            GETDATE()
        );
    END

    SELECT
        SS.settingKey,
        SS.settingValue,
        SS.appCode,
        SS.groupName,
        SS.label,
        SS.description,
        SS.valueType,
        SS.updatedByAccountId,
        SS.updatedAt
    FROM dbo.SystemSettings SS
    WHERE SS.settingKey = @vKey;
END
GO

-- ============================================================================
-- 4. AUDIT LOGS (sp_AuditLogs_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_AuditLogs_Create
    @pAccountId INT = NULL,
    @pUsername VARCHAR(50) = NULL,
    @pAction VARCHAR(50),
    @pEntityType VARCHAR(50),
    @pEntityId VARCHAR(50) = NULL,
    @pSummary NVARCHAR(500),
    @pPayloadJson NVARCHAR(MAX) = NULL,
    @pIpAddress VARCHAR(45) = NULL,
    @pAppCode VARCHAR(30) = 'itam'
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vAction VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pAction, '')));
    DECLARE @vEntityType VARCHAR(50) = LTRIM(RTRIM(ISNULL(@pEntityType, '')));
    DECLARE @vSummary NVARCHAR(500) = LTRIM(RTRIM(ISNULL(@pSummary, N'')));
    DECLARE @vAppCode VARCHAR(30) = ISNULL(NULLIF(LTRIM(RTRIM(@pAppCode)), ''), 'itam');

    IF @vAction = '' OR @vEntityType = '' OR @vSummary = N''
        THROW 50001, N'Thông tin action, entityType và summary của nhật ký là bắt buộc.', 1;

    INSERT INTO dbo.AuditLogs (
        appCode, accountId, username, action, entityType, entityId, summary, payloadJson, ipAddress, createdAt
    )
    VALUES (
        @vAppCode, @pAccountId, @pUsername, @vAction, @vEntityType, @pEntityId, @vSummary, @pPayloadJson, @pIpAddress, GETDATE()
    );

    DECLARE @vNewId BIGINT = CAST(SCOPE_IDENTITY() AS BIGINT);

    SELECT
        @vNewId AS newId,
        AL.id,
        AL.appCode,
        AL.accountId,
        AL.username,
        AL.action,
        AL.entityType,
        AL.entityId,
        AL.summary,
        AL.payloadJson,
        AL.ipAddress,
        AL.createdAt
    FROM dbo.AuditLogs AL
    WHERE AL.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_AuditLogs_GetPaged
    @pOffset INT = 0,
    @pLimit INT = 20,
    @pAppCode VARCHAR(30) = NULL,
    @pUsername VARCHAR(50) = NULL,
    @pAction VARCHAR(50) = NULL,
    @pEntityType VARCHAR(50) = NULL,
    @pStartDate DATETIME = NULL,
    @pEndDate DATETIME = NULL,
    @pSearch NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vAppCode VARCHAR(30) = NULLIF(LTRIM(RTRIM(@pAppCode)), '');
    DECLARE @vUsername VARCHAR(50) = NULLIF(LTRIM(RTRIM(@pUsername)), '');
    DECLARE @vAction VARCHAR(50) = NULLIF(LTRIM(RTRIM(@pAction)), '');
    DECLARE @vEntityType VARCHAR(50) = NULLIF(LTRIM(RTRIM(@pEntityType)), '');

    IF LOWER(@vAppCode) = 'all' SET @vAppCode = NULL;
    IF LOWER(@vAction) = 'all' SET @vAction = NULL;
    IF LOWER(@vEntityType) = 'all' SET @vEntityType = NULL;

    DECLARE @vSearchPattern NVARCHAR(110) = NULL;
    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = CASE
            WHEN CHARINDEX(N'%', @pSearch) > 0 THEN @pSearch
            ELSE N'%' + LTRIM(RTRIM(@pSearch)) + N'%'
        END;

    -- Group C (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ totalItems, total }]
    SELECT
        AL.id,
        AL.appCode,
        AL.accountId,
        AL.username,
        A.fullName AS accountFullName,
        AL.action,
        AL.entityType,
        AL.entityId,
        AL.summary,
        AL.payloadJson,
        AL.ipAddress,
        AL.createdAt
    FROM dbo.AuditLogs AL
    LEFT JOIN dbo.Accounts A ON A.id = AL.accountId
    WHERE (@vAppCode IS NULL OR AL.appCode = @vAppCode)
      AND (@vUsername IS NULL OR AL.username LIKE '%' + @vUsername + '%')
      AND (@vAction IS NULL OR AL.action = @vAction)
      AND (@vEntityType IS NULL OR AL.entityType = @vEntityType)
      AND (@pStartDate IS NULL OR AL.createdAt >= @pStartDate)
      AND (@pEndDate IS NULL OR AL.createdAt < DATEADD(DAY, 1, @pEndDate))
      AND (
            @vSearchPattern IS NULL
            OR AL.summary LIKE @vSearchPattern
            OR ISNULL(AL.username, '') LIKE @vSearchPattern
            OR ISNULL(AL.entityId, '') LIKE @vSearchPattern
          )
    ORDER BY AL.createdAt DESC, AL.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT
        COUNT(1) AS totalItems,
        COUNT(1) AS total
    FROM dbo.AuditLogs AL
    WHERE (@vAppCode IS NULL OR AL.appCode = @vAppCode)
      AND (@vUsername IS NULL OR AL.username LIKE '%' + @vUsername + '%')
      AND (@vAction IS NULL OR AL.action = @vAction)
      AND (@vEntityType IS NULL OR AL.entityType = @vEntityType)
      AND (@pStartDate IS NULL OR AL.createdAt >= @pStartDate)
      AND (@pEndDate IS NULL OR AL.createdAt < DATEADD(DAY, 1, @pEndDate))
      AND (
            @vSearchPattern IS NULL
            OR AL.summary LIKE @vSearchPattern
            OR ISNULL(AL.username, '') LIKE @vSearchPattern
            OR ISNULL(AL.entityId, '') LIKE @vSearchPattern
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_AuditLogs_Purge
    @pRetentionMonths INT = 24,
    @pAppCode VARCHAR(30) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vMonths INT = CASE WHEN @pRetentionMonths IS NULL OR @pRetentionMonths < 1 THEN 24 ELSE @pRetentionMonths END;
    DECLARE @vCutoff DATETIME = DATEADD(MONTH, -@vMonths, GETDATE());
    DECLARE @vAppCode VARCHAR(30) = NULLIF(LTRIM(RTRIM(@pAppCode)), '');

    DELETE FROM dbo.AuditLogs
    WHERE createdAt < @vCutoff
      AND (@vAppCode IS NULL OR appCode = @vAppCode);

    DECLARE @vDeleted INT = @@ROWCOUNT;

    SELECT
        @vDeleted AS deletedCount,
        @vCutoff AS cutoffDate,
        @vMonths AS retentionMonths;
END
GO

-- ============================================================================
-- 5. DASHBOARD & MULTI-DIMENSIONAL REPORTS (sp_Dashboard_*, sp_Reports_*)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Dashboard_GetSummary
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vDrumWarnRefills INT = 3;
    DECLARE @vCartridgeWarnRefills INT = 5;

    SELECT TOP 1 @vDrumWarnRefills = ISNULL(TRY_CAST(settingValue AS INT), 3)
    FROM dbo.SystemSettings
    WHERE settingKey = 'printer_drum_warn_refills';

    SELECT TOP 1 @vCartridgeWarnRefills = ISNULL(TRY_CAST(settingValue AS INT), 5)
    FROM dbo.SystemSettings
    WHERE settingKey = 'printer_cartridge_warn_refills';

    DECLARE @vActiveRepairsCount INT = (
        SELECT COUNT(1)
        FROM dbo.Repairs R
        WHERE R.isInactive = 0
          AND R.status IN ('opened', 'in-progress')
    );

    DECLARE @vMonthStart DATETIME = DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1);
    DECLARE @vNextMonthStart DATETIME = DATEADD(MONTH, 1, @vMonthStart);

    DECLARE @vMonthlyRefills INT = (
        SELECT COUNT(1)
        FROM dbo.PrinterServiceLogs PSL
        WHERE PSL.isCanceled = 0
          AND PSL.actionType = 'refill'
          AND PSL.serviceDate >= @vMonthStart
          AND PSL.serviceDate < @vNextMonthStart
    );

    -- Materialize device status snapshot ONCE so Recordsets 1, 2, and 4 avoid scanning vw_DeviceCurrentStatus 3 times
    SELECT
        V.id,
        V.code,
        V.name,
        V.deviceTypeId,
        V.isPrinter,
        V.isInactive,
        V.usageStatus,
        V.warrantyStatus,
        V.currentDeptId,
        V.currentDeptName
    INTO #DashDevices
    FROM dbo.vw_DeviceCurrentStatus V;

    -- Recordset 1 (kpi): 5 top KPI cards + inactiveDevices + monthlyRefills
    -- Decision 19: totalDevices = in_use + in_stock + under_repair (excludes inactive); totalDevices + inactiveDevices = total dbo.Devices
    SELECT
        ISNULL(SUM(CASE WHEN V.usageStatus IN ('in_use', 'in_stock', 'under_repair') THEN 1 ELSE 0 END), 0) AS totalDevices,
        ISNULL(SUM(CASE WHEN V.usageStatus = 'in_use' THEN 1 ELSE 0 END), 0) AS assignedDevices,
        ISNULL(SUM(CASE WHEN V.usageStatus = 'in_stock' THEN 1 ELSE 0 END), 0) AS availableDevices,
        @vActiveRepairsCount AS activeRepairs,
        ISNULL(SUM(CASE WHEN V.usageStatus = 'under_repair' THEN 1 ELSE 0 END), 0) AS underRepairDevices,
        ISNULL(SUM(CASE WHEN V.usageStatus = 'inactive' THEN 1 ELSE 0 END), 0) AS inactiveDevices,
        @vMonthlyRefills AS monthlyRefills,
        ISNULL(SUM(CASE WHEN V.isInactive = 0 AND V.warrantyStatus = 'expiring' THEN 1 ELSE 0 END), 0) AS expiringWarranties,
        ISNULL(SUM(CASE WHEN V.isInactive = 0 AND V.warrantyStatus = 'expired' THEN 1 ELSE 0 END), 0) AS expiredWarranties
    FROM #DashDevices V;

    -- Recordset 2 (devicesByType): Device counts by DeviceType
    SELECT
        DT.id AS deviceTypeId,
        DT.code AS deviceTypeCode,
        DT.name AS deviceTypeName,
        DT.isPrinter,
        COUNT(CASE WHEN V.usageStatus IN ('in_use', 'in_stock', 'under_repair') THEN 1 END) AS totalActive,
        COUNT(CASE WHEN V.usageStatus = 'in_use' THEN 1 END) AS inUseCount,
        COUNT(CASE WHEN V.usageStatus = 'in_stock' THEN 1 END) AS inStockCount,
        COUNT(CASE WHEN V.usageStatus = 'under_repair' THEN 1 END) AS underRepairCount,
        COUNT(CASE WHEN V.usageStatus = 'inactive' THEN 1 END) AS inactiveCount
    FROM dbo.DeviceTypes DT
    LEFT JOIN #DashDevices V ON V.deviceTypeId = DT.id
    WHERE DT.isInactive = 0
    GROUP BY DT.id, DT.code, DT.name, DT.isPrinter
    ORDER BY totalActive DESC, DT.name ASC;

    -- Recordset 3 (pendingRepairs): Top 20 open / in-progress repair tickets
    SELECT TOP (20)
        R.id,
        R.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        DT.name AS deviceTypeName,
        DA.deptId,
        DP.name AS deptName,
        R.brokenDate,
        R.status,
        R.note,
        R.userCreateName,
        R.userResolveId,
        U.name AS userResolveName,
        COALESCE(
            RHU_AGG.hardwareSummary,
            CASE WHEN H.name IS NOT NULL THEN CONCAT(H.name, N' (', HU.code, N')') ELSE NULL END,
            N'Toàn bộ thiết bị'
        ) AS hardwareSummary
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
                WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareSummary
        FROM dbo.RepairHardwareUnits RHU
        JOIN dbo.HardwareUnits HU2 ON HU2.id = RHU.hardwareUnitId
        JOIN dbo.Hardwares H2 ON H2.id = HU2.hardwareId
        WHERE RHU.repairId = R.id
    ) RHU_AGG
    WHERE R.isInactive = 0
      AND R.status IN ('opened', 'in-progress')
    ORDER BY R.brokenDate ASC, R.id ASC;

    -- Recordset 4 (printerWarnings): Printers exceeding drum/cartridge thresholds from SystemSettings
    SELECT
        V.id AS deviceId,
        V.code AS deviceCode,
        V.name AS deviceName,
        V.currentDeptId AS deptId,
        V.currentDeptName AS deptName,
        PP.ipAddress,
        PP.connectionType,
        PP.refillCountSinceNewDrum,
        PP.refillCountSinceNewCartridge,
        @vDrumWarnRefills AS drumThreshold,
        @vCartridgeWarnRefills AS cartridgeThreshold,
        PP.lastRefillDate,
        CASE
            WHEN PP.refillCountSinceNewCartridge >= @vCartridgeWarnRefills THEN 'replace_cartridge'
            WHEN PP.refillCountSinceNewDrum >= @vDrumWarnRefills THEN 'check_drum'
            ELSE 'ok'
        END AS warningType
    FROM #DashDevices V
    JOIN dbo.PrinterProfiles PP ON PP.deviceId = V.id
    WHERE V.isInactive = 0
      AND V.isPrinter = 1
      AND (
            PP.refillCountSinceNewCartridge >= @vCartridgeWarnRefills
            OR PP.refillCountSinceNewDrum >= @vDrumWarnRefills
          )
    ORDER BY PP.refillCountSinceNewCartridge DESC, PP.refillCountSinceNewDrum DESC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Reports_DeviceUsage
    @pDeptId INT = NULL,
    @pDeviceTypeId INT = NULL,
    @pUsageStatus VARCHAR(20) = NULL,
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pMaxRows INT = 5000
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vUsageStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pUsageStatus)), ''));
    IF @vUsageStatus = 'all' SET @vUsageStatus = NULL;
    DECLARE @vMaxRows INT = CASE WHEN @pMaxRows IS NULL OR @pMaxRows < 1 THEN 5000 ELSE @pMaxRows END;

    -- Materialize filtered devices ONCE so matrix, detailed list, and total count reuse the same snapshot
    SELECT
        V.id,
        V.code,
        V.name,
        V.deviceTypeId,
        V.deviceTypeCode,
        V.deviceTypeName,
        V.isPrinter,
        V.currentDeptId,
        V.currentDeptCode,
        V.currentDeptName,
        V.currentAssignmentStartDate,
        V.purchaseDate,
        V.warrantyDate,
        V.warrantyStatus,
        V.usageStatus,
        V.isUnderRepair,
        V.isInactive,
        V.note
    INTO #FilteredDevices
    FROM dbo.vw_DeviceCurrentStatus V
    WHERE (@pDeptId IS NULL OR V.currentDeptId = @pDeptId)
      AND (@pDeviceTypeId IS NULL OR V.deviceTypeId = @pDeviceTypeId)
      AND (@vUsageStatus IS NULL OR V.usageStatus = @vUsageStatus)
      AND (@pStartDate IS NULL OR V.purchaseDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR V.purchaseDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)));

    -- Recordset 1 (summaryByDeptAndType): Department x DeviceType Matrix (including unassigned 'Chưa bàn giao (Kho)')
    SELECT
        ISNULL(F.currentDeptId, 0) AS deptId,
        ISNULL(F.currentDeptCode, 'KHO') AS deptCode,
        ISNULL(F.currentDeptName, N'Chưa bàn giao (Kho)') AS deptName,
        F.deviceTypeId,
        F.deviceTypeCode,
        F.deviceTypeName,
        F.isPrinter,
        COUNT(1) AS totalCount,
        SUM(CASE WHEN F.usageStatus = 'in_use' THEN 1 ELSE 0 END) AS inUseCount,
        SUM(CASE WHEN F.usageStatus = 'in_stock' THEN 1 ELSE 0 END) AS inStockCount,
        SUM(CASE WHEN F.usageStatus = 'under_repair' THEN 1 ELSE 0 END) AS underRepairCount,
        SUM(CASE WHEN F.usageStatus = 'inactive' THEN 1 ELSE 0 END) AS inactiveCount
    FROM #FilteredDevices F
    GROUP BY
        ISNULL(F.currentDeptId, 0),
        ISNULL(F.currentDeptCode, 'KHO'),
        ISNULL(F.currentDeptName, N'Chưa bàn giao (Kho)'),
        F.deviceTypeId,
        F.deviceTypeCode,
        F.deviceTypeName,
        F.isPrinter
    ORDER BY
        CASE WHEN ISNULL(F.currentDeptId, 0) = 0 THEN 1 ELSE 0 END ASC,
        ISNULL(F.currentDeptName, N'Chưa bàn giao (Kho)') ASC,
        F.deviceTypeName ASC;

    -- Recordset 2 (items): Detailed device rows (capped at @vMaxRows = 5000) with single set-based hardware aggregation
    ;WITH HwAgg AS (
        SELECT
            DH.deviceId,
            STRING_AGG(
                CONCAT(H.name, CASE WHEN HU.code IS NOT NULL THEN CONCAT(N' (', HU.code, N')') ELSE N'' END),
                N', '
            ) WITHIN GROUP (ORDER BY H.name ASC, HU.id ASC) AS hardwareSummary
        FROM dbo.Devices_HardwareUnits DH
        JOIN #FilteredDevices FD ON FD.id = DH.deviceId
        JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
        JOIN dbo.Hardwares H ON H.id = HU.hardwareId
        WHERE DH.isInactive = 0
        GROUP BY DH.deviceId
    )
    SELECT TOP (@vMaxRows)
        F.id,
        F.code,
        F.name,
        F.deviceTypeId,
        F.deviceTypeCode,
        F.deviceTypeName,
        F.isPrinter,
        ISNULL(F.currentDeptId, 0) AS deptId,
        ISNULL(F.currentDeptCode, 'KHO') AS deptCode,
        ISNULL(F.currentDeptName, N'Chưa bàn giao (Kho)') AS deptName,
        F.currentAssignmentStartDate AS assignedDate,
        F.purchaseDate,
        F.warrantyDate,
        F.warrantyStatus,
        F.usageStatus,
        F.isUnderRepair,
        F.isInactive,
        F.note,
        ISNULL(HW.hardwareSummary, N'') AS hardwareSummary
    FROM #FilteredDevices F
    LEFT JOIN HwAgg HW ON HW.deviceId = F.id
    ORDER BY
        CASE WHEN F.currentDeptId IS NULL THEN 1 ELSE 0 END ASC,
        ISNULL(F.currentDeptName, N'Chưa bàn giao (Kho)') ASC,
        F.code ASC,
        F.id ASC;

    -- Recordset 3 (meta): Total count & truncation indicator
    DECLARE @vTotalMatching INT = (SELECT COUNT(1) FROM #FilteredDevices);

    SELECT
        @vTotalMatching AS totalItems,
        CASE WHEN @vTotalMatching > @vMaxRows THEN @vMaxRows ELSE @vTotalMatching END AS returnedItems,
        CASE WHEN @vTotalMatching > @vMaxRows THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS truncated;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Reports_RepairSummary
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL,
    @pDeviceTypeId INT = NULL,
    @pDeptId INT = NULL,
    @pStatus VARCHAR(20) = NULL,
    @pTechnicianId INT = NULL,
    @pMaxRows INT = 5000
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vStatus VARCHAR(20) = LOWER(NULLIF(LTRIM(RTRIM(@pStatus)), ''));
    IF @vStatus = 'all' SET @vStatus = NULL;
    DECLARE @vMaxRows INT = CASE WHEN @pMaxRows IS NULL OR @pMaxRows < 1 THEN 5000 ELSE @pMaxRows END;

    -- Materialize filtered repairs into #FilteredRepairs so KPI, summaryByType, summaryByDept, and items match 100%
    SELECT
        R.id AS repairId,
        R.deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        D.deviceTypeId,
        DT.code AS deviceTypeCode,
        DT.name AS deviceTypeName,
        COALESCE(ASG_AT_BROKEN.deptId, ASG_FALLBACK.deptId, 0) AS deptId,
        COALESCE(ASG_AT_BROKEN.deptCode, ASG_FALLBACK.deptCode, 'KHO') AS deptCode,
        COALESCE(ASG_AT_BROKEN.deptName, ASG_FALLBACK.deptName, N'Chưa bàn giao (Kho)') AS deptName,
        R.brokenDate,
        R.repairDate,
        R.status,
        R.note,
        R.userCreateName,
        R.userResolveId,
        U.name AS technicianName,
        COALESCE(
            RHU_AGG.hardwareSummary,
            CASE WHEN H.name IS NOT NULL THEN CONCAT(H.name, N' (', HU.code, N')') ELSE NULL END,
            N'Toàn bộ thiết bị'
        ) AS hardwareSummary,
        RD.expectedRepairHours,
        RD.actualRepairHours,
        COALESCE(RD.actualRepairHours, RD.expectedRepairHours, CAST(0 AS DECIMAL(10,2))) AS repairHours,
        ISNULL(RD.estimatedCost, CAST(0 AS DECIMAL(18,0))) AS estimatedCost,
        RD.damageDescription,
        RD.repairContent,
        RD.repairMethod
    INTO #FilteredRepairs
    FROM dbo.Repairs R
    JOIN dbo.Devices D ON D.id = R.deviceId
    LEFT JOIN dbo.DeviceTypes DT ON DT.id = D.deviceTypeId
    LEFT JOIN dbo.Users U ON U.Id = R.userResolveId
    LEFT JOIN dbo.HardwareUnits HU ON HU.id = R.hardwareUnitId
    LEFT JOIN dbo.Hardwares H ON H.id = HU.hardwareId
    LEFT JOIN dbo.RepairReportDetails RD ON RD.repairId = R.id
    OUTER APPLY (
        SELECT TOP 1
            da.deptId,
            dep.code AS deptCode,
            dep.name AS deptName
        FROM dbo.DeviceAssignments da
        JOIN dbo.Departments dep ON dep.id = da.deptId
        WHERE da.deviceId = R.deviceId
          AND da.startDate <= COALESCE(R.brokenDate, GETDATE())
          AND (da.endDate IS NULL OR da.endDate >= COALESCE(R.brokenDate, GETDATE()))
        ORDER BY
            CASE WHEN da.isInactive = 0 AND da.endDate IS NULL THEN 0 ELSE 1 END ASC,
            da.startDate DESC,
            da.id DESC
    ) ASG_AT_BROKEN
    OUTER APPLY (
        SELECT TOP 1
            da2.deptId,
            dep2.code AS deptCode,
            dep2.name AS deptName
        FROM dbo.DeviceAssignments da2
        JOIN dbo.Departments dep2 ON dep2.id = da2.deptId
        WHERE da2.deviceId = R.deviceId
        ORDER BY
            CASE WHEN da2.isInactive = 0 AND da2.endDate IS NULL THEN 0 ELSE 1 END ASC,
            da2.startDate DESC,
            da2.id DESC
    ) ASG_FALLBACK
    OUTER APPLY (
        SELECT
            STRING_AGG(CONCAT(H2.name, N' (', HU2.code, N')'), N', ')
                WITHIN GROUP (ORDER BY H2.name ASC, HU2.id ASC) AS hardwareSummary
        FROM dbo.RepairHardwareUnits RHU
        JOIN dbo.HardwareUnits HU2 ON HU2.id = RHU.hardwareUnitId
        JOIN dbo.Hardwares H2 ON H2.id = HU2.hardwareId
        WHERE RHU.repairId = R.id
    ) RHU_AGG
    WHERE R.isInactive = 0
      AND (@pStartDate IS NULL OR R.brokenDate >= CAST(@pStartDate AS DATETIME))
      AND (@pEndDate IS NULL OR R.brokenDate < DATEADD(DAY, 1, CAST(@pEndDate AS DATETIME)))
      AND (@pDeviceTypeId IS NULL OR D.deviceTypeId = @pDeviceTypeId)
      AND (@pDeptId IS NULL OR COALESCE(ASG_AT_BROKEN.deptId, ASG_FALLBACK.deptId) = @pDeptId)
      AND (@vStatus IS NULL OR R.status = @vStatus)
      AND (@pTechnicianId IS NULL OR R.userResolveId = @pTechnicianId);

    -- Recordset 1 (kpi): Summary totals per PRD FR-DASH-03 & DATA-SCHEMA 2.3 #17
    SELECT
        COUNT(1) AS totalTickets,
        ISNULL(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completedTickets,
        ISNULL(SUM(CASE WHEN status IN ('opened', 'in-progress') THEN 1 ELSE 0 END), 0) AS openTickets,
        ISNULL(SUM(CASE WHEN status = 'canceled' THEN 1 ELSE 0 END), 0) AS canceledTickets,
        ISNULL(SUM(repairHours), CAST(0 AS DECIMAL(10,2))) AS totalHours,
        ISNULL(SUM(estimatedCost), CAST(0 AS DECIMAL(18,0))) AS totalEstimatedCost
    FROM #FilteredRepairs;

    -- Recordset 2 (summaryByType): Breakdown by DeviceType
    SELECT
        deviceTypeId,
        deviceTypeCode,
        deviceTypeName,
        COUNT(1) AS totalTickets,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedTickets,
        SUM(CASE WHEN status IN ('opened', 'in-progress') THEN 1 ELSE 0 END) AS openTickets,
        SUM(repairHours) AS totalHours,
        SUM(estimatedCost) AS totalEstimatedCost
    FROM #FilteredRepairs
    GROUP BY deviceTypeId, deviceTypeCode, deviceTypeName
    ORDER BY totalTickets DESC, deviceTypeName ASC;

    -- Recordset 3 (summaryByDept): Breakdown by Department
    SELECT
        deptId,
        deptCode,
        deptName,
        COUNT(1) AS totalTickets,
        SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completedTickets,
        SUM(CASE WHEN status IN ('opened', 'in-progress') THEN 1 ELSE 0 END) AS openTickets,
        SUM(repairHours) AS totalHours,
        SUM(estimatedCost) AS totalEstimatedCost
    FROM #FilteredRepairs
    GROUP BY deptId, deptCode, deptName
    ORDER BY totalTickets DESC, deptName ASC;

    -- Recordset 4 (items): Detailed rows (capped at @vMaxRows = 5000)
    SELECT TOP (@vMaxRows)
        repairId,
        repairId AS id,
        deviceId,
        deviceCode,
        deviceName,
        deviceTypeId,
        deviceTypeCode,
        deviceTypeName,
        deptId,
        deptCode,
        deptName,
        brokenDate,
        repairDate,
        status,
        note,
        userCreateName,
        userResolveId,
        technicianName,
        hardwareSummary,
        expectedRepairHours,
        actualRepairHours,
        repairHours,
        estimatedCost,
        damageDescription,
        repairContent,
        repairMethod
    FROM #FilteredRepairs
    ORDER BY brokenDate DESC, repairId DESC;

    -- Recordset 5 (meta): Total count & truncation indicator
    DECLARE @vTotalMatching INT = (SELECT COUNT(1) FROM #FilteredRepairs);

    SELECT
        @vTotalMatching AS totalItems,
        CASE WHEN @vTotalMatching > @vMaxRows THEN @vMaxRows ELSE @vTotalMatching END AS returnedItems,
        CASE WHEN @vTotalMatching > @vMaxRows THEN CAST(1 AS BIT) ELSE CAST(0 AS BIT) END AS truncated;
END
GO

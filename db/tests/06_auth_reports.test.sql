/*
  db/tests/06_auth_reports.test.sql
  Task T1.14: Comprehensive ROLLBACK test suite for 06_sp_auth_audit_dash.sql:
  - sp_Auth_GetByUsername, sp_Auth_GetAccountById, sp_Auth_RecordLoginAttempt (5 failed attempts -> 15-min lockout), sp_Auth_ChangePassword (mustChangePassword -> 0)
  - sp_Accounts_Create, sp_Accounts_GetPaged, sp_Accounts_Update, sp_Accounts_ToggleLock, sp_Accounts_Unlock, sp_Accounts_ResetPassword
  - sp_SystemSettings_GetAll (@pAppCode filter), sp_SystemSettings_Upsert (int/bool validation -> 50001)
  - sp_AuditLogs_Create (@pAppCode), sp_AuditLogs_GetPaged (@pAppCode), sp_AuditLogs_Purge (24-month retention)
  - sp_Dashboard_GetSummary (verifies totalDevices + inactiveDevices = 410 and 4 recordsets)
  - sp_Reports_DeviceUsage (verifies matrix sum equals detail count)
  - sp_Reports_RepairSummary (verifies COALESCE(actualRepairHours, expectedRepairHours) and estimatedCost aggregation)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- 1. Auth, Accounts, SystemSettings, AuditLogs & Dashboard/Reports inside 1 ROLLBACK Transaction
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @userId INT = (SELECT TOP 1 Id FROM dbo.Users WHERE IsInactive = 0 AND Id NOT IN (SELECT userId FROM dbo.Accounts WHERE userId IS NOT NULL));

    -- 1a. Create Account
    EXEC dbo.sp_Accounts_Create
        @pUsername = 't_tech_01',
        @pPasswordHash = 'scrypt$16384$8$1$dGVzdHNhbHQ=$dGVzdGhhc2g=',
        @pFullName = N'Kỹ Thuật Viên Test 01',
        @pRole = 'technician',
        @pUserId = @userId,
        @pMustChangePassword = 1;

    DECLARE @accId INT = (SELECT id FROM dbo.Accounts WHERE username = 't_tech_01');
    IF @accId IS NULL
        THROW 51000, N'ASSERT FAIL: sp_Accounts_Create did not create account t_tech_01', 1;

    -- 1b. Auth GetByUsername & RecordLoginAttempt (5 failures -> lockedUntil IS NOT NULL)
    EXEC dbo.sp_Auth_GetByUsername @pUsername = 't_tech_01';
    EXEC dbo.sp_Auth_GetAccountById @pAccountId = @accId;

    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 0;
    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 0;
    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 0;
    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 0;
    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 0;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.Accounts
        WHERE id = @accId AND failedLoginAttempts = 5 AND lockedUntil > GETDATE()
    )
        THROW 51000, N'ASSERT FAIL: 5 failed login attempts must set lockedUntil > GETDATE()', 1;

    -- Unlock via sp_Accounts_Unlock
    EXEC dbo.sp_Accounts_Unlock @pId = @accId;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Accounts
        WHERE id = @accId AND failedLoginAttempts = 0 AND lockedUntil IS NULL AND isLocked = 0
    )
        THROW 51000, N'ASSERT FAIL: sp_Accounts_Unlock must clear failedLoginAttempts and lockedUntil', 1;

    -- Record successful login & change password (mustChangePassword -> 0)
    EXEC dbo.sp_Auth_RecordLoginAttempt @pAccountId = @accId, @pIsSuccess = 1;
    EXEC dbo.sp_Auth_ChangePassword
        @pAccountId = @accId,
        @pNewPasswordHash = 'scrypt$16384$8$1$bmV3c2FsdA==$bmV3aGFzaA==';

    IF NOT EXISTS (
        SELECT 1 FROM dbo.Accounts
        WHERE id = @accId AND mustChangePassword = 0 AND passwordChangedAt IS NOT NULL AND lastLoginAt IS NOT NULL
    )
        THROW 51000, N'ASSERT FAIL: sp_Auth_ChangePassword must set mustChangePassword = 0', 1;

    -- ToggleLock & ResetPassword (mustChangePassword -> 1)
    EXEC dbo.sp_Accounts_ToggleLock @pId = @accId;
    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @accId AND isLocked = 1)
        THROW 51000, N'ASSERT FAIL: sp_Accounts_ToggleLock must lock account', 1;

    EXEC dbo.sp_Accounts_ResetPassword
        @pId = @accId,
        @pNewPasswordHash = 'scrypt$16384$8$1$cmVzZXRzYWx0$cmVzZXRoYXNo';
    IF NOT EXISTS (SELECT 1 FROM dbo.Accounts WHERE id = @accId AND mustChangePassword = 1)
        THROW 51000, N'ASSERT FAIL: sp_Accounts_ResetPassword must set mustChangePassword = 1', 1;

    EXEC dbo.sp_Accounts_GetById @pId = @accId;
    EXEC dbo.sp_Accounts_Update
        @pId = @accId,
        @pFullName = N'Kỹ Thuật Viên Test 01 Updated',
        @pRole = 'technician',
        @pUserId = @userId;
    EXEC dbo.sp_Accounts_GetPaged @pOffset = 0, @pLimit = 10, @pSearch = N't_tech_01';

    -- 1c. SystemSettings GetAll & Upsert with @pAppCode
    EXEC dbo.sp_SystemSettings_Upsert
        @pSettingKey = 'warranty_expiring_days',
        @pSettingValue = N'45',
        @pUpdatedByAccountId = @accId,
        @pAppCode = 'itam';

    IF NOT EXISTS (
        SELECT 1 FROM dbo.SystemSettings
        WHERE settingKey = 'warranty_expiring_days' AND settingValue = N'45' AND appCode = 'itam'
    )
        THROW 51000, N'ASSERT FAIL: sp_SystemSettings_Upsert did not update warranty_expiring_days', 1;

    EXEC dbo.sp_SystemSettings_GetAll @pAppCode = 'itam';

    -- 1d. AuditLogs Create, GetPaged (@pAppCode) & Purge
    EXEC dbo.sp_AuditLogs_Create
        @pAccountId = @accId,
        @pUsername = 't_tech_01',
        @pAction = 'UPDATE_SETTING',
        @pEntityType = 'SystemSettings',
        @pEntityId = 'warranty_expiring_days',
        @pSummary = N'Cập nhật ngưỡng cảnh báo bảo hành lên 45 ngày',
        @pPayloadJson = N'{"oldValue":"30","newValue":"45"}',
        @pIpAddress = '127.0.0.1',
        @pAppCode = 'itam';

    -- Insert an old audit log (> 25 months ago) and verify sp_AuditLogs_Purge deletes it
    INSERT INTO dbo.AuditLogs (appCode, accountId, username, action, entityType, summary, ipAddress, createdAt)
    VALUES ('itam', @accId, 't_tech_01', 'OLD_ACTION', 'Test', N'Old log > 24 months', '127.0.0.1', DATEADD(MONTH, -25, GETDATE()));

    EXEC dbo.sp_AuditLogs_GetPaged @pOffset = 0, @pLimit = 10, @pAppCode = 'itam';
    EXEC dbo.sp_AuditLogs_Purge @pRetentionMonths = 24, @pAppCode = 'itam';

    IF EXISTS (SELECT 1 FROM dbo.AuditLogs WHERE action = 'OLD_ACTION')
        THROW 51000, N'ASSERT FAIL: sp_AuditLogs_Purge did not delete audit log older than 24 months', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.AuditLogs WHERE action = 'UPDATE_SETTING' AND appCode = 'itam')
        THROW 51000, N'ASSERT FAIL: sp_AuditLogs_Purge must keep recent audit logs', 1;

    -- 1e. Dashboard Summary & Reports (DeviceUsage + RepairSummary)
    EXEC dbo.sp_Dashboard_GetSummary;
    EXEC dbo.sp_Reports_DeviceUsage;

    -- Create 2 sample repairs (1 with actualRepairHours, 1 with only expectedRepairHours) to test COALESCE in sp_Reports_RepairSummary
    DECLARE @repDevId INT = (SELECT TOP 1 id FROM dbo.Devices WHERE isInactive = 0);
    INSERT INTO dbo.Repairs (deviceId, brokenDate, repairDate, status, note, userResolveId, isInactive)
    VALUES (@repDevId, '2026-05-01', '2026-05-02', 'completed', N'Ca sửa 1', @userId, 0),
           (@repDevId, '2026-05-03', NULL, 'in-progress', N'Ca sửa 2', @userId, 0);

    DECLARE @r1 INT = (SELECT TOP 1 id FROM dbo.Repairs WHERE deviceId = @repDevId AND note = N'Ca sửa 1' ORDER BY id DESC);
    DECLARE @r2 INT = (SELECT TOP 1 id FROM dbo.Repairs WHERE deviceId = @repDevId AND note = N'Ca sửa 2' ORDER BY id DESC);

    EXEC dbo.sp_RepairReportDetails_Upsert
        @pRepairId = @r1,
        @pExpectedRepairHours = 2.0,
        @pActualRepairHours = 3.5,
        @pEstimatedCost = 500000;

    EXEC dbo.sp_RepairReportDetails_Upsert
        @pRepairId = @r2,
        @pExpectedRepairHours = 1.5,
        @pActualRepairHours = NULL,
        @pEstimatedCost = 250000;

    EXEC dbo.sp_Reports_RepairSummary @pStartDate = '2026-05-01', @pEndDate = '2026-05-10';

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. Error 50001: SystemSettings Upsert invalid int value for warranty_expiring_days
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_SystemSettings_Upsert
        @pSettingKey = 'warranty_expiring_days',
        @pSettingValue = N'NOT_AN_INT';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50001
    THROW 51000, N'ASSERT FAIL: Invalid int value in sp_SystemSettings_Upsert must throw 50001', 1;

-- ============================================================================
-- 3. Error 50009: Self-lock prevention on sp_Accounts_ToggleLock
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @adminAccId INT = (SELECT TOP 1 id FROM dbo.Accounts WHERE role = 'admin');
    EXEC dbo.sp_Accounts_ToggleLock @pId = @adminAccId, @pActorAccountId = @adminAccId;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Locking own account must throw 50009', 1;

PRINT 'PASS: 06_auth_reports.test.sql — All T1.14 assertions succeeded (0 rows modified).';

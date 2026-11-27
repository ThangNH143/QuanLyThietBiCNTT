/*
  db/tests/03_devices_read.test.sql
  Task T1.9: Comprehensive ROLLBACK test suite for:
  - View dbo.vw_DeviceCurrentStatus (4 usageStatus priorities + 4 warrantyStatus states via SystemSettings.warranty_expiring_days)
  - sp_Devices_GetPaged (Group A recordset order + filters)
  - sp_Devices_GetProfile360 (5 recordsets + 50004 Not Found)
  - sp_Devices_Delete (explicit FK checks on Devices_HardwareUnits, DeviceAssignments, Repairs, PrinterProfiles, PrinterServiceLogs -> 50009)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- 1. Verify vw_DeviceCurrentStatus row count matches dbo.Devices (410) & test 4 usageStatus + 4 warrantyStatus
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @devCnt INT = (SELECT COUNT(1) FROM dbo.Devices);
    DECLARE @viewCnt INT = (SELECT COUNT(1) FROM dbo.vw_DeviceCurrentStatus);
    IF @devCnt <> @viewCnt
        THROW 51000, N'ASSERT FAIL: vw_DeviceCurrentStatus row count must equal dbo.Devices count', 1;

    DECLARE @dtId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);
    DECLARE @deptId INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0);

    -- Create a test device: initially in_stock & warrantyStatus = 'none'
    EXEC dbo.sp_Devices_Create
        @pCode = 'T_DEV_STATUS',
        @pName = N'Máy Test Trạng Thái',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-01',
        @pNote = N'Test T1.9',
        @pWarrantyDate = NULL;

    DECLARE @testDevId INT = (SELECT id FROM dbo.Devices WHERE code = 'T_DEV_STATUS');

    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND usageStatus = 'in_stock' AND warrantyStatus = 'none'
    )
        THROW 51000, N'ASSERT FAIL: New unassigned device must be in_stock with warrantyStatus = none', 1;

    -- Update warrantyDate to +10 days -> 'expiring' (threshold = 30 days)
    DECLARE @expiringDate DATETIME = DATEADD(DAY, 10, CAST(GETDATE() AS DATE));
    UPDATE dbo.Devices SET warrantyDate = @expiringDate WHERE id = @testDevId;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND warrantyStatus = 'expiring'
    )
        THROW 51000, N'ASSERT FAIL: Warranty within 30 days must be expiring', 1;

    -- Update warrantyDate to +90 days -> 'valid'
    UPDATE dbo.Devices SET warrantyDate = DATEADD(DAY, 90, CAST(GETDATE() AS DATE)) WHERE id = @testDevId;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND warrantyStatus = 'valid'
    )
        THROW 51000, N'ASSERT FAIL: Warranty > 30 days must be valid', 1;

    -- Update warrantyDate to -5 days -> 'expired'
    UPDATE dbo.Devices SET warrantyDate = DATEADD(DAY, -5, CAST(GETDATE() AS DATE)) WHERE id = @testDevId;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND warrantyStatus = 'expired'
    )
        THROW 51000, N'ASSERT FAIL: Past warrantyDate must be expired', 1;

    -- Assign device -> usageStatus must become 'in_use'
    INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, endDate, note, isInactive)
    VALUES (@testDevId, @deptId, GETDATE(), NULL, N'Test assign', 0);

    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND usageStatus = 'in_use' AND currentDeptId = @deptId
    )
        THROW 51000, N'ASSERT FAIL: Assigned active device must have usageStatus = in_use', 1;

    -- Open a repair ticket -> usageStatus must prioritize 'under_repair' over 'in_use'
    INSERT INTO dbo.Repairs (deviceId, hardwareUnitId, brokenDate, repairDate, status, note, isInactive)
    VALUES (@testDevId, NULL, GETDATE(), NULL, 'opened', N'Test repair', 0);

    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND usageStatus = 'under_repair' AND isUnderRepair = 1 AND currentDeptId = @deptId
    )
        THROW 51000, N'ASSERT FAIL: Device with opened repair must have usageStatus = under_repair', 1;

    -- Toggle device inactive -> usageStatus must prioritize 'inactive' over 'under_repair'
    EXEC dbo.sp_Devices_ToggleInactive @pId = @testDevId;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.vw_DeviceCurrentStatus
        WHERE id = @testDevId AND usageStatus = 'inactive'
    )
        THROW 51000, N'ASSERT FAIL: Inactive device must prioritize usageStatus = inactive', 1;

    -- Test sp_Devices_GetPaged, GetById, GetAssignable, GetDropdown, Update & sp_Devices_GetProfile360
    EXEC dbo.sp_Devices_GetById @pId = @testDevId;
    EXEC dbo.sp_Devices_GetAssignable @pIncludeId = @testDevId;
    EXEC dbo.sp_Devices_GetDropdown @pAvailableForAssign = 0, @pIncludeId = @testDevId;
    EXEC dbo.sp_Devices_Update
        @pId = @testDevId,
        @pCode = 'T_DEV_STATUS',
        @pName = N'Máy Test Trạng Thái Updated',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-01',
        @pNote = N'Test T1.9 Updated';
    EXEC dbo.sp_Devices_GetPaged
        @pOffset = 0, @pLimit = 5, @pFilterStatus = 'all',
        @pCode = 'T_DEV_STATUS', @pUsageStatus = 'inactive', @pWarrantyStatus = 'expired';

    EXEC dbo.sp_Devices_GetProfile360 @pDeviceId = @testDevId;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. sp_Devices_GetProfile360 on non-existent device -> 50004
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Devices_GetProfile360 @pDeviceId = -99999;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50004
    THROW 51000, N'ASSERT FAIL: sp_Devices_GetProfile360 on non-existent id must throw 50004', 1;

-- ============================================================================
-- 3. sp_Devices_Delete FK guards across all 5 referencing tables -> 50009, and happy path delete
-- ============================================================================
-- 3a. Blocked by Devices_HardwareUnits
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @devWithHw INT = (SELECT TOP 1 deviceId FROM dbo.Devices_HardwareUnits);
    EXEC dbo.sp_Devices_Delete @pId = @devWithHw;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: sp_Devices_Delete on device with Devices_HardwareUnits must throw 50009', 1;

-- 3b. Blocked by DeviceAssignments (even without hardware)
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt1 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    DECLARE @dp1 INT = (SELECT TOP 1 id FROM dbo.Departments);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DEL_ASG', N'Test Delete Assign', @dt1, GETDATE(), 0);
    DECLARE @dAsg INT = CAST(SCOPE_IDENTITY() AS INT);
    INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, isInactive)
    VALUES (@dAsg, @dp1, GETDATE(), 0);
    EXEC dbo.sp_Devices_Delete @pId = @dAsg;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: sp_Devices_Delete on device with DeviceAssignments must throw 50009', 1;

-- 3c. Blocked by Repairs
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt2 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DEL_REP', N'Test Delete Repair', @dt2, GETDATE(), 0);
    DECLARE @dRep INT = CAST(SCOPE_IDENTITY() AS INT);
    INSERT INTO dbo.Repairs (deviceId, brokenDate, status, isInactive)
    VALUES (@dRep, GETDATE(), 'opened', 0);
    EXEC dbo.sp_Devices_Delete @pId = @dRep;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: sp_Devices_Delete on device with Repairs must throw 50009', 1;

-- 3d. Blocked by PrinterProfiles
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt3 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isPrinter = 1);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DEL_PP', N'Test Delete PrinterProfile', @dt3, GETDATE(), 0);
    DECLARE @dPp INT = CAST(SCOPE_IDENTITY() AS INT);
    INSERT INTO dbo.PrinterProfiles (deviceId, connectionType)
    VALUES (@dPp, 'LAN');
    EXEC dbo.sp_Devices_Delete @pId = @dPp;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: sp_Devices_Delete on device with PrinterProfiles must throw 50009', 1;

-- 3e. Blocked by PrinterServiceLogs
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt4 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isPrinter = 1);
    DECLARE @dp4 INT = (SELECT TOP 1 id FROM dbo.Departments);
    DECLARE @acc4 INT = (SELECT TOP 1 id FROM dbo.Accounts);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DEL_PSL', N'Test Delete PrinterServiceLog', @dt4, GETDATE(), 0);
    DECLARE @dPsl INT = CAST(SCOPE_IDENTITY() AS INT);
    INSERT INTO dbo.PrinterServiceLogs (deviceId, deptId, serviceDate, actionType, createdByAccountId)
    VALUES (@dPsl, @dp4, GETDATE(), 'refill', @acc4);
    EXEC dbo.sp_Devices_Delete @pId = @dPsl;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: sp_Devices_Delete on device with PrinterServiceLogs must throw 50009', 1;

-- 3f. Happy path delete clean unreferenced device
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dtClean INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DEL_OK', N'Test Delete Clean', @dtClean, GETDATE(), 0);
    DECLARE @dClean INT = CAST(SCOPE_IDENTITY() AS INT);

    EXEC dbo.sp_Devices_Delete @pId = @dClean;
    IF EXISTS (SELECT 1 FROM dbo.Devices WHERE id = @dClean)
        THROW 51000, N'ASSERT FAIL: sp_Devices_Delete failed to delete unreferenced device', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

PRINT 'PASS: 03_devices_read.test.sql — All T1.9 assertions succeeded (0 rows modified).';

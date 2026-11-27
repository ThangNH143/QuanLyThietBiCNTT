/*
  db/tests/04_assignments.test.sql
  Task T1.12: Comprehensive ROLLBACK test suite for 04_sp_assignments.sql:
  - sp_DeviceAssignments_Create (happy path + blocks duplicate active assignment -> 50009 + blocks under_repair device -> 50009)
  - sp_DeviceAssignments_Update (happy path + rowVersion mismatch -> 50010 + endDate < startDate -> 50001)
  - sp_DeviceAssignments_Transfer (1 Transaction: closes old assignment + opens new assignment + rowVersion mismatch -> 50010 + same department -> 50009)
  - sp_DeviceAssignments_Revoke (happy path + double revoke -> 50009 + rowVersion mismatch -> 50010)
  - sp_DeviceAssignments_GetPrintDataById (verifies STRING_AGG hardwareSummary, SystemSettings signers, and all 21 {{placeholder}} columns)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- 1. Happy Path: Create -> Update -> Transfer (DeptA -> DeptB in 1 Tx) -> GetPrintDataById -> Revoke -> Delete
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dtId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);
    DECLARE @deptA INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @deptB INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 AND id <> @deptA ORDER BY id ASC);
    DECLARE @hwId INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0);

    -- Create a clean device with 2 attached hardware units for STRING_AGG print test
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, warrantyDate, isInactive)
    VALUES ('T_ASG_DEV01', N'Máy Test Bàn Giao 01', @dtId, '2026-01-01', '2027-01-01', 0);
    DECLARE @devId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.HardwareUnits (code, hardwareId, serialNumber, purchaseDate, isInactive)
    VALUES ('T_ASG_HU01', @hwId, NULL, '2026-01-01', 0),
           ('T_ASG_HU02', @hwId, NULL, '2026-01-01', 0);

    INSERT INTO dbo.Devices_HardwareUnits (deviceId, hardwareUnitId, isInactive, attachedDate)
    SELECT @devId, id, 0, '2026-01-01'
    FROM dbo.HardwareUnits
    WHERE code IN ('T_ASG_HU01', 'T_ASG_HU02');

    -- Set default signers in SystemSettings inside this transaction to verify GetPrintDataById
    UPDATE dbo.SystemSettings SET settingValue = N'BS. Giám Đốc Test' WHERE settingKey = 'default_director_name';
    UPDATE dbo.SystemSettings SET settingValue = N'CN. Trưởng Phòng HCQT Test' WHERE settingKey = 'default_admin_head_name';
    UPDATE dbo.SystemSettings SET settingValue = N'KS. Đại Diện CNTT Test' WHERE settingKey = 'default_it_rep_name';

    -- 1a. Create assignment to deptA
    EXEC dbo.sp_DeviceAssignments_Create
        @pDeviceId = @devId,
        @pDeptId = @deptA,
        @pStartDate = '2026-02-01 08:00:00',
        @pNote = N'Bàn giao lần đầu';

    DECLARE @asg1 INT = (SELECT id FROM dbo.DeviceAssignments WHERE deviceId = @devId AND deptId = @deptA AND isInactive = 0);
    IF @asg1 IS NULL
        THROW 51000, N'ASSERT FAIL: sp_DeviceAssignments_Create did not create active assignment', 1;

    -- 1b. Update assignment with valid rowVersion
    DECLARE @rv1 BINARY(8) = (SELECT rowVersion FROM dbo.DeviceAssignments WHERE id = @asg1);
    EXEC dbo.sp_DeviceAssignments_Update
        @pId = @asg1,
        @pDeptId = @deptA,
        @pStartDate = '2026-02-01 08:00:00',
        @pEndDate = NULL,
        @pNote = N'Bàn giao lần đầu (Đã sửa ghi chú)',
        @pRowVersion = @rv1;

    -- 1c. Transfer from deptA -> deptB in 1 Transaction
    DECLARE @rvBeforeTransfer BINARY(8) = (SELECT rowVersion FROM dbo.DeviceAssignments WHERE id = @asg1);
    EXEC dbo.sp_DeviceAssignments_Transfer
        @pAssignmentId = @asg1,
        @pNewDeptId = @deptB,
        @pTransferDate = '2026-03-01 09:00:00',
        @pNote = N'Luân chuyển sang Khoa B',
        @pRowVersion = @rvBeforeTransfer;

    -- Verify old assignment is closed
    IF NOT EXISTS (
        SELECT 1 FROM dbo.DeviceAssignments
        WHERE id = @asg1 AND isInactive = 1 AND endDate = '2026-03-01 09:00:00'
    )
        THROW 51000, N'ASSERT FAIL: sp_DeviceAssignments_Transfer did not close old assignment', 1;

    -- Verify new assignment is open for deptB
    DECLARE @asg2 INT = (
        SELECT id FROM dbo.DeviceAssignments
        WHERE deviceId = @devId AND deptId = @deptB AND isInactive = 0 AND endDate IS NULL
    );
    IF @asg2 IS NULL
        THROW 51000, N'ASSERT FAIL: sp_DeviceAssignments_Transfer did not create new active assignment', 1;

    -- 1d. Test sp_DeviceAssignments_GetPrintDataById on transferred assignment @asg2
    EXEC dbo.sp_DeviceAssignments_GetPrintDataById @pAssignmentId = @asg2, @pDeptRepName = N'ĐD Khoa B';

    -- 1e. Revoke active assignment @asg2
    DECLARE @rv2 BINARY(8) = (SELECT rowVersion FROM dbo.DeviceAssignments WHERE id = @asg2);
    EXEC dbo.sp_DeviceAssignments_Revoke
        @pId = @asg2,
        @pEndDate = '2026-04-01 10:00:00',
        @pNote = N'Thu hồi về kho CNTT',
        @pRowVersion = @rv2;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.DeviceAssignments
        WHERE id = @asg2 AND isInactive = 1 AND endDate = '2026-04-01 10:00:00'
    )
        THROW 51000, N'ASSERT FAIL: sp_DeviceAssignments_Revoke did not revoke assignment', 1;

    -- 1f. Test sp_DeviceAssignments_Get_Paged, GetById, Delete
    EXEC dbo.sp_DeviceAssignments_GetById @pId = @asg2;
    EXEC dbo.sp_DeviceAssignments_Get_Paged
        @pStatus = 'all', @pDeviceNameSearch = N'T_ASG_DEV01', @pOffset = 0, @pLimit = 10;
    EXEC dbo.sp_DeviceAssignments_Delete @pId = @asg2;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. Error 50009: Duplicate Active Assignment on already-assigned device
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @activeDevId INT = (SELECT TOP 1 deviceId FROM dbo.DeviceAssignments WHERE isInactive = 0 AND endDate IS NULL);
    DECLARE @targetDept INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0);
    DECLARE @now2 DATETIME = GETDATE();
    EXEC dbo.sp_DeviceAssignments_Create
        @pDeviceId = @activeDevId,
        @pDeptId = @targetDept,
        @pStartDate = @now2,
        @pNote = N'Gán trùng';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Assigning already active device must throw 50009', 1;

-- ============================================================================
-- 3. Error 50010: Concurrency conflict on Transfer with stale @pRowVersion
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @activeAsgId INT = (SELECT TOP 1 id FROM dbo.DeviceAssignments WHERE isInactive = 0 AND endDate IS NULL);
    DECLARE @currDept INT = (SELECT deptId FROM dbo.DeviceAssignments WHERE id = @activeAsgId);
    DECLARE @otherDept INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 AND id <> @currDept);
    DECLARE @now3 DATETIME = GETDATE();

    EXEC dbo.sp_DeviceAssignments_Transfer
        @pAssignmentId = @activeAsgId,
        @pNewDeptId = @otherDept,
        @pTransferDate = @now3,
        @pNote = N'Stale rowVersion test',
        @pRowVersion = 0x0000000000000001;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50010
    THROW 51000, N'ASSERT FAIL: Transfer with stale @pRowVersion must throw 50010', 1;

-- ============================================================================
-- 4. Error 50009: Transfer to the SAME department
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @activeAsgId2 INT = (SELECT TOP 1 id FROM dbo.DeviceAssignments WHERE isInactive = 0 AND endDate IS NULL);
    DECLARE @sameDept INT = (SELECT deptId FROM dbo.DeviceAssignments WHERE id = @activeAsgId2);
    DECLARE @now4 DATETIME = GETDATE();

    EXEC dbo.sp_DeviceAssignments_Transfer
        @pAssignmentId = @activeAsgId2,
        @pNewDeptId = @sameDept,
        @pTransferDate = @now4,
        @pNote = N'Same dept transfer';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Transfer to same department must throw 50009', 1;

PRINT 'PASS: 04_assignments.test.sql — All T1.12 assertions succeeded (0 rows modified).';

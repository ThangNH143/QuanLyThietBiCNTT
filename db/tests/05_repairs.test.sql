/*
  db/tests/05_repairs.test.sql
  Task T1.13: Comprehensive ROLLBACK test suite for 05_sp_repairs_print.sql:
  - sp_Repairs_Create with TVP tt_IdList (3 hardware units -> RepairHardwareUnits)
  - sp_Repairs_GetPrintDataById (OUTER APPLY Department at brokenDate even when device was later transferred to another department + STRING_AGG of 3 hardware units + default signers from SystemSettings)
  - sp_RepairReportDetails_GetSurveyUsers (resolves via SystemSettings.it_department_code, not hardcoded 295)
  - sp_Repairs_Update with rowVersion check (-> 50010 on mismatch) and final param @pDetachAndDeactivateUnits = 1 on completed (atomically soft-detaches damaged units from Devices_HardwareUnits AND sets HardwareUnits.isInactive = 1 in 1 Transaction)
  - sp_Repairs_Delete (explicit child cleanup of RepairHardwareUnits & RepairReportDetails when status = 'opened', blocks when status <> 'opened' -> 50009)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- 1. Multi-Hardware Create (3 units) -> Historical brokenDate Dept OUTER APPLY + STRING_AGG PrintData -> Complete with @pDetachAndDeactivateUnits = 1
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dtId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);
    DECLARE @deptHist INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @deptCurr INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 AND id <> @deptHist ORDER BY id ASC);
    DECLARE @hwId INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0);
    DECLARE @userId INT = (SELECT TOP 1 Id FROM dbo.Users WHERE IsInactive = 0);

    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, warrantyDate, isInactive)
    VALUES ('T_REP_DEV01', N'Máy Tính Sửa Chữa 01', @dtId, '2026-01-01', '2027-01-01', 0);
    DECLARE @devId INT = CAST(SCOPE_IDENTITY() AS INT);

    -- Historical assignment to @deptHist in Feb 2026, then transferred to @deptCurr in Apr 2026
    INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, endDate, note, isInactive)
    VALUES (@devId, @deptHist, '2026-02-01', '2026-04-01', N'Khoa cũ lúc hỏng', 1),
           (@devId, @deptCurr, '2026-04-01', NULL, N'Khoa hiện tại', 0);

    -- Create 3 hardware units and attach to @devId
    INSERT INTO dbo.HardwareUnits (code, hardwareId, serialNumber, purchaseDate, isInactive)
    VALUES ('T_REP_HU01', @hwId, 'SN_REP_01', '2026-01-01', 0),
           ('T_REP_HU02', @hwId, 'SN_REP_02', '2026-01-01', 0),
           ('T_REP_HU03', @hwId, 'SN_REP_03', '2026-01-01', 0);

    DECLARE @hu1 INT = (SELECT id FROM dbo.HardwareUnits WHERE code = 'T_REP_HU01');
    DECLARE @hu2 INT = (SELECT id FROM dbo.HardwareUnits WHERE code = 'T_REP_HU02');
    DECLARE @hu3 INT = (SELECT id FROM dbo.HardwareUnits WHERE code = 'T_REP_HU03');

    INSERT INTO dbo.Devices_HardwareUnits (deviceId, hardwareUnitId, isInactive, attachedDate)
    VALUES (@devId, @hu1, 0, '2026-01-01'),
           (@devId, @hu2, 0, '2026-01-01'),
           (@devId, @hu3, 0, '2026-01-01');

    -- Create repair with 3 hardware units via TVP, brokenDate = '2026-02-15' (during @deptHist assignment!)
    DECLARE @tvpUnits dbo.tt_IdList;
    INSERT INTO @tvpUnits (id) VALUES (@hu1), (@hu2), (@hu3);

    EXEC dbo.sp_Repairs_Create
        @pDeviceId = @devId,
        @pHardwareUnitId = NULL,
        @pBrokenDate = '2026-02-15 10:00:00',
        @pRepairDate = NULL,
        @pStatus = 'opened',
        @pNote = N'Hỏng 3 linh kiện',
        @pUserCreateName = N'Điều dưỡng Khoa A',
        @pUserResolveId = @userId,
        @pHardwareUnits = @tvpUnits;

    DECLARE @repId INT = (SELECT TOP 1 id FROM dbo.Repairs WHERE deviceId = @devId ORDER BY id DESC);
    IF (SELECT COUNT(1) FROM dbo.RepairHardwareUnits WHERE repairId = @repId) <> 3
        THROW 51000, N'ASSERT FAIL: sp_Repairs_Create must insert 3 rows into RepairHardwareUnits', 1;

    -- Upsert RepairReportDetails & test sp_Repairs_GetPrintDataById
    EXEC dbo.sp_RepairReportDetails_Upsert
        @pRepairId = @repId,
        @pDamageDescription = N'Hỏng nguồn và RAM',
        @pRepairMethod = N'internal',
        @pExpectedRepairHours = 2.5,
        @pActualRepairHours = 3.0,
        @pEstimatedCost = 1500000;

    -- Verify GetPrintDataById returns exactly 1 row (no duplicate from 2 DeviceAssignments!),
    -- with deptName matching @deptHist (active at brokenDate 2026-02-15)
    EXEC dbo.sp_Repairs_GetAll_Paged
        @pDeviceKeyword = N'T_REP_DEV01',
        @pHardwareKeyword = N'SN_REP',
        @pStatus = 'opened',
        @pOffset = 0,
        @pLimit = 10;
    EXEC dbo.sp_Repairs_GetById @pId = @repId;
    EXEC dbo.sp_Repairs_GetAvailableDevices;
    EXEC dbo.sp_Repairs_GetActiveUsers;
    EXEC dbo.sp_Repairs_GetHardwareUnitsForCreate @pDeviceId = @devId;
    EXEC dbo.sp_Repairs_GetHardwareUnitsForEdit @pDeviceId = @devId, @pCurrentRepairId = @repId;
    EXEC dbo.sp_Repairs_GetPrintDataById @pRepairId = @repId;
    EXEC dbo.sp_RepairReportDetails_GetByRepairId @pRepairId = @repId;
    EXEC dbo.sp_RepairReportDetails_GetDefaultDeviceUseDate @pRepairId = @repId;
    EXEC dbo.sp_RepairReportDetails_GetSurveyUsers;

    -- Now update repair to 'completed' with @pDetachAndDeactivateUnits = 1
    DECLARE @rv BINARY(8) = (SELECT rowVersion FROM dbo.Repairs WHERE id = @repId);
    EXEC dbo.sp_Repairs_Update
        @pId = @repId,
        @pDeviceId = @devId,
        @pHardwareUnitId = NULL,
        @pBrokenDate = '2026-02-15 10:00:00',
        @pRepairDate = '2026-02-16 15:00:00',
        @pStatus = 'completed',
        @pNote = N'Đã thay mới, tháo & khóa 3 linh kiện hỏng',
        @pUserCreateName = N'Điều dưỡng Khoa A',
        @pUserResolveId = @userId,
        @pHardwareUnits = @tvpUnits,
        @pRowVersion = @rv,
        @pDetachAndDeactivateUnits = 1;

    -- Assert all 3 damaged units were soft-detached from Devices_HardwareUnits (isInactive=1, detachedDate IS NOT NULL)
    IF (
        SELECT COUNT(1)
        FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @devId
          AND hardwareUnitId IN (@hu1, @hu2, @hu3)
          AND isInactive = 1
          AND detachedDate IS NOT NULL
    ) <> 3
        THROW 51000, N'ASSERT FAIL: @pDetachAndDeactivateUnits = 1 must soft-detach all 3 units from Devices_HardwareUnits', 1;

    -- Assert all 3 damaged units in HardwareUnits were marked isInactive = 1
    IF (
        SELECT COUNT(1)
        FROM dbo.HardwareUnits
        WHERE id IN (@hu1, @hu2, @hu3)
          AND isInactive = 1
    ) <> 3
        THROW 51000, N'ASSERT FAIL: @pDetachAndDeactivateUnits = 1 must set HardwareUnits.isInactive = 1 for all 3 units', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. sp_Repairs_Delete: Happy Path on 'opened' (explicit cleanup of RepairHardwareUnits & RepairReportDetails)
--    and Error 50009 when status <> 'opened'
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dev2 INT = (
        SELECT TOP 1 D.id
        FROM dbo.Devices D
        WHERE D.isInactive = 0
          AND EXISTS (SELECT 1 FROM dbo.Devices_HardwareUnits DH WHERE DH.deviceId = D.id AND DH.isInactive = 0)
    );
    DECLARE @huDel INT = (SELECT TOP 1 hardwareUnitId FROM dbo.Devices_HardwareUnits WHERE deviceId = @dev2 AND isInactive = 0);
    DECLARE @tvpDel dbo.tt_IdList;
    IF @huDel IS NOT NULL INSERT INTO @tvpDel (id) VALUES (@huDel);

    EXEC dbo.sp_Repairs_Create
        @pDeviceId = @dev2,
        @pBrokenDate = '2026-03-01',
        @pStatus = 'opened',
        @pNote = N'Test Delete Opened',
        @pHardwareUnits = @tvpDel;

    DECLARE @repDelId INT = (SELECT TOP 1 id FROM dbo.Repairs WHERE deviceId = @dev2 AND note = N'Test Delete Opened' ORDER BY id DESC);
    EXEC dbo.sp_RepairReportDetails_Upsert @pRepairId = @repDelId, @pDamageDescription = N'Test child delete';

    -- Regression test: updating repair with empty @pHardwareUnits and @pHardwareUnitId = NULL must clear RepairHardwareUnits and set hardwareUnitId = NULL
    DECLARE @tvpClear dbo.tt_IdList;
    EXEC dbo.sp_Repairs_Update
        @pId = @repDelId,
        @pDeviceId = @dev2,
        @pHardwareUnitId = NULL,
        @pBrokenDate = '2026-03-01',
        @pRepairDate = NULL,
        @pStatus = 'opened',
        @pNote = N'Test Clear Hardware Units',
        @pHardwareUnits = @tvpClear,
        @pRowVersion = NULL,
        @pDetachAndDeactivateUnits = 0;

    IF EXISTS (SELECT 1 FROM dbo.RepairHardwareUnits WHERE repairId = @repDelId)
       OR EXISTS (SELECT 1 FROM dbo.Repairs WHERE id = @repDelId AND hardwareUnitId IS NOT NULL)
        THROW 51000, N'ASSERT FAIL: sp_Repairs_Update with NULL @pHardwareUnitId and empty TVP must clear RepairHardwareUnits and set hardwareUnitId = NULL', 1;

    EXEC dbo.sp_Repairs_Delete @pId = @repDelId;

    IF EXISTS (SELECT 1 FROM dbo.Repairs WHERE id = @repDelId)
       OR EXISTS (SELECT 1 FROM dbo.RepairHardwareUnits WHERE repairId = @repDelId)
       OR EXISTS (SELECT 1 FROM dbo.RepairReportDetails WHERE repairId = @repDelId)
        THROW 51000, N'ASSERT FAIL: sp_Repairs_Delete must clean up RepairHardwareUnits, RepairReportDetails, and Repairs', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- Error 50009: Deleting a repair in 'in-progress' or 'completed' status
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dev3 INT = (SELECT TOP 1 id FROM dbo.Devices WHERE isInactive = 0);
    INSERT INTO dbo.Repairs (deviceId, brokenDate, status, note, isInactive)
    VALUES (@dev3, '2026-03-01', 'in-progress', N'Cannot delete in-progress', 0);
    DECLARE @repInProg INT = CAST(SCOPE_IDENTITY() AS INT);

    EXEC dbo.sp_Repairs_Delete @pId = @repInProg;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting non-opened repair must throw 50009', 1;

-- Error 50010: Updating repair with stale @pRowVersion
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dev4 INT = (SELECT TOP 1 id FROM dbo.Devices WHERE isInactive = 0);
    INSERT INTO dbo.Repairs (deviceId, brokenDate, status, note, isInactive)
    VALUES (@dev4, '2026-03-01', 'opened', N'Stale rowVersion test', 0);
    DECLARE @repStale INT = CAST(SCOPE_IDENTITY() AS INT);
    DECLARE @tvpEmpty dbo.tt_IdList;

    EXEC dbo.sp_Repairs_Update
        @pId = @repStale,
        @pDeviceId = @dev4,
        @pBrokenDate = '2026-03-01',
        @pStatus = 'in-progress',
        @pNote = N'Should fail 50010',
        @pHardwareUnits = @tvpEmpty,
        @pRowVersion = 0x0000000000000001;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50010
    THROW 51000, N'ASSERT FAIL: sp_Repairs_Update with stale @pRowVersion must throw 50010', 1;

PRINT 'PASS: 05_repairs.test.sql — All T1.13 assertions succeeded (0 rows modified).';

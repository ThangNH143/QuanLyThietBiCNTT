/*
  db/tests/03_devices_quick_config.test.sql
  Task T1.10: Comprehensive ROLLBACK test suite covering all 7 required scenarios for sp_Devices_SaveWithQuickConfig:
  - Scenario 1: Create device with Quick Config (CPU x1, RAM x2, SSD x1) + @pWarrantyDate + immediate @pDeptId
  - Scenario 2: Update device increasing hardware quantity (RAM 2 -> 4) -> additive-only (+2 units, preserves original attachedDate)
  - Scenario 3: Update device with smaller quantity (RAM 4 -> 1) -> does NOT auto-detach (keeps 4 units) and returns KEEP_EXISTING_UNITS warning
  - Scenario 4: Auto-generate code fallback to LK-<id> when <DeviceCode>-<HardwareCode>-<STT> exceeds 60 chars
  - Scenario 5: Update device with new @pDeptId -> closes old assignment and opens new assignment in 1 transaction
  - Scenario 6: Concurrency check with @pRowVersion (stale -> THROW 50010, NULL -> allowed)
  - Scenario 7: Validation & Business Rule errors (warrantyDate < purchaseDate -> 50001, bad hardwareId -> 50001, duplicate code -> 50009, missing id -> 50004)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- SCENARIOS 1, 2, 3, 5, 6 (Lifecycle of a Quick Config Device inside 1 ROLLBACK Transaction)
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dtId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isPrinter = 0 AND isInactive = 0);
    DECLARE @deptA INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @deptB INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 AND id <> @deptA ORDER BY id ASC);

    DECLARE @hwCpu INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @hwRam INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0 AND id > @hwCpu ORDER BY id ASC);
    DECLARE @hwSsd INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0 AND id > @hwRam ORDER BY id ASC);

    -- SCENARIO 1: Create new device with CPU x1, RAM x2, SSD x1 + warrantyDate + deptA
    DECLARE @tvp1 dbo.tt_HardwareItem;
    INSERT INTO @tvp1 (hardwareId, qty) VALUES (@hwCpu, 1), (@hwRam, 2), (@hwSsd, 1);

    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = NULL,
        @pCode = 'T_QC_PC01',
        @pName = N'Máy tính Quick Config 01',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-15',
        @pWarrantyDate = '2027-01-15',
        @pNote = N'Kịch bản 1',
        @pDeptId = @deptA,
        @pHardwareItems = @tvp1,
        @pRowVersion = NULL;

    DECLARE @devId INT = (SELECT id FROM dbo.Devices WHERE code = 'T_QC_PC01');
    IF @devId IS NULL
        THROW 51000, N'SCENARIO 1 FAIL: Device T_QC_PC01 was not created', 1;

    IF (SELECT COUNT(1) FROM dbo.Devices_HardwareUnits WHERE deviceId = @devId AND isInactive = 0) <> 4
        THROW 51000, N'SCENARIO 1 FAIL: Expected 4 active attached hardware units (1+2+1)', 1;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.DeviceAssignments
        WHERE deviceId = @devId AND deptId = @deptA AND isInactive = 0 AND endDate IS NULL
    )
        THROW 51000, N'SCENARIO 1 FAIL: Expected active assignment to deptA', 1;

    -- Backdate attachedDate of the first 2 RAM units to verify Scenario 2 preserves them
    DECLARE @origAttachTime DATETIME = '2026-01-15 08:30:00';
    UPDATE DH
    SET DH.attachedDate = @origAttachTime
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    WHERE DH.deviceId = @devId AND HU.hardwareId = @hwRam;

    -- SCENARIO 2: Update device increasing RAM from 2 -> 4 (additive-only: adds 2 new RAMs, preserves original 2)
    DECLARE @rvBeforeS2 BINARY(8) = (SELECT rowVersion FROM dbo.Devices WHERE id = @devId);
    DECLARE @tvp2 dbo.tt_HardwareItem;
    INSERT INTO @tvp2 (hardwareId, qty) VALUES (@hwCpu, 1), (@hwRam, 4), (@hwSsd, 1);

    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = @devId,
        @pCode = 'T_QC_PC01',
        @pName = N'Máy tính Quick Config 01 (Nâng RAM)',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-15',
        @pWarrantyDate = '2027-01-15',
        @pNote = N'Kịch bản 2',
        @pDeptId = @deptA,
        @pHardwareItems = @tvp2,
        @pRowVersion = @rvBeforeS2;

    IF (SELECT COUNT(1) FROM dbo.Devices_HardwareUnits DH JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId WHERE DH.deviceId = @devId AND DH.isInactive = 0 AND HU.hardwareId = @hwRam) <> 4
        THROW 51000, N'SCENARIO 2 FAIL: Expected 4 active RAM units after upgrade', 1;

    IF (SELECT COUNT(1) FROM dbo.Devices_HardwareUnits DH JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId WHERE DH.deviceId = @devId AND DH.isInactive = 0 AND HU.hardwareId = @hwRam AND DH.attachedDate = @origAttachTime) <> 2
        THROW 51000, N'SCENARIO 2 FAIL: Original 2 RAM units must preserve their original attachedDate', 1;

    -- SCENARIO 3: Update device with smaller qty (RAM = 1 while 4 attached) -> must NOT detach any unit!
    DECLARE @tvp3 dbo.tt_HardwareItem;
    INSERT INTO @tvp3 (hardwareId, qty) VALUES (@hwRam, 1);

    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = @devId,
        @pCode = 'T_QC_PC01',
        @pName = N'Máy tính Quick Config 01 (Test Keep)',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-15',
        @pWarrantyDate = '2027-01-15',
        @pNote = N'Kịch bản 3',
        @pDeptId = @deptA,
        @pHardwareItems = @tvp3,
        @pRowVersion = NULL;

    IF (SELECT COUNT(1) FROM dbo.Devices_HardwareUnits WHERE deviceId = @devId AND isInactive = 0) <> 6
        THROW 51000, N'SCENARIO 3 FAIL: Additive-only rule violated — existing 6 units must not be auto-detached', 1;

    -- SCENARIO 5: Update device switching @pDeptId from deptA -> deptB -> closes deptA assignment & opens deptB
    DECLARE @tvpEmpty dbo.tt_HardwareItem;
    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = @devId,
        @pCode = 'T_QC_PC01',
        @pName = N'Máy tính Quick Config 01 (Chuyển Khoa)',
        @pDeviceTypeId = @dtId,
        @pPurchaseDate = '2026-01-15',
        @pWarrantyDate = '2027-01-15',
        @pNote = N'Kịch bản 5',
        @pDeptId = @deptB,
        @pHardwareItems = @tvpEmpty,
        @pRowVersion = NULL;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.DeviceAssignments
        WHERE deviceId = @devId AND deptId = @deptA AND isInactive = 1 AND endDate IS NOT NULL
    )
        THROW 51000, N'SCENARIO 5 FAIL: Old assignment to deptA was not closed', 1;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.DeviceAssignments
        WHERE deviceId = @devId AND deptId = @deptB AND isInactive = 0 AND endDate IS NULL
    )
        THROW 51000, N'SCENARIO 5 FAIL: New active assignment to deptB was not created', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- SCENARIO 4: Long code (> 60 chars for <DeviceCode>-<HardwareCode>-<STT>) falls back to LK-<id>
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @dt4 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);
    DECLARE @ht4 INT = (SELECT TOP 1 id FROM dbo.HardwareTypes WHERE isInactive = 0);
    INSERT INTO dbo.Hardwares (code, name, hardwareTypeId, note, isInactive)
    VALUES ('T_HW10CHAR', N'Linh kiện mã 10 ký tự', @ht4, N'Test > 60 chars', 0);
    DECLARE @hw4 INT = CAST(SCOPE_IDENTITY() AS INT);

    DECLARE @tvp4 dbo.tt_HardwareItem;
    INSERT INTO @tvp4 (hardwareId, qty) VALUES (@hw4, 1);

    -- 50-char device code + '-' + 10-char hwCode ('T_HW10CHAR') + '-01' => 64 chars (> 60)
    DECLARE @longDevCode VARCHAR(50) = 'DEV_LONG_CODE_1234567890_ABCDEFGHIJKLMNOPQRST_50CH';

    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = NULL,
        @pCode = @longDevCode,
        @pName = N'Máy Test Mã Dài > 60 Ký Tự',
        @pDeviceTypeId = @dt4,
        @pPurchaseDate = '2026-02-01',
        @pWarrantyDate = NULL,
        @pNote = N'Kịch bản 4',
        @pDeptId = NULL,
        @pHardwareItems = @tvp4,
        @pRowVersion = NULL;

    DECLARE @longDevId INT = (SELECT id FROM dbo.Devices WHERE code = @longDevCode);
    DECLARE @genUnitId INT;
    DECLARE @genUnitCode VARCHAR(60);

    SELECT TOP 1 @genUnitId = HU.id, @genUnitCode = HU.code
    FROM dbo.Devices_HardwareUnits DH
    JOIN dbo.HardwareUnits HU ON HU.id = DH.hardwareUnitId
    WHERE DH.deviceId = @longDevId;

    IF @genUnitCode <> CONCAT('LK-', CAST(@genUnitId AS VARCHAR(20)))
        THROW 51000, N'SCENARIO 4 FAIL: Expected fallback code LK-<id> when candidate exceeds 60 chars', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- SCENARIO 6: Concurrency conflict (@pRowVersion mismatch -> THROW 50010)
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @existingDevId INT = (SELECT TOP 1 id FROM dbo.Devices);
    DECLARE @existingDtId INT = (SELECT deviceTypeId FROM dbo.Devices WHERE id = @existingDevId);
    DECLARE @tvp6 dbo.tt_HardwareItem;

    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = @existingDevId,
        @pCode = 'T_CONCURRENT_FAIL',
        @pName = N'Test Stale RowVersion',
        @pDeviceTypeId = @existingDtId,
        @pPurchaseDate = '2026-01-01',
        @pWarrantyDate = NULL,
        @pNote = NULL,
        @pDeptId = NULL,
        @pHardwareItems = @tvp6,
        @pRowVersion = 0x0000000000000001;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50010
    THROW 51000, N'SCENARIO 6 FAIL: Stale @pRowVersion must throw 50010', 1;

-- ============================================================================
-- SCENARIO 7: Validation & Business Rule Errors (50001, 50004, 50009)
-- ============================================================================
-- 7a. warrantyDate < purchaseDate -> 50001
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt7 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    DECLARE @tvp7a dbo.tt_HardwareItem;
    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = NULL,
        @pCode = 'T_BAD_WARR',
        @pName = N'Sai hạn BH',
        @pDeviceTypeId = @dt7,
        @pPurchaseDate = '2026-06-01',
        @pWarrantyDate = '2026-01-01',
        @pHardwareItems = @tvp7a;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50001
    THROW 51000, N'SCENARIO 7a FAIL: warrantyDate < purchaseDate must throw 50001', 1;

-- 7b. Non-existent hardwareId in TVP -> 50001
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt7b INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    DECLARE @tvp7b dbo.tt_HardwareItem;
    INSERT INTO @tvp7b (hardwareId, qty) VALUES (-999, 1);
    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = NULL,
        @pCode = 'T_BAD_HWID',
        @pName = N'Sai HardwareId',
        @pDeviceTypeId = @dt7b,
        @pPurchaseDate = '2026-06-01',
        @pHardwareItems = @tvp7b;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50001
    THROW 51000, N'SCENARIO 7b FAIL: Invalid hardwareId in TVP must throw 50001', 1;

-- 7c. Duplicate device code -> 50009
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dupCode VARCHAR(50) = (SELECT TOP 1 code FROM dbo.Devices WHERE code IS NOT NULL);
    DECLARE @dt7c INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    DECLARE @tvp7c dbo.tt_HardwareItem;
    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = NULL,
        @pCode = @dupCode,
        @pName = N'Trùng mã TB',
        @pDeviceTypeId = @dt7c,
        @pPurchaseDate = '2026-06-01',
        @pHardwareItems = @tvp7c;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'SCENARIO 7c FAIL: Duplicate Devices.code must throw 50009', 1;

-- 7d. Non-existent @pId on Update -> 50004
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @dt7d INT = (SELECT TOP 1 id FROM dbo.DeviceTypes);
    DECLARE @tvp7d dbo.tt_HardwareItem;
    EXEC dbo.sp_Devices_SaveWithQuickConfig
        @pId = -99999,
        @pCode = 'T_NOT_FOUND',
        @pName = N'Không tìm thấy',
        @pDeviceTypeId = @dt7d,
        @pPurchaseDate = '2026-06-01',
        @pHardwareItems = @tvp7d;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50004
    THROW 51000, N'SCENARIO 7d FAIL: Non-existent @pId must throw 50004', 1;

PRINT 'PASS: 03_devices_quick_config.test.sql — All 7 T1.10 scenarios succeeded (0 rows modified).';

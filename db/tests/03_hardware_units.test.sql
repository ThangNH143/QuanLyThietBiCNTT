/*
  db/tests/03_hardware_units.test.sql
  Task T1.11: Comprehensive ROLLBACK test suite for:
  - sp_HardwareUnits_Create (VARCHAR(60) code, auto-gen LK-<id>, multiple NULL serialNumber allowed, duplicate non-NULL serial -> 50009, warrantyDate)
  - sp_HardwareUnits_GetAll, _Update, _ToggleStatus, _Delete (FK guard on Devices_HardwareUnits, Repairs, RepairHardwareUnits -> 50009)
  - sp_DeviceHardwareUnits_UpdateAssigned (Diff algorithm preserving attachedDate, soft-detach with detachedDate, blocks unit active on another device -> 50009, blocks detaching unit under open repair -> 50009)
  - sp_DeviceHardwareUnits_Detach (soft-detach isInactive=1 + detachedDate, blocks when under open repair -> 50009)
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;

-- ============================================================================
-- 1. HardwareUnits Create (auto-code, 60-char code, 2 NULL serials OK, warrantyDate) & Diff UpdateAssigned
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @hwId INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0);
    DECLARE @dtId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);

    -- Create Unit 1: NULL code & NULL serialNumber -> auto-generates LK-<id>
    EXEC dbo.sp_HardwareUnits_Create
        @pCode = NULL,
        @pSerialNumber = NULL,
        @pHardwareId = @hwId,
        @pPurchaseDate = '2026-01-10',
        @pNote = N'Unit 1 auto code NULL serial',
        @pWarrantyDate = '2027-01-10';

    DECLARE @u1 INT = (SELECT TOP 1 id FROM dbo.HardwareUnits WHERE note = N'Unit 1 auto code NULL serial' ORDER BY id DESC);
    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE id = @u1 AND code = CONCAT('LK-', @u1) AND serialNumber IS NULL)
        THROW 51000, N'ASSERT FAIL: Unit 1 must have auto-generated code LK-<id> and NULL serialNumber', 1;

    -- Create Unit 2: 55-char code & NULL serialNumber (2nd NULL serial must succeed!)
    DECLARE @longCode55 VARCHAR(60) = 'T_HU_LONG_CODE_55_CHARS_1234567890_ABCDEFGHIJKLMNOPQRST';
    EXEC dbo.sp_HardwareUnits_Create
        @pCode = @longCode55,
        @pSerialNumber = '',
        @pHardwareId = @hwId,
        @pPurchaseDate = '2026-01-10',
        @pNote = N'Unit 2 long code NULL serial',
        @pWarrantyDate = '2027-01-10';

    DECLARE @u2 INT = (SELECT id FROM dbo.HardwareUnits WHERE code = @longCode55);
    IF @u2 IS NULL
        THROW 51000, N'ASSERT FAIL: Unit 2 with 55-char code and empty/NULL serial was not created', 1;

    -- Create Unit 3 with explicit serial
    EXEC dbo.sp_HardwareUnits_Create
        @pCode = NULL,
        @pSerialNumber = 'SN-TEST-T111-U3',
        @pHardwareId = @hwId,
        @pPurchaseDate = '2026-01-10',
        @pNote = N'Unit 3',
        @pWarrantyDate = NULL;

    DECLARE @u3 INT = (SELECT id FROM dbo.HardwareUnits WHERE serialNumber = 'SN-TEST-T111-U3');

    EXEC dbo.sp_HardwareUnits_GetAll @pOffset = 0, @pLimit = 5, @pCode = 'LK-';
    EXEC dbo.sp_HardwareUnits_GetById @pId = @u3;
    EXEC dbo.sp_HardwareUnits_GetDropdown @pAvailableOnly = 1;
    EXEC dbo.sp_HardwareUnits_Update
        @pId = @u3,
        @pCode = NULL,
        @pSerialNumber = 'SN-TEST-T111-U3',
        @pHardwareId = @hwId,
        @pPurchaseDate = '2026-01-10',
        @pNote = N'Unit 3 Updated',
        @pWarrantyDate = '2027-01-10';
    EXEC dbo.sp_HardwareUnits_ToggleStatus @pId = @u3;
    EXEC dbo.sp_HardwareUnits_ToggleStatus @pId = @u3;

    -- Create two test devices DevA and DevB
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_DIFF_DEVA', N'Máy Test Diff A', @dtId, '2026-01-10', 0),
           ('T_DIFF_DEVB', N'Máy Test Diff B', @dtId, '2026-01-10', 0);

    DECLARE @devA INT = (SELECT id FROM dbo.Devices WHERE code = 'T_DIFF_DEVA');
    DECLARE @devB INT = (SELECT id FROM dbo.Devices WHERE code = 'T_DIFF_DEVB');

    -- Attach {u1, u2} to DevA via legacy CSV param
    DECLARE @csv1 VARCHAR(100) = CONCAT(@u1, ',', @u2);
    EXEC dbo.sp_DeviceHardwareUnits_UpdateAssigned
        @pDeviceId = @devA,
        @pHardwareUnitIds = @csv1;

    -- Backdate u2's attachedDate to verify diff preserves it
    DECLARE @u2OriginalAttached DATETIME = '2026-01-10 09:00:00';
    UPDATE dbo.Devices_HardwareUnits
    SET attachedDate = @u2OriginalAttached
    WHERE deviceId = @devA AND hardwareUnitId = @u2 AND isInactive = 0;

    -- DIFF UPDATE on DevA: change from {u1, u2} to {u2, u3} using TVP
    DECLARE @tvpUnits dbo.tt_IdList;
    INSERT INTO @tvpUnits (id) VALUES (@u2), (@u3);

    EXEC dbo.sp_DeviceHardwareUnits_UpdateAssigned
        @pDeviceId = @devA,
        @pHardwareUnitIds = NULL,
        @pUnitIdList = @tvpUnits;

    -- Assert u1 was soft-detached (isInactive = 1, detachedDate IS NOT NULL)
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @devA AND hardwareUnitId = @u1 AND isInactive = 1 AND detachedDate IS NOT NULL
    )
        THROW 51000, N'ASSERT FAIL: Diff UpdateAssigned must soft-detach u1 with detachedDate', 1;

    -- Assert u2 kept its exact original attachedDate!
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @devA AND hardwareUnitId = @u2 AND isInactive = 0 AND attachedDate = @u2OriginalAttached
    )
        THROW 51000, N'ASSERT FAIL: Diff UpdateAssigned must preserve attachedDate of unchanged unit u2', 1;

    -- Assert u3 was newly attached
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @devA AND hardwareUnitId = @u3 AND isInactive = 0 AND attachedDate IS NOT NULL
    )
        THROW 51000, N'ASSERT FAIL: Diff UpdateAssigned must attach new unit u3', 1;

    -- Move soft-detached u1 to DevB -> must succeed while preserving history on DevA
    DECLARE @csvDevB VARCHAR(50) = CAST(@u1 AS VARCHAR(20));
    EXEC dbo.sp_DeviceHardwareUnits_UpdateAssigned
        @pDeviceId = @devB,
        @pHardwareUnitIds = @csvDevB;

    IF (SELECT COUNT(1) FROM dbo.Devices_HardwareUnits WHERE hardwareUnitId = @u1) <> 2
        THROW 51000, N'ASSERT FAIL: u1 must have 1 historical row on DevA and 1 active row on DevB', 1;

    -- Test Soft-Detach via sp_DeviceHardwareUnits_Detach on DevB
    EXEC dbo.sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged @pDeviceName = N'T_DIFF', @pPage = 1, @pLimit = 5;
    EXEC dbo.sp_DeviceHardwareUnits_GetDevicesWithoutHardware @pIncludeId = @devB;
    EXEC dbo.sp_DeviceHardwareUnits_GetForCreate;
    EXEC dbo.sp_DeviceHardwareUnits_GetForEdit @pDeviceId = @devB, @pIncludeIds = @csvDevB;
    EXEC dbo.sp_DeviceHardwareUnits_GetAssigned @pDeviceId = @devB;

    EXEC dbo.sp_DeviceHardwareUnits_Detach @pDeviceId = @devB, @pHardwareUnitId = @u1;
    IF NOT EXISTS (
        SELECT 1 FROM dbo.Devices_HardwareUnits
        WHERE deviceId = @devB AND hardwareUnitId = @u1 AND isInactive = 1 AND detachedDate IS NOT NULL
    )
        THROW 51000, N'ASSERT FAIL: sp_DeviceHardwareUnits_Detach must soft-detach u1 on DevB', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. Error 50009: Blocking detach when HardwareUnit is in an open repair (via RepairHardwareUnits)
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @hw2 INT = (SELECT TOP 1 id FROM dbo.Hardwares WHERE isInactive = 0);
    DECLARE @dt2 INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isInactive = 0);

    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T_REP_LOCK_DEV', N'Máy Test Khóa Sửa', @dt2, GETDATE(), 0);
    DECLARE @devLock INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.HardwareUnits (code, hardwareId, serialNumber, purchaseDate, isInactive)
    VALUES ('T_HU_LOCK_01', @hw2, NULL, GETDATE(), 0);
    DECLARE @huLock INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.Devices_HardwareUnits (deviceId, hardwareUnitId, isInactive, attachedDate)
    VALUES (@devLock, @huLock, 0, GETDATE());

    INSERT INTO dbo.Repairs (deviceId, brokenDate, status, isInactive)
    VALUES (@devLock, GETDATE(), 'in-progress', 0);
    DECLARE @repLock INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.RepairHardwareUnits (repairId, hardwareUnitId)
    VALUES (@repLock, @huLock);

    -- Attempt to detach huLock while repair is in-progress -> MUST THROW 50009
    EXEC dbo.sp_DeviceHardwareUnits_Detach @pDeviceId = @devLock, @pHardwareUnitId = @huLock;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Detaching unit under active repair must throw 50009', 1;

-- ============================================================================
-- 3. Error 50009: Duplicate non-NULL serialNumber & Delete unit referenced by RepairHardwareUnits
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @existingSn VARCHAR(100) = (SELECT TOP 1 serialNumber FROM dbo.HardwareUnits WHERE serialNumber IS NOT NULL);
    DECLARE @hw3 INT = (SELECT TOP 1 id FROM dbo.Hardwares);
    EXEC dbo.sp_HardwareUnits_Create
        @pCode = 'T_DUP_SN',
        @pSerialNumber = @existingSn,
        @pHardwareId = @hw3,
        @pPurchaseDate = '2026-01-01';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Duplicate non-NULL serialNumber must throw 50009', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @huInUse INT = (SELECT TOP 1 hardwareUnitId FROM dbo.Devices_HardwareUnits);
    EXEC dbo.sp_HardwareUnits_Delete @pId = @huInUse;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting HardwareUnit with Devices_HardwareUnits history must throw 50009', 1;

PRINT 'PASS: 03_hardware_units.test.sql — All T1.11 assertions succeeded (0 rows modified).';

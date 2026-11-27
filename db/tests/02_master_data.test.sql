/*
  db/tests/02_master_data.test.sql
  Task T1.8: Comprehensive ROLLBACK test suite for 02_sp_master_data.sql
  Every test block runs inside its own BEGIN TRANSACTION ... ROLLBACK TRANSACTION
  so that 0 rows are persisted on QuanLyThietBiCNTT_DEV and XACT_ABORT ON error tests
  cleanly roll back doomed transactions.
*/

SET NOCOUNT ON;

DECLARE @err INT = 0;
DECLARE @pcnttId INT = (SELECT TOP 1 id FROM dbo.Departments WHERE code = 'PCNTT');

-- ============================================================================
-- 1. DEPARTMENTS: Happy Path (Create, GetPaged + @pCodeSearch, GetDropdown, Update, Toggle, Delete)
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    EXEC dbo.sp_Departments_Create @pCode = 'T_DPT1', @pName = N'Khoa Test 01', @pNote = N'Ghi chú test';

    DECLARE @newDeptId INT = (SELECT id FROM dbo.Departments WHERE code = 'T_DPT1');
    IF @newDeptId IS NULL
        THROW 51000, N'ASSERT FAIL: sp_Departments_Create did not insert T_DPT1', 1;

    EXEC dbo.sp_Departments_GetPaged
        @pOffset = 0, @pLimit = 5, @pFilterStatus = 'active',
        @pNameSearch = NULL, @pNoteSearch = NULL, @pCodeSearch = 'T_DPT1';

    EXEC dbo.sp_Departments_GetDropdown @pIncludeId = @newDeptId;
    EXEC dbo.sp_GetAllDepartments;
    EXEC dbo.sp_Departments_GetById @pId = @newDeptId;

    EXEC dbo.sp_Departments_Update @pId = @newDeptId, @pCode = 'T_DPT1', @pName = N'Khoa Test 01 Updated', @pNote = N'Note 2';
    EXEC dbo.sp_Departments_ToggleStatus @pId = @newDeptId;

    IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @newDeptId AND isInactive = 1 AND name = N'Khoa Test 01 Updated')
        THROW 51000, N'ASSERT FAIL: sp_Departments_Update / ToggleStatus failed', 1;

    EXEC dbo.sp_Departments_Delete @pId = @newDeptId;
    IF EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @newDeptId)
        THROW 51000, N'ASSERT FAIL: sp_Departments_Delete did not delete unused department', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

-- ============================================================================
-- 2. DEPARTMENTS: Error Paths (50001, 50004, 50009 duplicate, 50009 FK guard)
-- ============================================================================
SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Departments_Create @pCode = '   ', @pName = N'Khoa Rỗng Mã';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50001
    THROW 51000, N'ASSERT FAIL: Empty Department code must throw 50001', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Departments_Create @pCode = 'PCNTT', @pName = N'Trùng mã PCNTT';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Duplicate Department code must throw 50009', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Departments_Delete @pId = @pcnttId;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting Department referenced by Users must throw 50009', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Departments_Update @pId = -9999, @pCode = 'NOPE', @pName = N'Không tồn tại';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50004
    THROW 51000, N'ASSERT FAIL: Updating non-existent Department must throw 50004', 1;

-- ============================================================================
-- 3. DEVICE TYPES: Happy Path (isPrinter = 1) & Error Path (50009 FK guard)
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    EXEC dbo.sp_DeviceTypes_GetAll @pOffset = 0, @pLimit = 10, @pCode = 'IN', @pName = NULL, @pFilter = 'all';
    EXEC dbo.sp_DeviceTypes_GetDropdown;

    EXEC dbo.sp_DeviceTypes_Create @pCode = 'T_DT1', @pName = N'Máy In Nhiệt Test', @pNote = N'Test', @pIsPrinter = 1;
    DECLARE @newDtId INT = (SELECT id FROM dbo.DeviceTypes WHERE code = 'T_DT1');
    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @newDtId AND isPrinter = 1)
        THROW 51000, N'ASSERT FAIL: sp_DeviceTypes_Create did not persist isPrinter = 1', 1;

    -- Legacy update without @pIsPrinter must preserve existing isPrinter = 1
    EXEC dbo.sp_DeviceTypes_Update @pId = @newDtId, @pCode = 'T_DT1', @pName = N'Máy In Nhiệt 2', @pNote = N'Test 2';
    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @newDtId AND isPrinter = 1)
        THROW 51000, N'ASSERT FAIL: sp_DeviceTypes_Update with NULL @pIsPrinter must preserve isPrinter', 1;

    EXEC dbo.sp_DeviceTypes_GetById @pId = @newDtId;
    EXEC dbo.sp_DeviceTypes_ToggleStatus @pId = @newDtId;
    EXEC dbo.sp_DeviceTypes_Delete @pId = @newDtId;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @usedDtId INT = (SELECT TOP 1 deviceTypeId FROM dbo.Devices);
    EXEC dbo.sp_DeviceTypes_Delete @pId = @usedDtId;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting DeviceType referenced by Devices must throw 50009', 1;

-- ============================================================================
-- 4. HARDWARE TYPES & HARDWARES: Happy Path & Error Paths (50001, 50009)
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    EXEC dbo.sp_HardwareTypes_GetAll @pOffset = 0, @pLimit = 10;
    EXEC dbo.sp_Hardwares_GetAll @pOffset = 0, @pLimit = 10;

    EXEC dbo.sp_HardwareTypes_Create @pCode = 'T_HT1', @pName = N'Loại LK Test', @pNote = NULL;
    DECLARE @newHtId INT = (SELECT id FROM dbo.HardwareTypes WHERE code = 'T_HT1');

    EXEC dbo.sp_HardwareTypes_GetDropdown @pIncludeId = @newHtId;
    EXEC dbo.sp_HardwareTypes_GetById @pId = @newHtId;
    EXEC dbo.sp_HardwareTypes_Update @pId = @newHtId, @pCode = 'T_HT1', @pName = N'Loại LK Test Updated', @pNote = N'Updated';
    EXEC dbo.sp_HardwareTypes_ToggleStatus @pId = @newHtId;

    EXEC dbo.sp_Hardwares_Create @pCode = 'T_HW1', @pName = N'RAM DDR5 32GB Test', @pHardwareTypeId = @newHtId, @pNote = N'Test';
    DECLARE @newHwId INT = (SELECT id FROM dbo.Hardwares WHERE code = 'T_HW1');

    EXEC dbo.sp_Hardwares_GetDropdown @pIncludeId = @newHwId, @pHardwareTypeId = @newHtId;
    EXEC dbo.sp_Hardwares_GetById @pId = @newHwId;
    EXEC dbo.sp_Hardwares_Update @pId = @newHwId, @pCode = 'T_HW1', @pName = N'RAM DDR5 32GB Updated', @pHardwareTypeId = @newHtId, @pNote = N'Updated';
    EXEC dbo.sp_Hardwares_ToggleStatus @pId = @newHwId;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hardwares WHERE id = @newHwId AND isInactive = 1 AND name = N'RAM DDR5 32GB Updated')
        THROW 51000, N'ASSERT FAIL: sp_Hardwares_Update / ToggleStatus failed', 1;

    EXEC dbo.sp_Hardwares_Delete @pId = @newHwId;
    EXEC dbo.sp_HardwareTypes_Delete @pId = @newHtId;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @usedHtId INT = (SELECT TOP 1 hardwareTypeId FROM dbo.Hardwares);
    EXEC dbo.sp_HardwareTypes_Delete @pId = @usedHtId;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting HardwareType referenced by Hardwares must throw 50009', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @usedHwId INT = (SELECT TOP 1 hardwareId FROM dbo.HardwareUnits);
    EXEC dbo.sp_Hardwares_Delete @pId = @usedHwId;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Deleting Hardware referenced by HardwareUnits must throw 50009', 1;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    EXEC dbo.sp_Hardwares_Create @pCode = 'T_HW_BAD', @pName = N'RAM Bad FK', @pHardwareTypeId = -999;
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50001
    THROW 51000, N'ASSERT FAIL: Invalid hardwareTypeId must throw 50001', 1;

-- ============================================================================
-- 5. USERS: Auto-Id (UPDLOCK/HOLDLOCK), SystemSettings.it_department_code, CRUD
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    DECLARE @expectedNextUserId INT = (SELECT ISNULL(MAX(Id), 0) + 1 FROM dbo.Users);

    EXEC dbo.sp_Users_Create @pCode = 'T_USR1', @pName = N'Kỹ thuật viên Test 1', @pDeptId = NULL, @pId = NULL;

    DECLARE @createdUserId INT = (SELECT Id FROM dbo.Users WHERE code = 'T_USR1');
    IF @createdUserId <> @expectedNextUserId
        THROW 51000, N'ASSERT FAIL: sp_Users_Create auto-Id did not equal MAX(Id) + 1', 1;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @createdUserId AND deptId = @pcnttId)
        THROW 51000, N'ASSERT FAIL: sp_Users_Create did not default deptId to SystemSettings.it_department_code', 1;

    EXEC dbo.sp_Users_Update @pId = @createdUserId, @pCode = 'T_USR1', @pName = N'KTV Test 1 Updated', @pDeptId = @pcnttId;
    EXEC dbo.sp_Users_ToggleStatus @pId = @createdUserId;
    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @createdUserId AND IsInactive = 1 AND name = N'KTV Test 1 Updated')
        THROW 51000, N'ASSERT FAIL: sp_Users_Update / ToggleStatus failed', 1;

    EXEC dbo.sp_Users_GetPaged @pOffset = 0, @pLimit = 10, @pSearch = N'KTV Test 1';
    EXEC dbo.sp_Users_GetDropdown @pIncludeId = @createdUserId;
    EXEC dbo.sp_Users_GetById @pId = @createdUserId;

    EXEC dbo.sp_Users_Delete @pId = @createdUserId;
    IF EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @createdUserId)
        THROW 51000, N'ASSERT FAIL: sp_Users_Delete did not remove test user', 1;

    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;

SET @err = 0;
BEGIN TRY
    BEGIN TRANSACTION;
    DECLARE @existingUserCode VARCHAR(10) = (SELECT TOP 1 code FROM dbo.Users);
    EXEC dbo.sp_Users_Create @pCode = @existingUserCode, @pName = N'Trùng mã User';
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    SET @err = ERROR_NUMBER();
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
END CATCH;
IF @err <> 50009
    THROW 51000, N'ASSERT FAIL: Duplicate User code must throw 50009', 1;

PRINT 'PASS: 02_master_data.test.sql — All T1.8 assertions succeeded (0 rows modified).';

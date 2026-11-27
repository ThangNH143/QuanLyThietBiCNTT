/*
  02_sp_master_data.sql
  Task T1.8 (DATA-SCHEMA.md 2.1, 2.2, 4, 4.1 & IMPLEMENTATION-PLAN.md T1.8):
  - Standardized Master Data Stored Procedures (CREATE OR ALTER, zero Dynamic SQL):
    1. Departments: sp_Departments_GetPaged (+ @pCodeSearch), sp_Departments_GetDropdown,
       sp_GetAllDepartments (legacy alias), sp_Departments_GetById, sp_Departments_Create,
       sp_Departments_Update, sp_Departments_ToggleStatus, sp_Departments_Delete
    2. DeviceTypes: sp_DeviceTypes_GetAll (Group A recordsets[0]=total, [1]=data + isPrinter),
       sp_DeviceTypes_GetDropdown (+ isPrinter, @pIncludeId), sp_DeviceTypes_GetById,
       sp_DeviceTypes_Create (+ @pIsPrinter), sp_DeviceTypes_Update (+ @pIsPrinter),
       sp_DeviceTypes_ToggleStatus, sp_DeviceTypes_Delete
    3. HardwareTypes: sp_HardwareTypes_GetAll (Group A), sp_HardwareTypes_GetDropdown,
       sp_HardwareTypes_GetById, sp_HardwareTypes_Create, sp_HardwareTypes_Update,
       sp_HardwareTypes_ToggleStatus, sp_HardwareTypes_Delete
    4. Hardwares: sp_Hardwares_GetAll (Group A), sp_Hardwares_GetDropdown,
       sp_Hardwares_GetById, sp_Hardwares_Create, sp_Hardwares_Update,
       sp_Hardwares_ToggleStatus, sp_Hardwares_Delete
    5. Users: sp_Users_GetPaged (Group C recordsets[0]=data, [1]=totalItems),
       sp_Users_GetDropdown (filtered by SystemSettings.it_department_code by default),
       sp_Users_GetById, sp_Users_Create (auto-generate Id with UPDLOCK/HOLDLOCK when @pId IS NULL),
       sp_Users_Update, sp_Users_ToggleStatus, sp_Users_Delete
  - All _Delete SPs perform explicit IF EXISTS (...) THROW 50009 foreign-key checks
    (completely replacing Dynamic SQL sp_CheckRecordReference).
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- ============================================================================
-- 1. DEPARTMENTS (dbo.Departments)
-- ============================================================================

CREATE OR ALTER PROCEDURE dbo.sp_Departments_GetPaged
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pFilterStatus VARCHAR(10) = 'all', -- 'active', 'inactive', 'all'
    @pNameSearch NVARCHAR(100) = NULL,
    @pNoteSearch NVARCHAR(100) = NULL,
    @pCodeSearch VARCHAR(50) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(10) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilterStatus)), ''), 'all'));

    DECLARE @vNamePattern NVARCHAR(110) = NULL;
    DECLARE @vNotePattern NVARCHAR(110) = NULL;
    DECLARE @vCodePattern VARCHAR(60) = NULL;

    IF @pNameSearch IS NOT NULL AND LTRIM(RTRIM(@pNameSearch)) <> N''
        SET @vNamePattern = CASE
            WHEN CHARINDEX(N'%', @pNameSearch) > 0 THEN @pNameSearch
            ELSE N'%' + LTRIM(RTRIM(@pNameSearch)) + N'%'
        END;

    IF @pNoteSearch IS NOT NULL AND LTRIM(RTRIM(@pNoteSearch)) <> N''
        SET @vNotePattern = CASE
            WHEN CHARINDEX(N'%', @pNoteSearch) > 0 THEN @pNoteSearch
            ELSE N'%' + LTRIM(RTRIM(@pNoteSearch)) + N'%'
        END;

    IF @pCodeSearch IS NOT NULL AND LTRIM(RTRIM(@pCodeSearch)) <> ''
        SET @vCodePattern = CASE
            WHEN CHARINDEX('%', @pCodeSearch) > 0 THEN @pCodeSearch
            ELSE '%' + LTRIM(RTRIM(@pCodeSearch)) + '%'
        END;

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(d.id) AS total, COUNT(d.id) AS totalItems
    FROM dbo.Departments d
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND d.isInactive = 0)
           OR (@vFilter = 'inactive' AND d.isInactive = 1))
      AND (@vNamePattern IS NULL OR d.name LIKE @vNamePattern)
      AND (@vNotePattern IS NULL OR ISNULL(d.note, N'') LIKE @vNotePattern)
      AND (@vCodePattern IS NULL OR d.code LIKE @vCodePattern);

    SELECT
        d.id,
        d.code,
        d.name,
        d.note,
        d.isInactive
    FROM dbo.Departments d
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND d.isInactive = 0)
           OR (@vFilter = 'inactive' AND d.isInactive = 1))
      AND (@vNamePattern IS NULL OR d.name LIKE @vNamePattern)
      AND (@vNotePattern IS NULL OR ISNULL(d.note, N'') LIKE @vNotePattern)
      AND (@vCodePattern IS NULL OR d.code LIKE @vCodePattern)
    ORDER BY d.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_GetDropdown
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        d.id,
        d.name,
        d.code,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.isInactive = 0
       OR (@pIncludeId IS NOT NULL AND d.id = @pIncludeId)
    ORDER BY d.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_GetAllDepartments
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        d.id,
        d.name,
        d.code,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.isInactive = 0
       OR (@pIncludeId IS NOT NULL AND d.id = @pIncludeId)
    ORDER BY d.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        d.id,
        d.code,
        d.name,
        d.note,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên khoa/phòng không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Departments WHERE code = @vCode)
        THROW 50009, N'Mã khoa/phòng đã tồn tại.', 1;

    INSERT INTO dbo.Departments (code, name, note, isInactive)
    VALUES (@vCode, @vName, @pNote, 0);

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        d.id,
        d.code,
        d.name,
        d.note,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pId)
        THROW 50004, N'Không tìm thấy khoa/phòng.', 1;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên khoa/phòng không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Departments WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã khoa/phòng đã tồn tại.', 1;

    UPDATE dbo.Departments
    SET code = @vCode,
        name = @vName,
        note = @pNote
    WHERE id = @pId;

    SELECT
        d.id,
        d.code,
        d.name,
        d.note,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pId)
        THROW 50004, N'Không tìm thấy khoa/phòng.', 1;

    UPDATE dbo.Departments
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        d.id,
        d.code,
        d.name,
        d.note,
        d.isInactive
    FROM dbo.Departments d
    WHERE d.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Departments_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pId)
        THROW 50004, N'Không tìm thấy khoa/phòng.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Users WHERE deptId = @pId)
        THROW 50009, N'Không thể xóa: Khoa/Phòng đang có nhân sự liên kết.', 1;

    IF EXISTS (SELECT 1 FROM dbo.DeviceAssignments WHERE deptId = @pId)
        THROW 50009, N'Không thể xóa: Khoa/Phòng đang có lịch sử bàn giao thiết bị.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterServiceLogs WHERE deptId = @pId)
        THROW 50009, N'Không thể xóa: Khoa/Phòng đang có nhật ký dịch vụ máy in.', 1;

    DELETE FROM dbo.Departments
    WHERE id = @pId;
END
GO

-- ============================================================================
-- 2. DEVICE TYPES (dbo.DeviceTypes)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_GetAll
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pCode VARCHAR(50) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pFilter VARCHAR(20) = NULL,
    @pIsPrinter BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(20) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilter)), ''), 'all'));

    DECLARE @vCodePattern VARCHAR(60) = NULL;
    DECLARE @vNamePattern NVARCHAR(110) = NULL;

    IF @pCode IS NOT NULL AND LTRIM(RTRIM(@pCode)) <> ''
        SET @vCodePattern = CASE
            WHEN CHARINDEX('%', @pCode) > 0 THEN @pCode
            ELSE '%' + LTRIM(RTRIM(@pCode)) + '%'
        END;

    IF @pName IS NOT NULL AND LTRIM(RTRIM(@pName)) <> N''
        SET @vNamePattern = CASE
            WHEN CHARINDEX(N'%', @pName) > 0 THEN @pName
            ELSE N'%' + LTRIM(RTRIM(@pName)) + N'%'
        END;

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(dt.id) AS total, COUNT(dt.id) AS totalItems
    FROM dbo.DeviceTypes dt
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND dt.isInactive = 0)
           OR (@vFilter = 'inactive' AND dt.isInactive = 1))
      AND (@vCodePattern IS NULL OR dt.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR dt.name LIKE @vNamePattern)
      AND (@pIsPrinter IS NULL OR dt.isPrinter = @pIsPrinter);

    SELECT
        dt.id,
        dt.code,
        dt.name,
        dt.note,
        dt.isInactive,
        dt.isPrinter
    FROM dbo.DeviceTypes dt
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND dt.isInactive = 0)
           OR (@vFilter = 'inactive' AND dt.isInactive = 1))
      AND (@vCodePattern IS NULL OR dt.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR dt.name LIKE @vNamePattern)
      AND (@pIsPrinter IS NULL OR dt.isPrinter = @pIsPrinter)
    ORDER BY dt.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_GetDropdown
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        dt.id,
        dt.name,
        dt.code,
        dt.isPrinter,
        dt.isInactive
    FROM dbo.DeviceTypes dt
    WHERE dt.isInactive = 0
       OR (@pIncludeId IS NOT NULL AND dt.id = @pIncludeId)
    ORDER BY dt.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        dt.id,
        dt.code,
        dt.name,
        dt.note,
        dt.isInactive,
        dt.isPrinter
    FROM dbo.DeviceTypes dt
    WHERE dt.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL,
    @pIsPrinter BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên loại thiết bị không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE code = @vCode)
        THROW 50009, N'Mã loại thiết bị đã tồn tại.', 1;

    INSERT INTO dbo.DeviceTypes (code, name, note, isInactive, isPrinter)
    VALUES (@vCode, @vName, @pNote, 0, ISNULL(@pIsPrinter, 0));

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        dt.id,
        dt.code,
        dt.name,
        dt.note,
        dt.isInactive,
        dt.isPrinter
    FROM dbo.DeviceTypes dt
    WHERE dt.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL,
    @pIsPrinter BIT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại thiết bị.', 1;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên loại thiết bị không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã loại thiết bị đã tồn tại.', 1;

    UPDATE dbo.DeviceTypes
    SET code = @vCode,
        name = @vName,
        note = @pNote,
        isPrinter = ISNULL(@pIsPrinter, isPrinter)
    WHERE id = @pId;

    SELECT
        dt.id,
        dt.code,
        dt.name,
        dt.note,
        dt.isInactive,
        dt.isPrinter
    FROM dbo.DeviceTypes dt
    WHERE dt.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại thiết bị.', 1;

    UPDATE dbo.DeviceTypes
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        dt.id,
        dt.code,
        dt.name,
        dt.note,
        dt.isInactive,
        dt.isPrinter
    FROM dbo.DeviceTypes dt
    WHERE dt.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_DeviceTypes_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại thiết bị.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Devices WHERE deviceTypeId = @pId)
        THROW 50009, N'Không thể xóa: Loại thiết bị đang được sử dụng bởi các thiết bị.', 1;

    DELETE FROM dbo.DeviceTypes
    WHERE id = @pId;
END
GO

-- ============================================================================
-- 3. HARDWARE TYPES (dbo.HardwareTypes)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_GetAll
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pCode VARCHAR(50) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pFilter VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(20) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilter)), ''), 'all'));

    DECLARE @vCodePattern VARCHAR(60) = NULL;
    DECLARE @vNamePattern NVARCHAR(110) = NULL;

    IF @pCode IS NOT NULL AND LTRIM(RTRIM(@pCode)) <> ''
        SET @vCodePattern = CASE
            WHEN CHARINDEX('%', @pCode) > 0 THEN @pCode
            ELSE '%' + LTRIM(RTRIM(@pCode)) + '%'
        END;

    IF @pName IS NOT NULL AND LTRIM(RTRIM(@pName)) <> N''
        SET @vNamePattern = CASE
            WHEN CHARINDEX(N'%', @pName) > 0 THEN @pName
            ELSE N'%' + LTRIM(RTRIM(@pName)) + N'%'
        END;

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(ht.id) AS total, COUNT(ht.id) AS totalItems
    FROM dbo.HardwareTypes ht
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND ht.isInactive = 0)
           OR (@vFilter = 'inactive' AND ht.isInactive = 1))
      AND (@vCodePattern IS NULL OR ht.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR ht.name LIKE @vNamePattern);

    SELECT
        ht.id,
        ht.code,
        ht.name,
        ht.note,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND ht.isInactive = 0)
           OR (@vFilter = 'inactive' AND ht.isInactive = 1))
      AND (@vCodePattern IS NULL OR ht.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR ht.name LIKE @vNamePattern)
    ORDER BY ht.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_GetDropdown
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        ht.id,
        ht.name,
        ht.code,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE ht.isInactive = 0
       OR (@pIncludeId IS NOT NULL AND ht.id = @pIncludeId)
    ORDER BY ht.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        ht.id,
        ht.code,
        ht.name,
        ht.note,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE ht.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên loại phần cứng không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE code = @vCode)
        THROW 50009, N'Mã loại phần cứng đã tồn tại.', 1;

    INSERT INTO dbo.HardwareTypes (code, name, note, isInactive)
    VALUES (@vCode, @vName, @pNote, 0);

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        ht.id,
        ht.code,
        ht.name,
        ht.note,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE ht.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại phần cứng.', 1;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên loại phần cứng không được để trống.', 1;

    IF EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã loại phần cứng đã tồn tại.', 1;

    UPDATE dbo.HardwareTypes
    SET code = @vCode,
        name = @vName,
        note = @pNote
    WHERE id = @pId;

    SELECT
        ht.id,
        ht.code,
        ht.name,
        ht.note,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE ht.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại phần cứng.', 1;

    UPDATE dbo.HardwareTypes
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        ht.id,
        ht.code,
        ht.name,
        ht.note,
        ht.isInactive
    FROM dbo.HardwareTypes ht
    WHERE ht.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_HardwareTypes_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE id = @pId)
        THROW 50004, N'Không tìm thấy loại phần cứng.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Hardwares WHERE hardwareTypeId = @pId)
        THROW 50009, N'Không thể xóa: Loại phần cứng đang được sử dụng bởi các phần cứng.', 1;

    DELETE FROM dbo.HardwareTypes
    WHERE id = @pId;
END
GO

-- ============================================================================
-- 4. HARDWARES (dbo.Hardwares)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_GetAll
    @pOffset INT = 0,
    @pLimit INT = 10,
    @pCode VARCHAR(50) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pHardwareTypeId INT = NULL,
    @pFilter VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 10 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(20) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilter)), ''), 'all'));

    DECLARE @vCodePattern VARCHAR(60) = NULL;
    DECLARE @vNamePattern NVARCHAR(110) = NULL;

    IF @pCode IS NOT NULL AND LTRIM(RTRIM(@pCode)) <> ''
        SET @vCodePattern = CASE
            WHEN CHARINDEX('%', @pCode) > 0 THEN @pCode
            ELSE '%' + LTRIM(RTRIM(@pCode)) + '%'
        END;

    IF @pName IS NOT NULL AND LTRIM(RTRIM(@pName)) <> N''
        SET @vNamePattern = CASE
            WHEN CHARINDEX(N'%', @pName) > 0 THEN @pName
            ELSE N'%' + LTRIM(RTRIM(@pName)) + N'%'
        END;

    -- Group A (DATA-SCHEMA.md 4.1): recordsets[0] = [{ total }], recordsets[1] = data
    SELECT COUNT(H.id) AS total, COUNT(H.id) AS totalItems
    FROM dbo.Hardwares H
    LEFT JOIN dbo.HardwareTypes HT ON H.hardwareTypeId = HT.id
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND H.isInactive = 0)
           OR (@vFilter = 'inactive' AND H.isInactive = 1))
      AND (@vCodePattern IS NULL OR H.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR H.name LIKE @vNamePattern)
      AND (@pHardwareTypeId IS NULL OR H.hardwareTypeId = @pHardwareTypeId);

    SELECT
        H.id,
        H.code,
        H.name,
        H.hardwareTypeId,
        H.note,
        H.isInactive,
        HT.name AS hardwareTypeName,
        HT.code AS hardwareTypeCode
    FROM dbo.Hardwares H
    LEFT JOIN dbo.HardwareTypes HT ON H.hardwareTypeId = HT.id
    WHERE (@vFilter = 'all'
           OR (@vFilter = 'active' AND H.isInactive = 0)
           OR (@vFilter = 'inactive' AND H.isInactive = 1))
      AND (@vCodePattern IS NULL OR H.code LIKE @vCodePattern)
      AND (@vNamePattern IS NULL OR H.name LIKE @vNamePattern)
      AND (@pHardwareTypeId IS NULL OR H.hardwareTypeId = @pHardwareTypeId)
    ORDER BY H.id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_GetDropdown
    @pIncludeId INT = NULL,
    @pHardwareTypeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        H.id,
        H.name,
        H.code,
        H.hardwareTypeId,
        HT.name AS hardwareTypeName,
        H.isInactive
    FROM dbo.Hardwares H
    LEFT JOIN dbo.HardwareTypes HT ON H.hardwareTypeId = HT.id
    WHERE (H.isInactive = 0 OR (@pIncludeId IS NOT NULL AND H.id = @pIncludeId))
      AND (@pHardwareTypeId IS NULL OR H.hardwareTypeId = @pHardwareTypeId)
    ORDER BY H.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        H.id,
        H.code,
        H.name,
        H.hardwareTypeId,
        H.note,
        H.isInactive,
        HT.name AS hardwareTypeName,
        HT.code AS hardwareTypeCode
    FROM dbo.Hardwares H
    LEFT JOIN dbo.HardwareTypes HT ON H.hardwareTypeId = HT.id
    WHERE H.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pHardwareTypeId INT,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên phần cứng không được để trống.', 1;

    IF @pHardwareTypeId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE id = @pHardwareTypeId)
        THROW 50001, N'Lỗi: Loại phần cứng không tồn tại.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Hardwares WHERE code = @vCode)
        THROW 50009, N'Mã phần cứng đã tồn tại.', 1;

    INSERT INTO dbo.Hardwares (code, name, hardwareTypeId, note, isInactive)
    VALUES (@vCode, @vName, @pHardwareTypeId, @pNote, 0);

    DECLARE @vNewId INT = CAST(SCOPE_IDENTITY() AS INT);

    SELECT
        @vNewId AS newId,
        H.id,
        H.code,
        H.name,
        H.hardwareTypeId,
        H.note,
        H.isInactive
    FROM dbo.Hardwares H
    WHERE H.id = @vNewId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(200),
    @pHardwareTypeId INT = NULL,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hardwares WHERE id = @pId)
        THROW 50004, N'Không tìm thấy phần cứng.', 1;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(200) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên phần cứng không được để trống.', 1;

    IF @pHardwareTypeId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM dbo.HardwareTypes WHERE id = @pHardwareTypeId)
        THROW 50001, N'Lỗi: Loại phần cứng không tồn tại.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Hardwares WHERE code = @vCode AND id <> @pId)
        THROW 50009, N'Mã phần cứng đã tồn tại.', 1;

    UPDATE dbo.Hardwares
    SET code = @vCode,
        name = @vName,
        hardwareTypeId = ISNULL(@pHardwareTypeId, hardwareTypeId),
        note = @pNote
    WHERE id = @pId;

    SELECT
        H.id,
        H.code,
        H.name,
        H.hardwareTypeId,
        H.note,
        H.isInactive
    FROM dbo.Hardwares H
    WHERE H.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hardwares WHERE id = @pId)
        THROW 50004, N'Không tìm thấy phần cứng.', 1;

    UPDATE dbo.Hardwares
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END
    WHERE id = @pId;

    SELECT
        H.id,
        H.code,
        H.name,
        H.hardwareTypeId,
        H.note,
        H.isInactive
    FROM dbo.Hardwares H
    WHERE H.id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Hardwares_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Hardwares WHERE id = @pId)
        THROW 50004, N'Không tìm thấy phần cứng.', 1;

    IF EXISTS (SELECT 1 FROM dbo.HardwareUnits WHERE hardwareId = @pId)
        THROW 50009, N'Không thể xóa: Phần cứng đang được sử dụng trong HardwareUnits.', 1;

    DELETE FROM dbo.Hardwares
    WHERE id = @pId;
END
GO

-- ============================================================================
-- 5. USERS (dbo.Users — Core Platform HR Staff Directory)
-- ============================================================================

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_GetPaged
    @pOffset INT = 0,
    @pLimit INT = 20,
    @pDeptId INT = NULL,
    @pSearch NVARCHAR(100) = NULL,
    @pIsInactive BIT = NULL,
    @pFilterStatus VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vOffset INT = CASE WHEN @pOffset IS NULL OR @pOffset < 0 THEN 0 ELSE @pOffset END;
    DECLARE @vLimit INT = CASE WHEN @pLimit IS NULL OR @pLimit < 1 THEN 20 ELSE @pLimit END;
    DECLARE @vFilter VARCHAR(20) = LOWER(ISNULL(NULLIF(LTRIM(RTRIM(@pFilterStatus)), ''), 'all'));
    DECLARE @vSearchPattern NVARCHAR(110) = NULL;

    IF @pSearch IS NOT NULL AND LTRIM(RTRIM(@pSearch)) <> N''
        SET @vSearchPattern = CASE
            WHEN CHARINDEX(N'%', @pSearch) > 0 THEN @pSearch
            ELSE N'%' + LTRIM(RTRIM(@pSearch)) + N'%'
        END;

    -- Group C (DATA-SCHEMA.md 4.1): recordsets[0] = data, recordsets[1] = [{ totalItems }]
    SELECT
        U.Id AS id,
        U.Id AS Id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        U.IsInactive AS isInactive,
        U.IsInactive AS IsInactive,
        A.id AS accountId,
        A.username AS accountUsername
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    LEFT JOIN dbo.Accounts A ON A.userId = U.Id
    WHERE (@pDeptId IS NULL OR U.deptId = @pDeptId)
      AND (
            (@pIsInactive IS NOT NULL AND U.IsInactive = @pIsInactive)
            OR (
                @pIsInactive IS NULL
                AND (
                    @vFilter = 'all'
                    OR (@vFilter = 'active' AND U.IsInactive = 0)
                    OR (@vFilter = 'inactive' AND U.IsInactive = 1)
                )
            )
          )
      AND (
            @vSearchPattern IS NULL
            OR U.code LIKE @vSearchPattern
            OR U.name LIKE @vSearchPattern
            OR ISNULL(D.name, N'') LIKE @vSearchPattern
          )
    ORDER BY U.Id DESC
    OFFSET @vOffset ROWS FETCH NEXT @vLimit ROWS ONLY;

    SELECT COUNT(U.Id) AS totalItems, COUNT(U.Id) AS total
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE (@pDeptId IS NULL OR U.deptId = @pDeptId)
      AND (
            (@pIsInactive IS NOT NULL AND U.IsInactive = @pIsInactive)
            OR (
                @pIsInactive IS NULL
                AND (
                    @vFilter = 'all'
                    OR (@vFilter = 'active' AND U.IsInactive = 0)
                    OR (@vFilter = 'inactive' AND U.IsInactive = 1)
                )
            )
          )
      AND (
            @vSearchPattern IS NULL
            OR U.code LIKE @vSearchPattern
            OR U.name LIKE @vSearchPattern
            OR ISNULL(D.name, N'') LIKE @vSearchPattern
          );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_GetDropdown
    @pDeptCode VARCHAR(20) = NULL,
    @pIncludeId INT = NULL,
    @pAllDepartments BIT = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vTargetDeptCode VARCHAR(20) = NULLIF(LTRIM(RTRIM(@pDeptCode)), '');
    DECLARE @vAllDepts BIT = ISNULL(@pAllDepartments, 0);

    IF @vTargetDeptCode IN ('ALL', '*', 'all')
    BEGIN
        SET @vAllDepts = 1;
        SET @vTargetDeptCode = NULL;
    END
    ELSE IF @vAllDepts = 0 AND @vTargetDeptCode IS NULL
    BEGIN
        SELECT TOP 1 @vTargetDeptCode = NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), '')
        FROM dbo.SystemSettings
        WHERE settingKey = 'it_department_code';

        SET @vTargetDeptCode = ISNULL(@vTargetDeptCode, 'PCNTT');
    END

    SELECT
        U.Id AS id,
        U.Id AS Id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        U.IsInactive AS isInactive
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE (
            U.IsInactive = 0
            AND (@vAllDepts = 1 OR D.code = @vTargetDeptCode)
          )
       OR (@pIncludeId IS NOT NULL AND U.Id = @pIncludeId)
    ORDER BY U.name ASC;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    SELECT
        U.Id AS id,
        U.Id AS Id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        U.IsInactive AS isInactive,
        U.IsInactive AS IsInactive
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE U.Id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(50),
    @pDeptId INT = NULL,
    @pId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(50) = LTRIM(RTRIM(ISNULL(@pName, N'')));
    DECLARE @vDeptId INT = @pDeptId;
    DECLARE @vNewId INT;

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên nhân sự không được để trống.', 1;

    IF @vDeptId IS NULL
    BEGIN
        DECLARE @vItDeptCode VARCHAR(20);
        SELECT TOP 1 @vItDeptCode = NULLIF(LTRIM(RTRIM(CAST(settingValue AS VARCHAR(20)))), '')
        FROM dbo.SystemSettings
        WHERE settingKey = 'it_department_code';

        SELECT TOP 1 @vDeptId = id
        FROM dbo.Departments
        WHERE code = ISNULL(@vItDeptCode, 'PCNTT');
    END

    IF @vDeptId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @vDeptId)
        THROW 50001, N'Khoa/Phòng của nhân sự không tồn tại.', 1;

    IF @pId IS NOT NULL AND @pId <= 0
        THROW 50001, N'Id nhân sự phải là số nguyên dương.', 1;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK, HOLDLOCK) WHERE code = @vCode)
            THROW 50009, N'Mã nhân sự đã tồn tại.', 1;

        IF @pId IS NOT NULL
        BEGIN
            IF EXISTS (SELECT 1 FROM dbo.Users WITH (UPDLOCK, HOLDLOCK) WHERE Id = @pId)
                THROW 50009, N'Id nhân sự đã tồn tại.', 1;
            SET @vNewId = @pId;
        END
        ELSE
        BEGIN
            SELECT @vNewId = ISNULL(MAX(Id), 0) + 1
            FROM dbo.Users WITH (UPDLOCK, HOLDLOCK);
        END

        INSERT INTO dbo.Users (Id, code, name, deptId, IsInactive)
        VALUES (@vNewId, @vCode, @vName, @vDeptId, 0);

        COMMIT TRANSACTION;

        SELECT
            U.Id AS id,
            U.Id AS Id,
            U.Id AS newId,
            U.code,
            U.name,
            U.deptId,
            D.code AS deptCode,
            D.name AS deptName,
            U.IsInactive AS isInactive,
            U.IsInactive AS IsInactive
        FROM dbo.Users U
        LEFT JOIN dbo.Departments D ON D.id = U.deptId
        WHERE U.Id = @vNewId;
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

CREATE OR ALTER PROCEDURE dbo.sp_Users_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(50),
    @pDeptId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pId)
        THROW 50004, N'Không tìm thấy nhân sự.', 1;

    DECLARE @vCode VARCHAR(10) = LTRIM(RTRIM(ISNULL(@pCode, '')));
    DECLARE @vName NVARCHAR(50) = LTRIM(RTRIM(ISNULL(@pName, N'')));

    IF @vCode = '' OR @vName = N''
        THROW 50001, N'Mã và tên nhân sự không được để trống.', 1;

    IF @pDeptId IS NULL OR NOT EXISTS (SELECT 1 FROM dbo.Departments WHERE id = @pDeptId)
        THROW 50001, N'Khoa/Phòng của nhân sự không tồn tại.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Users WHERE code = @vCode AND Id <> @pId)
        THROW 50009, N'Mã nhân sự đã tồn tại.', 1;

    UPDATE dbo.Users
    SET code = @vCode,
        name = @vName,
        deptId = @pDeptId
    WHERE Id = @pId;

    SELECT
        U.Id AS id,
        U.Id AS Id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        U.IsInactive AS isInactive,
        U.IsInactive AS IsInactive
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE U.Id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pId)
        THROW 50004, N'Không tìm thấy nhân sự.', 1;

    UPDATE dbo.Users
    SET IsInactive = CASE WHEN IsInactive = 1 THEN 0 ELSE 1 END
    WHERE Id = @pId;

    SELECT
        U.Id AS id,
        U.Id AS Id,
        U.code,
        U.name,
        U.deptId,
        D.code AS deptCode,
        D.name AS deptName,
        U.IsInactive AS isInactive,
        U.IsInactive AS IsInactive
    FROM dbo.Users U
    LEFT JOIN dbo.Departments D ON D.id = U.deptId
    WHERE U.Id = @pId;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

CREATE OR ALTER PROCEDURE dbo.sp_Users_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF NOT EXISTS (SELECT 1 FROM dbo.Users WHERE Id = @pId)
        THROW 50004, N'Không tìm thấy nhân sự.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Accounts WHERE userId = @pId)
        THROW 50009, N'Không thể xóa: Nhân sự đang liên kết với tài khoản đăng nhập.', 1;

    IF EXISTS (SELECT 1 FROM dbo.Repairs WHERE userResolveId = @pId)
        THROW 50009, N'Không thể xóa: Nhân sự đang có lịch sử xử lý phiếu sửa chữa.', 1;

    IF EXISTS (SELECT 1 FROM dbo.PrinterServiceLogs WHERE technicianId = @pId)
        THROW 50009, N'Không thể xóa: Nhân sự đang có nhật ký dịch vụ máy in.', 1;

    DELETE FROM dbo.Users
    WHERE Id = @pId;
END
GO

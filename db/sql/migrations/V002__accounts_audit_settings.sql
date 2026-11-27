/*
  V002__accounts_audit_settings.sql
  Task T1.2:
  - Create Core Platform tables: dbo.Accounts, dbo.AuditLogs (with appCode DEFAULT 'itam'),
    dbo.SystemSettings (with appCode DEFAULT 'global') per DATA-SCHEMA.md 2.1 (#4, #5, #7)
  - Create UX_Accounts_UserId filtered unique index
  - Idempotently seed 8 default SystemSettings keys
  - Zero ON DELETE CASCADE
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. dbo.Accounts (DATA-SCHEMA.md 2.1 #4)
IF OBJECT_ID(N'dbo.Accounts', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Accounts (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_Accounts PRIMARY KEY,
        username VARCHAR(50) NOT NULL CONSTRAINT UQ_Accounts_Username UNIQUE,
        passwordHash VARCHAR(255) NOT NULL,
        fullName NVARCHAR(150) NOT NULL,
        role VARCHAR(20) NOT NULL
            CONSTRAINT CK_Accounts_Role CHECK (role IN ('admin', 'technician', 'viewer')),
        userId INT NULL
            CONSTRAINT FK_Accounts_Users FOREIGN KEY REFERENCES dbo.Users(Id),
        isLocked BIT NOT NULL CONSTRAINT DF_Accounts_IsLocked DEFAULT (0),
        failedLoginAttempts INT NOT NULL CONSTRAINT DF_Accounts_FailedAttempts DEFAULT (0),
        lockedUntil DATETIME NULL,
        mustChangePassword BIT NOT NULL CONSTRAINT DF_Accounts_MustChangePwd DEFAULT (1),
        passwordChangedAt DATETIME NULL,
        lastLoginAt DATETIME NULL,
        createdAt DATETIME NOT NULL CONSTRAINT DF_Accounts_CreatedAt DEFAULT (GETDATE()),
        updatedAt DATETIME NULL
    );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.Accounts')
      AND name = N'UX_Accounts_UserId'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_Accounts_UserId
        ON dbo.Accounts(userId)
        WHERE userId IS NOT NULL;
END
GO

-- 2. dbo.AuditLogs (DATA-SCHEMA.md 2.1 #5)
IF OBJECT_ID(N'dbo.AuditLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.AuditLogs (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_AuditLogs PRIMARY KEY,
        appCode VARCHAR(30) NOT NULL CONSTRAINT DF_AuditLogs_AppCode DEFAULT ('itam'),
        accountId INT NULL
            CONSTRAINT FK_AuditLogs_Accounts FOREIGN KEY REFERENCES dbo.Accounts(id),
        username VARCHAR(50) NULL,
        action VARCHAR(50) NOT NULL,
        entityType VARCHAR(50) NOT NULL,
        entityId VARCHAR(50) NULL,
        summary NVARCHAR(500) NOT NULL,
        payloadJson NVARCHAR(MAX) NULL,
        ipAddress VARCHAR(45) NULL,
        createdAt DATETIME NOT NULL CONSTRAINT DF_AuditLogs_CreatedAt DEFAULT (GETDATE())
    );
END
GO

-- 3. dbo.SystemSettings (DATA-SCHEMA.md 2.1 #7)
IF OBJECT_ID(N'dbo.SystemSettings', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SystemSettings (
        settingKey VARCHAR(100) NOT NULL CONSTRAINT PK_SystemSettings PRIMARY KEY,
        settingValue NVARCHAR(500) NULL,
        appCode VARCHAR(30) NOT NULL CONSTRAINT DF_SystemSettings_AppCode DEFAULT ('global'),
        groupName VARCHAR(50) NOT NULL,
        label NVARCHAR(200) NOT NULL,
        description NVARCHAR(300) NULL,
        valueType VARCHAR(20) NOT NULL CONSTRAINT DF_SystemSettings_ValueType DEFAULT ('string')
            CONSTRAINT CK_SystemSettings_Type CHECK (valueType IN ('string', 'int', 'bool')),
        updatedByAccountId INT NULL
            CONSTRAINT FK_SystemSettings_Accounts FOREIGN KEY REFERENCES dbo.Accounts(id),
        updatedAt DATETIME NULL
    );
END
GO

-- 4. Idempotent seed of 8 default SystemSettings keys (DATA-SCHEMA.md 2.1 #7)
MERGE dbo.SystemSettings AS tgt
USING (
    VALUES
        ('it_department_code',            'global', 'organization', 'string', N'PCNTT', N'Mã Phòng CNTT',
         N'Mã phòng Công nghệ Thông tin trong danh mục Khoa/Phòng (thay hardcode deptId = 295)'),
        ('default_director_name',         'global', 'repair_print', 'string', N'',      N'Tên Giám đốc mặc định',
         N'Tên Giám đốc mặc định hiển thị trên biểu mẫu in'),
        ('default_finance_head_name',     'global', 'repair_print', 'string', N'',      N'Tên TP.TC-KT mặc định',
         N'Tên Trưởng phòng Tài chính - Kế toán mặc định trên biểu mẫu in'),
        ('default_admin_head_name',       'global', 'repair_print', 'string', N'',      N'Tên TP.HCQT-TCCB mặc định',
         N'Tên Trưởng phòng Hành chính Quản trị - TCCB mặc định trên biểu mẫu in'),
        ('default_it_rep_name',           'itam',   'repair_print', 'string', N'',      N'Tên Đại diện Phòng CNTT mặc định',
         N'Tên Đại diện Phòng CNTT mặc định trên biểu mẫu in'),
        ('warranty_expiring_days',        'itam',   'warranty',     'int',    N'30',    N'Ngưỡng cảnh báo sắp hết bảo hành (ngày)',
         N'Số ngày trước hạn bảo hành để hiển thị cảnh báo sắp hết bảo hành'),
        ('printer_drum_warn_refills',     'itam',   'printer_ink',  'int',    N'3',     N'Ngưỡng cảnh báo thay Drum (số lần bơm mực)',
         N'Số lần bơm mực chưa thay Drum để cảnh báo kiểm tra thay Drum'),
        ('printer_cartridge_warn_refills','itam',   'printer_ink',  'int',    N'5',     N'Ngưỡng cảnh báo thay Hộp mực (số lần bơm mực)',
         N'Số lần bơm mực chưa thay hộp mực để cảnh báo kiểm tra thay hộp mực')
) AS src (settingKey, appCode, groupName, valueType, settingValue, label, description)
ON tgt.settingKey = src.settingKey
WHEN NOT MATCHED BY TARGET THEN
    INSERT (settingKey, settingValue, appCode, groupName, label, description, valueType)
    VALUES (src.settingKey, src.settingValue, src.appCode, src.groupName, src.label, src.description, src.valueType);
GO

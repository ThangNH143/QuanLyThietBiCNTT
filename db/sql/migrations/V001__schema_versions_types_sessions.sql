/*
  V001__schema_versions_types_sessions.sql
  Task T1.1:
  - Idempotent dbo.SchemaVersions (DATA-SCHEMA.md 2.1 #6)
  - Idempotent dbo.Sessions (Gap G13: move DDL out of runtime MSSQLStore)
  - Clean expired rows in dbo.Sessions (4,277 expired rows)
  - Create 3 Table-Valued Parameter (TVP) types: tt_IdList, tt_HardwareItem, tt_SupplyQty (DATA-SCHEMA.md 2.5)
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. dbo.SchemaVersions (idempotent; also bootstrapped by scripts/migrate.js)
IF OBJECT_ID(N'dbo.SchemaVersions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.SchemaVersions (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_SchemaVersions PRIMARY KEY,
        scriptName VARCHAR(200) NOT NULL CONSTRAINT UQ_SchemaVersions_Script UNIQUE,
        checksum CHAR(64) NOT NULL,
        appliedAt DATETIME NOT NULL CONSTRAINT DF_SchemaVersions_AppliedAt DEFAULT (GETDATE()),
        appliedBy NVARCHAR(128) NOT NULL CONSTRAINT DF_SchemaVersions_AppliedBy DEFAULT (SUSER_SNAME())
    );
END
GO

-- 2. dbo.Sessions (idempotent for clean restores; cleanup expired rows)
IF OBJECT_ID(N'dbo.Sessions', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.Sessions (
        sid VARCHAR(255) NOT NULL CONSTRAINT PK_Sessions PRIMARY KEY,
        sess NVARCHAR(MAX) NOT NULL,
        expire DATETIME NOT NULL
    );
END
GO

DELETE FROM dbo.Sessions
WHERE expire <= GETDATE();
GO

-- 3. Table-Valued Parameter (TVP) Types (DATA-SCHEMA.md 2.5)
IF TYPE_ID(N'dbo.tt_IdList') IS NULL
BEGIN
    CREATE TYPE dbo.tt_IdList AS TABLE (
        id INT NOT NULL PRIMARY KEY
    );
END
GO

IF TYPE_ID(N'dbo.tt_HardwareItem') IS NULL
BEGIN
    CREATE TYPE dbo.tt_HardwareItem AS TABLE (
        hardwareId INT NOT NULL PRIMARY KEY,
        qty INT NOT NULL CHECK (qty BETWEEN 1 AND 20)
    );
END
GO

IF TYPE_ID(N'dbo.tt_SupplyQty') IS NULL
BEGIN
    CREATE TYPE dbo.tt_SupplyQty AS TABLE (
        supplyId INT NOT NULL PRIMARY KEY,
        quantity INT NOT NULL CHECK (quantity > 0),
        note NVARCHAR(200) NULL
    );
END
GO

-- Ensure qltb_app has EXECUTE on the 3 TVPs (in addition to schema-level EXECUTE on dbo)
IF DATABASE_PRINCIPAL_ID(N'qltb_app') IS NOT NULL
BEGIN
    GRANT EXECUTE ON TYPE::dbo.tt_IdList TO [qltb_app];
    GRANT EXECUTE ON TYPE::dbo.tt_HardwareItem TO [qltb_app];
    GRANT EXECUTE ON TYPE::dbo.tt_SupplyQty TO [qltb_app];
END
GO

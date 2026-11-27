/*
  V006__printer_ink_tables.sql
  Task T1.6 (DATA-SCHEMA.md 2.4 #18-#24):
  Create 7 Printer & Ink Supply tables (exact DDL, zero ON DELETE CASCADE):
  18. dbo.PrinterSupplies
  19. dbo.PrinterStockReceipts (+ UX_PrinterStockReceipts_Code_Active)
  20. dbo.PrinterStockReceiptItems
  21. dbo.PrinterStockMovements
  22. dbo.PrinterProfiles
  23. dbo.PrinterServiceLogs
  24. dbo.PrinterServiceLogItems
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 18. dbo.PrinterSupplies
IF OBJECT_ID(N'dbo.PrinterSupplies', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterSupplies (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterSupplies PRIMARY KEY,
        code VARCHAR(30) NOT NULL CONSTRAINT UQ_PrinterSupplies_Code UNIQUE,
        name NVARCHAR(200) NOT NULL,
        supplyType VARCHAR(30) NOT NULL
            CONSTRAINT CK_PrinterSupplies_Type CHECK (supplyType IN ('toner', 'cartridge', 'drum', 'fuser', 'roller', 'other')),
        unit NVARCHAR(30) NOT NULL CONSTRAINT DF_PrinterSupplies_Unit DEFAULT (N'Cái'),
        compatibleModels NVARCHAR(300) NULL,
        stockQuantity INT NOT NULL CONSTRAINT DF_PrinterSupplies_Stock DEFAULT (0),
        minStockThreshold INT NOT NULL CONSTRAINT DF_PrinterSupplies_MinStock DEFAULT (2),
        note NVARCHAR(200) NULL,
        isInactive BIT NOT NULL CONSTRAINT DF_PrinterSupplies_IsInactive DEFAULT (0),
        createdAt DATETIME NOT NULL CONSTRAINT DF_PrinterSupplies_CreatedAt DEFAULT (GETDATE())
    );
END
GO

-- 19. dbo.PrinterStockReceipts + Filtered Unique Index UX_PrinterStockReceipts_Code_Active
IF OBJECT_ID(N'dbo.PrinterStockReceipts', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterStockReceipts (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterStockReceipts PRIMARY KEY,
        receiptCode VARCHAR(50) NOT NULL,
        receiptDate DATETIME NOT NULL,
        supplierOrSource NVARCHAR(200) NULL,
        note NVARCHAR(300) NULL,
        createdByAccountId INT NOT NULL
            CONSTRAINT FK_PrinterStockReceipts_CreatedBy FOREIGN KEY REFERENCES dbo.Accounts(id),
        createdAt DATETIME NOT NULL CONSTRAINT DF_PrinterStockReceipts_CreatedAt DEFAULT (GETDATE()),
        isCanceled BIT NOT NULL CONSTRAINT DF_PrinterStockReceipts_IsCanceled DEFAULT (0),
        canceledAt DATETIME NULL,
        canceledByAccountId INT NULL
            CONSTRAINT FK_PrinterStockReceipts_CanceledBy FOREIGN KEY REFERENCES dbo.Accounts(id),
        cancelReason NVARCHAR(300) NULL
    );
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.PrinterStockReceipts')
      AND name = N'UX_PrinterStockReceipts_Code_Active'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_PrinterStockReceipts_Code_Active
        ON dbo.PrinterStockReceipts(receiptCode)
        WHERE isCanceled = 0;
END
GO

-- 20. dbo.PrinterStockReceiptItems
IF OBJECT_ID(N'dbo.PrinterStockReceiptItems', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterStockReceiptItems (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterStockReceiptItems PRIMARY KEY,
        receiptId INT NOT NULL
            CONSTRAINT FK_PrinterStockReceiptItems_Receipts FOREIGN KEY REFERENCES dbo.PrinterStockReceipts(id),
        supplyId INT NOT NULL
            CONSTRAINT FK_PrinterStockReceiptItems_Supplies FOREIGN KEY REFERENCES dbo.PrinterSupplies(id),
        quantity INT NOT NULL CONSTRAINT CK_PrinterStockReceiptItems_Qty CHECK (quantity > 0),
        note NVARCHAR(200) NULL
    );
END
GO

-- 21. dbo.PrinterStockMovements
IF OBJECT_ID(N'dbo.PrinterStockMovements', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterStockMovements (
        id BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterStockMovements PRIMARY KEY,
        supplyId INT NOT NULL
            CONSTRAINT FK_PrinterStockMovements_Supplies FOREIGN KEY REFERENCES dbo.PrinterSupplies(id),
        movementType VARCHAR(30) NOT NULL
            CONSTRAINT CK_PrinterStockMovements_Type CHECK (movementType IN ('receipt', 'service_out', 'cancel_receipt', 'cancel_service', 'adjust')),
        quantityDelta INT NOT NULL,
        refType VARCHAR(30) NOT NULL
            CONSTRAINT CK_PrinterStockMovements_RefType CHECK (refType IN ('receipt', 'service_log', 'manual')),
        refId INT NULL,
        note NVARCHAR(300) NULL,
        createdByAccountId INT NOT NULL
            CONSTRAINT FK_PrinterStockMovements_Accounts FOREIGN KEY REFERENCES dbo.Accounts(id),
        createdAt DATETIME NOT NULL CONSTRAINT DF_PrinterStockMovements_CreatedAt DEFAULT (GETDATE())
    );
END
GO

-- 22. dbo.PrinterProfiles
IF OBJECT_ID(N'dbo.PrinterProfiles', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterProfiles (
        deviceId INT NOT NULL CONSTRAINT PK_PrinterProfiles PRIMARY KEY
            CONSTRAINT FK_PrinterProfiles_Devices FOREIGN KEY REFERENCES dbo.Devices(id),
        cartridgeSupplyId INT NULL
            CONSTRAINT FK_PrinterProfiles_Supplies FOREIGN KEY REFERENCES dbo.PrinterSupplies(id),
        ipAddress VARCHAR(45) NULL,
        connectionType VARCHAR(20) NOT NULL CONSTRAINT DF_PrinterProfiles_Conn DEFAULT ('LAN')
            CONSTRAINT CK_PrinterProfiles_Conn CHECK (connectionType IN ('LAN', 'USB', 'WIFI', 'SHARED')),
        refillCountSinceNewCartridge INT NOT NULL CONSTRAINT DF_PrinterProfiles_RefillCart DEFAULT (0),
        refillCountSinceNewDrum INT NOT NULL CONSTRAINT DF_PrinterProfiles_RefillDrum DEFAULT (0),
        lastRefillDate DATETIME NULL,
        lastDrumReplaceDate DATETIME NULL,
        lastCartridgeReplaceDate DATETIME NULL,
        note NVARCHAR(200) NULL,
        updatedAt DATETIME NULL
    );
END
GO

-- 23. dbo.PrinterServiceLogs
IF OBJECT_ID(N'dbo.PrinterServiceLogs', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterServiceLogs (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterServiceLogs PRIMARY KEY,
        deviceId INT NOT NULL
            CONSTRAINT FK_PrinterServiceLogs_Devices FOREIGN KEY REFERENCES dbo.Devices(id),
        deptId INT NOT NULL
            CONSTRAINT FK_PrinterServiceLogs_Departments FOREIGN KEY REFERENCES dbo.Departments(id),
        serviceDate DATETIME NOT NULL,
        actionType VARCHAR(30) NOT NULL
            CONSTRAINT CK_PrinterServiceLogs_Action CHECK (actionType IN ('refill', 'replace_cartridge', 'replace_drum', 'replace_part', 'maintenance')),
        pageCounter INT NULL,
        senderName NVARCHAR(100) NULL,
        technicianId INT NULL
            CONSTRAINT FK_PrinterServiceLogs_Users FOREIGN KEY REFERENCES dbo.Users(Id),
        note NVARCHAR(300) NULL,
        createdByAccountId INT NOT NULL
            CONSTRAINT FK_PrinterServiceLogs_CreatedBy FOREIGN KEY REFERENCES dbo.Accounts(id),
        createdAt DATETIME NOT NULL CONSTRAINT DF_PrinterServiceLogs_CreatedAt DEFAULT (GETDATE()),
        isCanceled BIT NOT NULL CONSTRAINT DF_PrinterServiceLogs_IsCanceled DEFAULT (0),
        canceledAt DATETIME NULL,
        canceledByAccountId INT NULL
            CONSTRAINT FK_PrinterServiceLogs_CanceledBy FOREIGN KEY REFERENCES dbo.Accounts(id),
        cancelReason NVARCHAR(300) NULL
    );
END
GO

-- 24. dbo.PrinterServiceLogItems
IF OBJECT_ID(N'dbo.PrinterServiceLogItems', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.PrinterServiceLogItems (
        id INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_PrinterServiceLogItems PRIMARY KEY,
        serviceLogId INT NOT NULL
            CONSTRAINT FK_PrinterServiceLogItems_Logs FOREIGN KEY REFERENCES dbo.PrinterServiceLogs(id),
        supplyId INT NOT NULL
            CONSTRAINT FK_PrinterServiceLogItems_Supplies FOREIGN KEY REFERENCES dbo.PrinterSupplies(id),
        quantity INT NOT NULL CONSTRAINT CK_PrinterServiceLogItems_Qty CHECK (quantity > 0)
    );
END
GO

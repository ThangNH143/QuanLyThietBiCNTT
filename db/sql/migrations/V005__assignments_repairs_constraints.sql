/*
  V005__assignments_repairs_constraints.sql
  Task T1.5 (DATA-SCHEMA.md 2.3 #14, #15):
  - DeviceAssignments:
    + Add rowVersion ROWVERSION NOT NULL
    + Create Filtered Unique Index UX_DeviceAssignments_ActiveDevice (deviceId) WHERE isInactive = 0 AND endDate IS NULL
  - Repairs:
    + Add rowVersion ROWVERSION NOT NULL
    + Add CHECK constraint CK_Repairs_Status ('opened', 'in-progress', 'completed', 'canceled')
    + Add Foreign Key FK_Repairs_Users (userResolveId -> dbo.Users(Id)), zero ON DELETE CASCADE
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- 1. dbo.DeviceAssignments: rowVersion + Filtered Unique Index
IF COL_LENGTH(N'dbo.DeviceAssignments', N'rowVersion') IS NULL
BEGIN
    ALTER TABLE dbo.DeviceAssignments
        ADD rowVersion ROWVERSION NOT NULL;
END
GO

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.indexes
    WHERE object_id = OBJECT_ID(N'dbo.DeviceAssignments')
      AND name = N'UX_DeviceAssignments_ActiveDevice'
)
BEGIN
    CREATE UNIQUE NONCLUSTERED INDEX UX_DeviceAssignments_ActiveDevice
        ON dbo.DeviceAssignments(deviceId)
        WHERE isInactive = 0 AND endDate IS NULL;
END
GO

-- 2. dbo.Repairs: rowVersion + CK_Repairs_Status + FK_Repairs_Users
IF COL_LENGTH(N'dbo.Repairs', N'rowVersion') IS NULL
BEGIN
    ALTER TABLE dbo.Repairs
        ADD rowVersion ROWVERSION NOT NULL;
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.check_constraints
    WHERE parent_object_id = OBJECT_ID(N'dbo.Repairs')
      AND name = N'CK_Repairs_Status'
)
BEGIN
    ALTER TABLE dbo.Repairs
        ADD CONSTRAINT CK_Repairs_Status
            CHECK (status IN ('opened', 'in-progress', 'completed', 'canceled'));
END
GO

IF NOT EXISTS (
    SELECT 1 FROM sys.foreign_keys
    WHERE parent_object_id = OBJECT_ID(N'dbo.Repairs')
      AND name = N'FK_Repairs_Users'
)
BEGIN
    ALTER TABLE dbo.Repairs
        ADD CONSTRAINT FK_Repairs_Users
            FOREIGN KEY (userResolveId) REFERENCES dbo.Users(Id);
END
GO

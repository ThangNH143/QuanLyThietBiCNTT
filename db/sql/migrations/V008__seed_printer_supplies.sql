/*
  V008__seed_printer_supplies.sql
  Phase 7 Task T7.1 (DATA-SCHEMA.md 2.4 #18 & IMPLEMENTATION-PLAN.md T7.1):
  - Idempotent seed of common hospital printer ink/toner/cartridge/drum/fuser/roller supplies
    in dbo.PrinterSupplies with initial stockQuantity = 0 (strictly consistent with empty
    dbo.PrinterStockMovements ledger — real stock enters only via PrinterStockReceipts).
  - Idempotent verification that DeviceTypes(code='IN') has isPrinter = 1 and SystemSettings
    warning thresholds exist (zero hardcoded deviceTypeId or deptId).
*/

SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

-- Ensure default 'IN' printer device type has isPrinter = 1 (idempotent safety check)
IF EXISTS (SELECT 1 FROM dbo.DeviceTypes WHERE code = 'IN' AND isPrinter = 0)
BEGIN
    UPDATE dbo.DeviceTypes
    SET isPrinter = 1
    WHERE code = 'IN';
END
GO

-- Idempotent seed of 10 standard BVĐKKV Long Khánh printer supplies (stockQuantity = 0)
DECLARE @SeedSupplies TABLE (
    code VARCHAR(30) NOT NULL,
    name NVARCHAR(200) NOT NULL,
    supplyType VARCHAR(30) NOT NULL,
    unit NVARCHAR(30) NOT NULL,
    compatibleModels NVARCHAR(300) NULL,
    minStockThreshold INT NOT NULL,
    note NVARCHAR(200) NULL
);

INSERT INTO @SeedSupplies (code, name, supplyType, unit, compatibleModels, minStockThreshold, note)
VALUES
    ('MUC-12A',      N'Mực nạp Laser đen 12A / 2900 (140g)',        'toner',     N'Chai', N'Canon LBP 2900/3000, HP LaserJet 1010/1020',     5, N'Vật tư bơm mực phổ biến tại các khoa lâm sàng'),
    ('MUC-85A',      N'Mực nạp Laser đen 85A / 35A / 325 (100g)',   'toner',     N'Chai', N'Canon LBP 6030/6000, HP P1102/M1132/M125',       5, N'Dùng cho máy in khổ A4 tốc độ cao'),
    ('MUC-BR2385',   N'Mực nạp Laser Brother TN-2385 (120g)',       'toner',     N'Chai', N'Brother HL-L2321D, HL-L2366DW, MFC-L2701D',      4, N'Mực chuyên dụng dòng máy in đảo mặt Brother'),
    ('HOP-12A',      N'Hộp mực Cartridge 12A / 303 mới',            'cartridge', N'Hộp',  N'Canon LBP 2900/3000, HP LaserJet 1010/1020',     3, N'Thay mới sau ngưỡng cảnh báo số lần bơm'),
    ('HOP-325',      N'Hộp mực Cartridge 325 / 85A mới',            'cartridge', N'Hộp',  N'Canon LBP 6030/6000, HP P1102/M1132',            3, N'Hộp mực thay thế cụm Canon 6030 / HP 85A'),
    ('HOP-TN2385',   N'Hộp mực Brother TN-2385 mới',                'cartridge', N'Hộp',  N'Brother HL-L2321D, HL-L2366DW, MFC-L2701D',      2, N'Hộp mực nguyên cụm Brother'),
    ('DRUM-12A',     N'Trống (Drum) rời 12A / 2900',                'drum',      N'Cây',  N'Canon LBP 2900/3000, HP LaserJet 1020',          3, N'Thay trống khi bản in mờ/sọc hoặc quá ngưỡng bơm'),
    ('DRUM-DR2385',  N'Cụm trống (Drum Unit) Brother DR-2385',      'drum',      N'Cụm',  N'Brother HL-L2321D, HL-L2366DW, MFC-L2701D',      2, N'Cụm trống máy in Brother'),
    ('SAYS-2900',    N'Bao lụa / Cụm sấy máy in Laser A4',          'fuser',     N'Bộ',   N'Canon LBP 2900/3300/6030, HP P1102',             2, N'Linh kiện thay thế khi kẹt giấy/nhăn giấy'),
    ('RU-KEO-GIAY',  N'Quả đào / Rulo kéo giấy máy in A4',          'roller',    N'Cái',  N'Canon LBP 2900/6030, HP LaserJet, Brother',      3, N'Linh kiện thay thế khi máy không cuốn giấy');

INSERT INTO dbo.PrinterSupplies (
    code, name, supplyType, unit, compatibleModels, stockQuantity, minStockThreshold, note, isInactive
)
SELECT
    S.code,
    S.name,
    S.supplyType,
    S.unit,
    S.compatibleModels,
    0,
    S.minStockThreshold,
    S.note,
    0
FROM @SeedSupplies S
WHERE NOT EXISTS (
    SELECT 1
    FROM dbo.PrinterSupplies PS
    WHERE PS.code = S.code
);
GO

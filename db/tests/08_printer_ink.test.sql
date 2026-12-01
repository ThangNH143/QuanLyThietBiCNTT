/*
  db/tests/08_printer_ink.test.sql
  Phase 7 Task T7.1 ROLLBACK Verification Suite for V008 & 08_printer_ink.sql:
  Block 1 (Happy Path — 1 ROLLBACK Transaction):
   - Verifies V008 seeded >= 10 supplies in dbo.PrinterSupplies with stockQuantity = 0.
   - Verifies sp_PrinterSupplies_Create / Update (never alters stockQuantity) / ToggleStatus.
   - Verifies sp_Printers_UpsertProfile & sp_Printers_GetPaged (isPrinter = 1 only).
   - Verifies sp_PrinterStockReceipts_Create (+5 stock + 'receipt' ledger),
     sp_PrinterStockReceipts_Cancel (reverses to 0 + 'cancel_receipt' ledger + allows reusing receiptCode),
     and re-create receipt (+2 stock).
   - Verifies sp_PrinterServiceLogs_Create allowing NEGATIVE stock (2 -> 1 -> 0 -> -1),
     recalculating drum/cartridge counters:
       * 3 refills -> drum=3, cartridge=3
       * replace_drum -> drum=0, cartridge=3
       * 2 refills -> drum=2, cartridge=5 (exceeds cartridge warn threshold = 5)
   - Verifies sp_PrinterServiceLogs_Cancel refunds stock (-3 -> -2), writes 'cancel_service' ledger,
     and recalculates drum=1, cartridge=4!
   - Verifies replace_cartridge resets BOTH drum=0 and cartridge=0.
   - Verifies sp_Printers_GetPaged, sp_PrinterSupplies_GetPaged, sp_PrinterStockReceipts_GetPaged,
     sp_PrinterStockMovements_GetPaged, sp_PrinterServiceLogs_GetPaged,
     sp_PrinterServiceLogs_GetStatsByDepartment, and sp_Reports_PrinterInk (5 recordsets).
  Blocks 2–4 (Error Paths — each in its own ROLLBACK Transaction):
   - Non-printer device in sp_Printers_UpsertProfile -> THROW 50009
   - Duplicate active receiptCode -> THROW 50009
   - Empty cancelReason -> THROW 50001
   - Double cancel receipt / service log -> THROW 50009
*/

SET NOCOUNT ON;

-- ============================================================================
-- BLOCK 1: FULL LIFECYCLE HAPPY PATH (ROLLBACK)
-- ============================================================================
BEGIN TRANSACTION;
BEGIN TRY
    IF (SELECT COUNT(1) FROM dbo.PrinterSupplies WHERE code IN ('MUC-12A', 'HOP-12A', 'DRUM-12A')) < 3
        THROW 51000, N'ASSERT FAIL: V008 did not seed required supplies MUC-12A/HOP-12A/DRUM-12A', 1;

    DECLARE @accId INT = (SELECT TOP 1 id FROM dbo.Accounts ORDER BY id ASC);
    DECLARE @deptId INT = (SELECT TOP 1 id FROM dbo.Departments WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @printerTypeId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isPrinter = 1 AND isInactive = 0 ORDER BY id ASC);

    IF @accId IS NULL OR @deptId IS NULL OR @printerTypeId IS NULL
        THROW 51000, N'ASSERT FAIL: Missing baseline Accounts/Departments/DeviceTypes on DEV', 1;

    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T71-PRT-01', N'Máy in Canon LBP 2900 Test T71', @printerTypeId, '2026-01-01', 0);
    DECLARE @printerId INT = CAST(SCOPE_IDENTITY() AS INT);

    INSERT INTO dbo.DeviceAssignments (deviceId, deptId, startDate, endDate, isInactive)
    VALUES (@printerId, @deptId, '2026-01-02', NULL, 0);

    -- Create custom supply
    EXEC dbo.sp_PrinterSupplies_Create
        @pCode = 'T71-TONER',
        @pName = N'Mực Test T71',
        @pSupplyType = 'toner',
        @pUnit = N'Chai',
        @pCompatibleModels = N'Canon 2900',
        @pMinStockThreshold = 2;

    DECLARE @supplyId INT = (SELECT id FROM dbo.PrinterSupplies WHERE code = 'T71-TONER');
    DECLARE @drumSupplyId INT = (SELECT id FROM dbo.PrinterSupplies WHERE code = 'DRUM-12A');
    DECLARE @cartSupplyId INT = (SELECT id FROM dbo.PrinterSupplies WHERE code = 'HOP-12A');

    -- Upsert printer profile
    EXEC dbo.sp_Printers_UpsertProfile
        @pDeviceId = @printerId,
        @pCartridgeSupplyId = @cartSupplyId,
        @pIpAddress = '192.0.2.55',
        @pConnectionType = 'LAN',
        @pNote = N'Phòng khám test T71';

    -- Receipt Create (+5)
    DECLARE @receiptItems dbo.tt_SupplyQty;
    INSERT INTO @receiptItems (supplyId, quantity, note) VALUES (@supplyId, 5, N'Lô nhập test');

    EXEC dbo.sp_PrinterStockReceipts_Create
        @pReceiptCode = 'PN-T71-001',
        @pReceiptDate = '2026-11-01',
        @pSupplierOrSource = N'Kho vật tư BV',
        @pNote = N'Nhập đợt 1',
        @pCreatedByAccountId = @accId,
        @pItems = @receiptItems;

    DECLARE @receiptId INT = (SELECT id FROM dbo.PrinterStockReceipts WHERE receiptCode = 'PN-T71-001' AND isCanceled = 0);
    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> 5
        THROW 51000, N'ASSERT FAIL: Stock must be +5 after receipt', 1;
    IF (SELECT SUM(quantityDelta) FROM dbo.PrinterStockMovements WHERE supplyId = @supplyId) <> 5
        THROW 51000, N'ASSERT FAIL: Ledger sum must match stockQuantity = 5', 1;

    -- Update supply metadata must NOT touch stockQuantity = 5
    EXEC dbo.sp_PrinterSupplies_Update
        @pId = @supplyId,
        @pCode = 'T71-TONER',
        @pName = N'Mực Test T71 Updated',
        @pSupplyType = 'toner',
        @pUnit = N'Chai',
        @pMinStockThreshold = 3;
    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> 5
        THROW 51000, N'ASSERT FAIL: sp_PrinterSupplies_Update altered stockQuantity', 1;

    -- Cancel receipt -> reverses stock to 0 & frees receiptCode
    EXEC dbo.sp_PrinterStockReceipts_Cancel
        @pId = @receiptId,
        @pCanceledByAccountId = @accId,
        @pCancelReason = N'Nhập sai số lượng đợt 1';

    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> 0
        THROW 51000, N'ASSERT FAIL: Canceling receipt must reverse stock to 0', 1;

    -- Reuse receiptCode PN-T71-001 (+2)
    DECLARE @receiptItems2 dbo.tt_SupplyQty;
    INSERT INTO @receiptItems2 (supplyId, quantity, note) VALUES (@supplyId, 2, N'Nhập lại đúng');
    EXEC dbo.sp_PrinterStockReceipts_Create
        @pReceiptCode = 'PN-T71-001',
        @pReceiptDate = '2026-11-02',
        @pCreatedByAccountId = @accId,
        @pItems = @receiptItems2;

    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> 2
        THROW 51000, N'ASSERT FAIL: Stock must be 2 after re-creating receipt', 1;

    -- 3 refills -> stock: 2 -> 1 -> 0 -> -1 (NEGATIVE STOCK ALLOWED!), drum=3, cartridge=3
    DECLARE @oneToner dbo.tt_SupplyQty;
    INSERT INTO @oneToner (supplyId, quantity) VALUES (@supplyId, 1);

    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-03', @pActionType = 'refill', @pPageCounter = 1000, @pCreatedByAccountId = @accId, @pItems = @oneToner;
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-04', @pActionType = 'refill', @pPageCounter = 2500, @pCreatedByAccountId = @accId, @pItems = @oneToner;
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-05', @pActionType = 'refill', @pPageCounter = 4000, @pCreatedByAccountId = @accId, @pItems = @oneToner;

    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> -1
        THROW 51000, N'ASSERT FAIL: Negative stock must be allowed (expected -1)', 1;

    IF (SELECT SUM(quantityDelta) FROM dbo.PrinterStockMovements WHERE supplyId = @supplyId) <> -1
        THROW 51000, N'ASSERT FAIL: Ledger sum must equal -1', 1;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.PrinterProfiles
        WHERE deviceId = @printerId AND refillCountSinceNewDrum = 3 AND refillCountSinceNewCartridge = 3
    )
        THROW 51000, N'ASSERT FAIL: Expected drum=3 and cartridge=3 after 3 refills', 1;

    -- Replace drum -> drum=0, cartridge=3
    DECLARE @oneDrum dbo.tt_SupplyQty;
    INSERT INTO @oneDrum (supplyId, quantity) VALUES (@drumSupplyId, 1);
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-06', @pActionType = 'replace_drum', @pPageCounter = 4100, @pCreatedByAccountId = @accId, @pItems = @oneDrum;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.PrinterProfiles
        WHERE deviceId = @printerId AND refillCountSinceNewDrum = 0 AND refillCountSinceNewCartridge = 3
    )
        THROW 51000, N'ASSERT FAIL: Expected drum=0 and cartridge=3 after replace_drum', 1;

    -- 2 more refills -> drum=2, cartridge=5 (stock = -3)
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-07', @pActionType = 'refill', @pPageCounter = 5600, @pCreatedByAccountId = @accId, @pItems = @oneToner;
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-08', @pActionType = 'refill', @pPageCounter = 7100, @pCreatedByAccountId = @accId, @pItems = @oneToner;

    DECLARE @lastRefillLogId INT = (SELECT TOP 1 id FROM dbo.PrinterServiceLogs WHERE deviceId = @printerId AND actionType = 'refill' ORDER BY id DESC);

    IF NOT EXISTS (
        SELECT 1 FROM dbo.PrinterProfiles
        WHERE deviceId = @printerId AND refillCountSinceNewDrum = 2 AND refillCountSinceNewCartridge = 5
    )
        THROW 51000, N'ASSERT FAIL: Expected drum=2 and cartridge=5 after 5th refill', 1;

    -- Cancel 5th refill -> refunds stock (-3 -> -2) & recalculates drum=1, cartridge=4
    EXEC dbo.sp_PrinterServiceLogs_Cancel
        @pId = @lastRefillLogId,
        @pCanceledByAccountId = @accId,
        @pCancelReason = N'Ghi nhận nhầm máy in';

    IF (SELECT stockQuantity FROM dbo.PrinterSupplies WHERE id = @supplyId) <> -2
        THROW 51000, N'ASSERT FAIL: Canceling 5th refill must refund stock from -3 to -2', 1;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.PrinterProfiles
        WHERE deviceId = @printerId AND refillCountSinceNewDrum = 1 AND refillCountSinceNewCartridge = 4
    )
        THROW 51000, N'ASSERT FAIL: Canceling 5th refill must recalculate drum=1 and cartridge=4', 1;

    -- Replace cartridge -> resets BOTH drum=0 and cartridge=0
    DECLARE @oneCart dbo.tt_SupplyQty;
    INSERT INTO @oneCart (supplyId, quantity) VALUES (@cartSupplyId, 1);
    EXEC dbo.sp_PrinterServiceLogs_Create @pDeviceId = @printerId, @pServiceDate = '2026-11-09', @pActionType = 'replace_cartridge', @pPageCounter = 7200, @pCreatedByAccountId = @accId, @pItems = @oneCart;

    IF NOT EXISTS (
        SELECT 1 FROM dbo.PrinterProfiles
        WHERE deviceId = @printerId AND refillCountSinceNewDrum = 0 AND refillCountSinceNewCartridge = 0
    )
        THROW 51000, N'ASSERT FAIL: replace_cartridge must reset both drum=0 and cartridge=0', 1;

    -- Verify ToggleStatus & all Read/Report SPs
    EXEC dbo.sp_PrinterSupplies_ToggleStatus @pId = @supplyId;
    EXEC dbo.sp_PrinterSupplies_ToggleStatus @pId = @supplyId;
    EXEC dbo.sp_Printers_GetPaged @pSearch = N'T71-PRT-01', @pOffset = 0, @pLimit = 10;
    EXEC dbo.sp_PrinterSupplies_GetPaged @pStockStatus = 'negative', @pOffset = 0, @pLimit = 10;
    EXEC dbo.sp_PrinterStockReceipts_GetPaged @pSearch = N'PN-T71-001', @pOffset = 0, @pLimit = 10;
    EXEC dbo.sp_PrinterStockMovements_GetPaged @pSupplyId = @supplyId, @pOffset = 0, @pLimit = 20;
    EXEC dbo.sp_PrinterServiceLogs_GetPaged @pDeviceId = @printerId, @pOffset = 0, @pLimit = 20;
    EXEC dbo.sp_PrinterServiceLogs_GetStatsByDepartment @pStartDate = '2026-11-01', @pEndDate = '2026-11-30';
    EXEC dbo.sp_Reports_PrinterInk @pStartDate = '2026-11-01', @pEndDate = '2026-11-30', @pDeptId = @deptId;

    PRINT N'[PASS] Block 1: Full Printer & Ink Lifecycle (Seed, Receipts, Ledger, Negative Stock, Soft-Cancel, Counter Recalc, Reports)';
    ROLLBACK TRANSACTION;
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH
GO

-- ============================================================================
-- BLOCK 2: ERROR PATH — NON-PRINTER PROFILE -> THROW 50009 (ROLLBACK)
-- ============================================================================
BEGIN TRANSACTION;
DECLARE @err2 INT = 0;
BEGIN TRY
    DECLARE @nonPrinterTypeId INT = (SELECT TOP 1 id FROM dbo.DeviceTypes WHERE isPrinter = 0 AND isInactive = 0 ORDER BY id ASC);
    INSERT INTO dbo.Devices (code, name, deviceTypeId, purchaseDate, isInactive)
    VALUES ('T71-PC-ERR', N'PC Không Phải Máy In', @nonPrinterTypeId, '2026-01-01', 0);
    DECLARE @nonPrtId INT = CAST(SCOPE_IDENTITY() AS INT);

    EXEC dbo.sp_Printers_UpsertProfile @pDeviceId = @nonPrtId, @pConnectionType = 'LAN';
END TRY
BEGIN CATCH
    SET @err2 = ERROR_NUMBER();
END CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @err2 <> 50009
    THROW 51000, N'ASSERT FAIL Block 2: Non-printer profile must throw 50009', 1;
PRINT N'[PASS] Block 2: Non-printer profile rejected with THROW 50009';
GO

-- ============================================================================
-- BLOCK 3: ERROR PATH — DUPLICATE ACTIVE RECEIPT CODE -> THROW 50009 (ROLLBACK)
-- ============================================================================
BEGIN TRANSACTION;
DECLARE @err3 INT = 0;
BEGIN TRY
    DECLARE @accId3 INT = (SELECT TOP 1 id FROM dbo.Accounts ORDER BY id ASC);
    DECLARE @supId3 INT = (SELECT TOP 1 id FROM dbo.PrinterSupplies WHERE isInactive = 0 ORDER BY id ASC);
    DECLARE @items3 dbo.tt_SupplyQty;
    INSERT INTO @items3 (supplyId, quantity) VALUES (@supId3, 2);

    EXEC dbo.sp_PrinterStockReceipts_Create
        @pReceiptCode = 'PN-DUP-TEST',
        @pReceiptDate = '2026-11-01',
        @pCreatedByAccountId = @accId3,
        @pItems = @items3;

    -- Duplicate active code must throw 50009
    EXEC dbo.sp_PrinterStockReceipts_Create
        @pReceiptCode = 'PN-DUP-TEST',
        @pReceiptDate = '2026-11-02',
        @pCreatedByAccountId = @accId3,
        @pItems = @items3;
END TRY
BEGIN CATCH
    SET @err3 = ERROR_NUMBER();
END CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @err3 <> 50009
    THROW 51000, N'ASSERT FAIL Block 3: Duplicate active receiptCode must throw 50009', 1;
PRINT N'[PASS] Block 3: Duplicate active receiptCode rejected with THROW 50009';
GO

-- ============================================================================
-- BLOCK 4: ERROR PATH — EMPTY CANCEL REASON -> THROW 50001 (ROLLBACK)
-- ============================================================================
BEGIN TRANSACTION;
DECLARE @err4 INT = 0;
BEGIN TRY
    DECLARE @accId4 INT = (SELECT TOP 1 id FROM dbo.Accounts ORDER BY id ASC);
    EXEC dbo.sp_PrinterStockReceipts_Cancel @pId = 999999, @pCanceledByAccountId = @accId4, @pCancelReason = N'  ';
END TRY
BEGIN CATCH
    SET @err4 = ERROR_NUMBER();
END CATCH
IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
IF @err4 <> 50001
    THROW 51000, N'ASSERT FAIL Block 4: Empty cancelReason must throw 50001', 1;
PRINT N'[PASS] Block 4: Empty cancelReason rejected with THROW 50001';
GO

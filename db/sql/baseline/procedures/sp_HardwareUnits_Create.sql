CREATE PROCEDURE sp_HardwareUnits_Create
    @pCode VARCHAR(10),
    @pSerialNumber VARCHAR(100),
    @pHardwareId INT,
    @pPurchaseDate DATETIME,
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    -- Kiểm tra khóa ngoại tại tầng SP (HardwareId)
    IF NOT EXISTS (SELECT 1 FROM Hardwares WHERE id = @pHardwareId)
        THROW 50000, N'Lỗi: Phần cứng không tồn tại.', 1;

    INSERT INTO HardwareUnits(code, serialNumber, hardwareId, purchaseDate, note, isInactive)
    VALUES (@pCode, @pSerialNumber, @pHardwareId, @pPurchaseDate, @pNote, 0);
END

CREATE PROCEDURE [dbo].[sp_HardwareUnits_Update]
    @pId INT,
    @pCode VARCHAR(30),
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

    UPDATE HardwareUnits SET
        code = @pCode,
        serialNumber = @pSerialNumber,
        hardwareId = @pHardwareId,
        purchaseDate = @pPurchaseDate,
        note = @pNote
    WHERE id = @pId;
END

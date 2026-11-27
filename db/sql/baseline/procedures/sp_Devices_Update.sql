CREATE PROCEDURE sp_Devices_Update
    @pId INT,
    @pCode VARCHAR(50),
    @pName NVARCHAR(100),
    @pDeviceTypeId INT,
    @pPurchaseDate DATE,
    @pNote NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Devices SET 
        code = @pCode, 
        name = @pName, 
        deviceTypeId = @pDeviceTypeId,
        purchaseDate = @pPurchaseDate, 
        note = @pNote 
    WHERE id = @pId;
END

CREATE PROCEDURE sp_Devices_Create
    @pCode VARCHAR(50),
    @pName NVARCHAR(100),
    @pDeviceTypeId INT,
    @pPurchaseDate DATE,
    @pNote NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO Devices (code, name, deviceTypeId, purchaseDate, note, isInactive)
    VALUES (@pCode, @pName, @pDeviceTypeId, @pPurchaseDate, @pNote, 0);
    SELECT SCOPE_IDENTITY() AS newId;
END

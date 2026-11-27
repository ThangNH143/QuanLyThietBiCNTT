CREATE PROCEDURE sp_Repairs_GetById
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT R.*, D.code AS deviceCode, D.name AS deviceName
    FROM Repairs R
    JOIN Devices D ON D.id = R.deviceId
    WHERE R.id = @pId;
END

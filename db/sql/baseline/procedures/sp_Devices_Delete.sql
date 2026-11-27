CREATE PROCEDURE sp_Devices_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM Devices WHERE id = @pId;
END

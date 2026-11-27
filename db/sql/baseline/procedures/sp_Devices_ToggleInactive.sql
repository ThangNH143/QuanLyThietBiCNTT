CREATE PROCEDURE sp_Devices_ToggleInactive
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Devices SET isInactive = IIF(isInactive = 0, 1, 0) WHERE id = @pId;
END

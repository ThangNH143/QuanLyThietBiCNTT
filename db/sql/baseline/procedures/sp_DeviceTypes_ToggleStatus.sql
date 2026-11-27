CREATE PROCEDURE sp_DeviceTypes_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE DeviceTypes 
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END 
    WHERE id = @pId;
END

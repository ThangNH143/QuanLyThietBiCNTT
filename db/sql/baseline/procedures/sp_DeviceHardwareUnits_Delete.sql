CREATE PROCEDURE sp_DeviceHardwareUnits_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM DeviceHardwareUnits 
    WHERE id = @pId;
END

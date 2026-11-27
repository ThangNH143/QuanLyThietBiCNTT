Create PROCEDURE [dbo].[sp_DeviceHardwareUnits_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM DeviceHardwareUnits 
    WHERE id = @pId;
END

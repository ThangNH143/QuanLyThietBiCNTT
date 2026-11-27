CREATE PROCEDURE sp_DeviceHardwareUnits_Update
    @pId INT,
    @pType NVARCHAR(50),
    @pName NVARCHAR(100),
    @pSpec NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE DeviceHardwareUnits 
    SET 
        type = @pType, 
        name = @pName, 
        spec = @pSpec
    WHERE id = @pId;
END

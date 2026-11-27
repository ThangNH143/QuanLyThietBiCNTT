CREATE PROCEDURE sp_DeviceHardwareUnits_Create
    @pDeviceId INT,
    @pType NVARCHAR(50),
    @pName NVARCHAR(100),
    @pSpec NVARCHAR(MAX)
AS
BEGIN
    SET NOCOUNT ON;
    
    INSERT INTO DeviceHardwareUnits(deviceId, type, name, spec, isInactive) 
    VALUES (@pDeviceId, @pType, @pName, @pSpec, 0);

    SELECT SCOPE_IDENTITY() AS newId;
END

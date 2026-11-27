CREATE PROCEDURE sp_DeviceHardwareUnits_Detach
    @pDeviceId INT,
    @pHardwareUnitId INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM Devices_HardwareUnits
    WHERE deviceId = @pDeviceId AND hardwareUnitId = @pHardwareUnitId;
END

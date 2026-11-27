CREATE PROCEDURE sp_Devices_HardwareUnits_Detach
    @pDeviceId INT,
    @pHardwareUnitId INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM Devices_HardwareUnits
    WHERE deviceId = @pDeviceId AND hardwareUnitId = @pHardwareUnitId;
END

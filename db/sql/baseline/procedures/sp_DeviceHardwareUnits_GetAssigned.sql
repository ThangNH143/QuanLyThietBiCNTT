CREATE PROCEDURE sp_DeviceHardwareUnits_GetAssigned
    @pDeviceId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        HU.id, 
        H.name AS hardwareName, 
        HU.serialNumber
    FROM Devices_HardwareUnits DH
    JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId AND DH.isInactive = 0;
END

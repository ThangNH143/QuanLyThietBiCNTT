CREATE PROCEDURE sp_Repairs_GetHardwareUnitsForCreate
    @pDeviceId INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT HU.id, HU.code, HU.serialNumber, H.name AS hardwareName
    FROM Devices_HardwareUnits DH
    JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId AND DH.isInactive = 0
        AND HU.id NOT IN (
            SELECT hardwareUnitId FROM Repairs
            WHERE status IN ('opened', 'in-progress') AND hardwareUnitId IS NOT NULL
        )
    ORDER BY HU.id DESC;
END

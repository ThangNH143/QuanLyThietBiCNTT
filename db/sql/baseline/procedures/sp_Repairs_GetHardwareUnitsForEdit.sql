CREATE PROCEDURE sp_Repairs_GetHardwareUnitsForEdit
    @pDeviceId INT,
    @pCurrentRepairId INT
AS
BEGIN
    SET NOCOUNT ON;
    SELECT HU.id, HU.code, HU.serialNumber, H.name AS hardwareName,
        -- isLocked = 1 nếu có phiếu sửa chữa MỞ khác phiếu hiện tại đang khóa linh kiện này
        CASE
            WHEN EXISTS (
                SELECT 1 FROM Repairs R
                WHERE R.hardwareUnitId = HU.id AND R.status IN ('opened', 'in-progress') AND R.id != @pCurrentRepairId
            )
            THEN 1 ELSE 0
        END AS isLocked
    FROM Devices_HardwareUnits DH
    JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE DH.deviceId = @pDeviceId AND DH.isInactive = 0
    ORDER BY HU.id DESC;
END

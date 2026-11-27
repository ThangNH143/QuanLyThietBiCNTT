CREATE PROCEDURE sp_DeviceHardwareUnits_GetForCreate
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        HU.id, 
        H.name AS hardwareName, 
        HU.serialNumber,
        -- Kiểm tra tình trạng sửa chữa
        CASE 
            WHEN EXISTS (SELECT 1 FROM Repairs R WHERE R.hardwareUnitId = HU.id AND R.status NOT IN ('completed', 'canceled')) 
            THEN 1 ELSE 0 
        END AS isUnderRepair
    FROM HardwareUnits HU
    JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE 
        HU.isInactive = 0
        -- Loại bỏ các phần cứng đã được gán cho thiết bị khác
        AND HU.id NOT IN (
            SELECT hardwareUnitId FROM Devices_HardwareUnits WHERE isInactive = 0
        )
    ORDER BY HU.id DESC;
END

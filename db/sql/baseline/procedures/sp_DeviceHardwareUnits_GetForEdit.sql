CREATE PROCEDURE sp_DeviceHardwareUnits_GetForEdit
    @pDeviceId INT,
    @pIncludeIds VARCHAR(MAX) = NULL -- Chuỗi ID: '1,5,10'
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
        AND (
            -- Điều kiện 1: Phần cứng KHÔNG được gán cho thiết bị KHÁC (@pDeviceId)
            HU.id NOT IN (
                SELECT hardwareUnitId FROM Devices_HardwareUnits
                WHERE isInactive = 0 AND deviceId != @pDeviceId
            )
            -- Điều kiện 2: HOẶC phần cứng nằm trong danh sách các ID ĐÃ GÁN (đang được chỉnh sửa)
            OR (@pIncludeIds IS NOT NULL AND HU.id IN (SELECT value FROM STRING_SPLIT(@pIncludeIds, ',')))
        )
    ORDER BY HU.id DESC;
END

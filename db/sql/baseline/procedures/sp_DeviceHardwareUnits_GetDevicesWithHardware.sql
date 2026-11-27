CREATE PROCEDURE sp_DeviceHardwareUnits_GetDevicesWithHardware
    @pDeviceName NVARCHAR(100) = NULL,
    @pHardwareKeyword NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    
    -- Xử lý tham số LIKE
    SET @pDeviceName = ISNULL(@pDeviceName, N'%');
    SET @pHardwareKeyword = ISNULL(@pHardwareKeyword, N'%');

    SELECT
        D.id AS deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        DT.name AS deviceType,
        HU.id AS hwId,
        H.name AS hardwareName,
        HU.serialNumber,
        -- Kiểm tra tình trạng sửa chữa (chỉ xét trạng thái khác 'completed' hoặc 'canceled')
        CASE 
            WHEN EXISTS (SELECT 1 FROM Repairs R WHERE R.hardwareUnitId = HU.id AND R.status NOT IN ('completed', 'canceled')) 
            THEN 1 ELSE 0 
        END AS isUnderRepair
    FROM Devices D
    LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
    -- Chỉ JOIN với các liên kết đang HOẠT ĐỘNG
    LEFT JOIN Devices_HardwareUnits DH ON DH.deviceId = D.id AND DH.isInactive = 0
    LEFT JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    LEFT JOIN Hardwares H ON H.id = HU.hardwareId
    -- Chỉ xét các thiết bị đang hoạt động và khớp với bộ lọc
    WHERE 
        D.isInactive = 0
        AND D.name LIKE @pDeviceName
        -- Lọc theo từ khóa phần cứng: khớp tên phần cứng HOẶC Serial Number
        AND (@pHardwareKeyword = N'%' OR H.name LIKE @pHardwareKeyword OR HU.serialNumber LIKE @pHardwareKeyword)
    ORDER BY D.id, HU.id;
END

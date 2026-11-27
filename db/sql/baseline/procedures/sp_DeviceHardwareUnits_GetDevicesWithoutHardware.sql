CREATE PROCEDURE sp_DeviceHardwareUnits_GetDevicesWithoutHardware
    @pIncludeId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        D.id, 
        D.code, 
        D.name, 
        DT.name AS deviceType
    FROM Devices D
    LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE 
        D.isInactive = 0
        AND (
            (
                -- Điều kiện 1: Thiết bị CHƯA được gán phần cứng
                NOT EXISTS (
                    SELECT 1 FROM Devices_HardwareUnits DH
                    WHERE DH.deviceId = D.id AND DH.isInactive = 0
                )
                -- Điều kiện 2: Thiết bị KHÔNG đang trong quá trình sửa chữa
                AND NOT EXISTS (
                    SELECT 1 FROM Repairs R
                    WHERE R.deviceId = D.id AND R.status NOT IN ('completed', 'canceled')
                )
            )
            -- Điều kiện OR: Hoặc là ID được phép bao gồm
            OR (@pIncludeId IS NOT NULL AND D.id = @pIncludeId)
        )
    ORDER BY D.name;
END

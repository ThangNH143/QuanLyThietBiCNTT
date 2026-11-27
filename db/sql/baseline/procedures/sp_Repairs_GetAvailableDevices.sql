CREATE PROCEDURE sp_Repairs_GetAvailableDevices
AS
BEGIN
    SET NOCOUNT ON;
    SELECT D.id, D.code, D.name, DT.name AS deviceType
    FROM Devices D
    JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.isInactive = 0
    AND (
        -- Thiết bị chưa có linh kiện nào
        NOT EXISTS (
        SELECT 1
        FROM Devices_HardwareUnits DH
        WHERE DH.deviceId = D.id AND DH.isInactive = 0
        )
        -- Hoặc thiết bị có linh kiện nhưng ít nhất một linh kiện không nằm trong phiếu sửa chữa MỞ
        OR EXISTS (
        SELECT 1
        FROM Devices_HardwareUnits DH
        LEFT JOIN Repairs R ON R.hardwareUnitId = DH.hardwareUnitId AND R.status IN ('opened', 'in-progress')
        WHERE DH.deviceId = D.id AND DH.isInactive = 0
            AND R.id IS NULL
        )
    )
    ORDER BY D.name;
END

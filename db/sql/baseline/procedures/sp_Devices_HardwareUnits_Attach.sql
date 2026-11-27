CREATE PROCEDURE sp_Devices_HardwareUnits_Attach
    @pDeviceId INT,
    @pHardwareUnitId INT
AS
BEGIN
    SET NOCOUNT ON;

    -- Kiểm tra nếu liên kết chưa tồn tại trước khi INSERT
    IF NOT EXISTS (SELECT 1 FROM Devices_HardwareUnits WHERE deviceId = @pDeviceId AND hardwareUnitId = @pHardwareUnitId)
    BEGIN
        INSERT INTO Devices_HardwareUnits (deviceId, hardwareUnitId) 
        VALUES (@pDeviceId, @pHardwareUnitId);
    END
END

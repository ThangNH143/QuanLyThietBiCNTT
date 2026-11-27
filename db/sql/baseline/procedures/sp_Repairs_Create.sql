CREATE PROCEDURE sp_Repairs_Create
    @pDeviceId INT,
    @pHardwareUnitId INT = NULL,
    @pBrokenDate DATETIME,
    @pRepairDate DATETIME = NULL,
    @pStatus VARCHAR(20) = 'opened',
    @pNote NVARCHAR(200) = '',
    @pUserCreateName NVARCHAR(100) = NULL,
    @pUserResolveId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    -- Kiểm tra khóa ngoại chính
    IF NOT EXISTS (SELECT 1 FROM Devices WHERE id = @pDeviceId)
        THROW 50000, N'Lỗi: Thiết bị không tồn tại.', 1;

    IF @pHardwareUnitId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM HardwareUnits WHERE id = @pHardwareUnitId)
        THROW 50000, N'Lỗi: Đơn vị phần cứng không tồn tại.', 1;

    -- Kiểm tra trạng thái hợp lệ
    IF @pStatus NOT IN ('opened', 'in-progress', 'completed', 'canceled')
        THROW 50000, N'Lỗi: Trạng thái sửa chữa không hợp lệ.', 1;
    
    INSERT INTO Repairs(deviceId, hardwareUnitId, brokenDate, repairDate, status, note, userCreateName, userResolveId, isInactive)
    VALUES (@pDeviceId, @pHardwareUnitId, @pBrokenDate, @pRepairDate, @pStatus, @pNote, @pUserCreateName, @pUserResolveId, 0);
END

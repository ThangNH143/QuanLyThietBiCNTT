CREATE PROCEDURE sp_Repairs_Update
    @pId INT,
    @pDeviceId INT,
    @pHardwareUnitId INT = NULL,
    @pBrokenDate DATETIME,
    @pRepairDate DATETIME = NULL,
    @pStatus VARCHAR(20),
    @pNote NVARCHAR(200) = '',
    @pUserCreateName NVARCHAR(100) = NULL,
    @pUserResolveId INT = NULL
AS
BEGIN
    SET NOCOUNT ON;
    
    IF NOT EXISTS (SELECT 1 FROM Repairs WHERE id = @pId)
        THROW 50000, N'Lỗi: Phiếu sửa chữa không tồn tại.', 1;

    -- Kiểm tra khóa ngoại chính
    IF NOT EXISTS (SELECT 1 FROM Devices WHERE id = @pDeviceId)
        THROW 50000, N'Lỗi: Thiết bị không tồn tại.', 1;

    IF @pHardwareUnitId IS NOT NULL AND NOT EXISTS (SELECT 1 FROM HardwareUnits WHERE id = @pHardwareUnitId)
        THROW 50000, N'Lỗi: Đơn vị phần cứng không tồn tại.', 1;
        
    -- Kiểm tra trạng thái hợp lệ
    IF @pStatus NOT IN ('opened', 'in-progress', 'completed', 'canceled')
        THROW 50000, N'Lỗi: Trạng thái sửa chữa không hợp lệ.', 1;

    UPDATE Repairs
    SET deviceId = @pDeviceId,
        hardwareUnitId = @pHardwareUnitId,
        brokenDate = @pBrokenDate,
        repairDate = @pRepairDate,
        status = @pStatus,
        note = @pNote,
        userCreateName = @pUserCreateName,
        userResolveId = @pUserResolveId
    WHERE id = @pId;
END

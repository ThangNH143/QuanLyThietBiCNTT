CREATE PROCEDURE sp_HardwareUnits_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    IF EXISTS (SELECT 1 FROM Devices_HardwareUnits WHERE hardwareUnitId = @pId)
        THROW 50000, N'Không thể xóa: Đơn vị phần cứng đang được gán cho thiết bị.', 1;
        
    IF EXISTS (SELECT 1 FROM Repairs WHERE hardwareUnitId = @pId)
        THROW 50000, N'Không thể xóa: Đơn vị phần cứng đang có phiếu sửa chữa liên kết.', 1;
        
    DELETE FROM HardwareUnits WHERE id = @pId;
END

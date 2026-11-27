CREATE PROCEDURE sp_DeviceTypes_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    IF EXISTS (SELECT 1 FROM Devices WHERE deviceTypeId = @pId)
        THROW 50000, N'Không thể xóa: Loại thiết bị đang được sử dụng bởi các thiết bị.', 1;
        
    DELETE FROM DeviceTypes WHERE id = @pId;
END

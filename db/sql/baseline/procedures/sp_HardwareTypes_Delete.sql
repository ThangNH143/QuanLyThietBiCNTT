CREATE PROCEDURE sp_HardwareTypes_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    IF EXISTS (SELECT 1 FROM Hardwares WHERE hardwareTypeId = @pId)
        THROW 50000, N'Không thể xóa: Loại phần cứng đang được sử dụng bởi các phần cứng.', 1;
        
    DELETE FROM HardwareTypes WHERE id = @pId;
END

CREATE PROCEDURE sp_Hardwares_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    IF EXISTS (SELECT 1 FROM HardwareUnits WHERE hardwareId = @pId)
        THROW 50000, N'Không thể xóa: Phần cứng đang được sử dụng trong HardwareUnits.', 1;
        
    DELETE FROM Hardwares WHERE id = @pId;
END

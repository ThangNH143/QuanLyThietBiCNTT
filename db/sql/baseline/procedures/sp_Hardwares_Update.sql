CREATE PROCEDURE sp_Hardwares_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pHardwareTypeId INT,
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    -- Kiểm tra khóa ngoại tại tầng SP (HardwareTypeId)
    IF NOT EXISTS (SELECT 1 FROM HardwareTypes WHERE id = @pHardwareTypeId)
        THROW 50000, N'Lỗi: Loại phần cứng không tồn tại.', 1;

    UPDATE Hardwares 
    SET code = @pCode, 
        name = @pName, 
        hardwareTypeId = @pHardwareTypeId, 
        note = @pNote
    WHERE id = @pId;
END

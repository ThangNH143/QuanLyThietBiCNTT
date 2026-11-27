CREATE PROCEDURE sp_Hardwares_Create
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

    INSERT INTO Hardwares(code, name, hardwareTypeId, note, isInactive) 
    VALUES (@pCode, @pName, @pHardwareTypeId, @pNote, 0);
END

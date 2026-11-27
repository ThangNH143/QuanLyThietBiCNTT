create PROCEDURE [dbo].[sp_HardwareTypes_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    -- Giả định rằng logic kiểm tra khóa ngoại (canDeleteRecord) được xử lý ở tầng Service (Node.js)
    DELETE FROM HardwareTypes WHERE id = @pId;
END

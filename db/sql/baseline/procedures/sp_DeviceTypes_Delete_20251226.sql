create PROCEDURE [dbo].[sp_DeviceTypes_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    -- Giả định rằng logic kiểm tra khóa ngoại (canDeleteRecord) được xử lý ở tầng Service (Node.js)
    DELETE FROM DeviceTypes WHERE id = @pId;
END

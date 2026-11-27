Create PROCEDURE [dbo].[sp_Devices_Delete@20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM Devices WHERE id = @pId;
END

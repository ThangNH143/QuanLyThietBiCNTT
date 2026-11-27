create PROCEDURE [dbo].[sp_Repairs_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    DELETE FROM Repairs WHERE id = @pId;
END

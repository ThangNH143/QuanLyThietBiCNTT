Create PROCEDURE [dbo].[sp_Departments_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;

    DELETE FROM Departments 
    WHERE id = @pId;
END

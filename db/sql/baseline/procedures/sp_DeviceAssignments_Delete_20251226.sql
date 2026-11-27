Create PROCEDURE [dbo].[sp_DeviceAssignments_Delete_20251226]
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    DELETE FROM DeviceAssignments 
    WHERE id = @pId;
END

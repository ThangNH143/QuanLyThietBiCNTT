CREATE PROCEDURE sp_DeviceAssignments_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    DELETE FROM DeviceAssignments 
    WHERE id = @pId;
END

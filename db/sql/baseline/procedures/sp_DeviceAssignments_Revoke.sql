CREATE PROCEDURE sp_DeviceAssignments_Revoke
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    UPDATE DeviceAssignments
    SET endDate = GETDATE(), 
        isInactive = 1
    WHERE id = @pId;
END

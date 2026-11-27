CREATE PROCEDURE sp_DeviceAssignments_Create
    @pDeviceId INT,
    @pDeptId INT,
    @pStartDate DATETIME,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    
    INSERT INTO DeviceAssignments(deviceId, deptId, startDate, isInactive, note)
    VALUES (@pDeviceId, @pDeptId, @pStartDate, 0, @pNote);
    
    SELECT SCOPE_IDENTITY() AS newId;
END

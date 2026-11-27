CREATE PROCEDURE sp_DeviceTypes_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE DeviceTypes 
    SET code = @pCode, 
        name = @pName, 
        note = @pNote
    WHERE id = @pId;
END

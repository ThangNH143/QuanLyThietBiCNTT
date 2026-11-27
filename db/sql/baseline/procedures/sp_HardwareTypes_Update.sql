CREATE PROCEDURE sp_HardwareTypes_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE HardwareTypes 
    SET code = @pCode, 
        name = @pName, 
        note = @pNote
    WHERE id = @pId;
END

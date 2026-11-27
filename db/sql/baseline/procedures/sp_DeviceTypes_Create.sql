CREATE PROCEDURE sp_DeviceTypes_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO DeviceTypes(code, name, note, isInactive) 
    VALUES (@pCode, @pName, @pNote, 0);
END

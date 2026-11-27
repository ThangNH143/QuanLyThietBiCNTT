CREATE PROCEDURE sp_Departments_Create
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    INSERT INTO Departments(code, name, note, isInactive) 
    VALUES (@pCode, @pName, @pNote, 0);
END

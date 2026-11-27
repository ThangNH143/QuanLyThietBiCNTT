CREATE PROCEDURE sp_Departments_ToggleStatus
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    UPDATE Departments 
    SET isInactive = CASE WHEN isInactive = 1 THEN 0 ELSE 1 END 
    WHERE id = @pId;
END

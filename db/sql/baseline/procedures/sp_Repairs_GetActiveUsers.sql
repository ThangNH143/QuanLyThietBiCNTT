CREATE PROCEDURE sp_Repairs_GetActiveUsers
AS
BEGIN
    SET NOCOUNT ON;
    SELECT U.id, U.code, U.name, DP.name AS deptName
    FROM Users U
    LEFT JOIN Departments DP ON DP.id = U.deptId
    WHERE U.isInactive = 0
    ORDER BY U.name;
END

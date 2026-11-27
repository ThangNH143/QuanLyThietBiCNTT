CREATE PROCEDURE dbo.sp_RepairReportDetails_GetSurveyUsers
    @pDeptId INT = 295
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        id,
        code,
        name,
        deptId
    FROM dbo.Users
    WHERE deptId = @pDeptId
      AND (isInactive IS NULL OR isInactive = 0)
    ORDER BY name;
END;

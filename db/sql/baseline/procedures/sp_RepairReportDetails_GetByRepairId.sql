CREATE PROCEDURE dbo.sp_RepairReportDetails_GetByRepairId
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        id,
        repairId,

        deviceUseDate,

        damageDescription,

        surveyResult,
        surveyPerson1Name,
        surveyPerson1Date,
        surveyPerson2Name,
        surveyPerson2Date,
        surveyPerson3Name,
        surveyPerson3Date,

        repairMethod,
        expectedRepairHours,
        expectedStartTime,
        expectedEndTime,
        estimatedCost,

        actualRepairHours,
        actualStartTime,
        actualEndTime,

        repairResult,
        repairResultOther,
        repairContent,

        operationStatus,
        acceptanceResult,
        acceptanceNote,

        departmentRepresentativeName,
        financeDeptHeadName,
        adminDeptHeadName,
        directorName,
        repairTechnicianName,
        itRepresentativeName,

        createdAt,
        updatedAt
    FROM dbo.RepairReportDetails
    WHERE repairId = @pRepairId;
END;

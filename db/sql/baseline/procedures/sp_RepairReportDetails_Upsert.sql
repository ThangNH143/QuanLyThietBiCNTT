CREATE   PROCEDURE dbo.sp_RepairReportDetails_Upsert
    @pRepairId INT,

    @pDeviceUseDate DATE = NULL,

    @pDamageDescription NVARCHAR(1000) = NULL,

    @pSurveyResult NVARCHAR(1000) = NULL,

    @pSurveyPerson1Name NVARCHAR(100) = NULL,
    @pSurveyPerson1Date DATE = NULL,

    @pSurveyPerson2Name NVARCHAR(100) = NULL,
    @pSurveyPerson2Date DATE = NULL,

    @pSurveyPerson3Name NVARCHAR(100) = NULL,
    @pSurveyPerson3Date DATE = NULL,

    @pRepairMethod NVARCHAR(20) = NULL,

    @pExpectedRepairHours DECIMAL(10,2) = NULL,
    @pExpectedStartTime NVARCHAR(50) = NULL,
    @pExpectedEndTime NVARCHAR(50) = NULL,

    @pEstimatedCost DECIMAL(18,0) = NULL,

    @pActualRepairHours DECIMAL(10,2) = NULL,
    @pActualStartTime NVARCHAR(50) = NULL,
    @pActualEndTime NVARCHAR(50) = NULL,

    @pRepairResult NVARCHAR(20) = NULL,
    @pRepairResultOther NVARCHAR(255) = NULL,

    @pRepairContent NVARCHAR(1000) = NULL,

    @pOperationStatus NVARCHAR(20) = NULL,
    @pAcceptanceResult NVARCHAR(20) = NULL,
    @pAcceptanceNote NVARCHAR(1000) = NULL,

    @pDepartmentRepresentativeName NVARCHAR(100) = NULL,
    @pFinanceDeptHeadName NVARCHAR(100) = NULL,
    @pAdminDeptHeadName NVARCHAR(100) = NULL,
    @pDirectorName NVARCHAR(100) = NULL,
    @pRepairTechnicianName NVARCHAR(100) = NULL,
    @pItRepresentativeName NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    IF NOT EXISTS (
        SELECT 1
        FROM dbo.Repairs
        WHERE id = @pRepairId
    )
    BEGIN
        THROW 50001, N'Phiếu sửa chữa không tồn tại.', 1;
    END;

    IF EXISTS (
        SELECT 1
        FROM dbo.RepairReportDetails
        WHERE repairId = @pRepairId
    )
    BEGIN
        UPDATE dbo.RepairReportDetails
        SET
            deviceUseDate = @pDeviceUseDate,

            damageDescription = @pDamageDescription,

            surveyResult = @pSurveyResult,
            surveyPerson1Name = @pSurveyPerson1Name,
            surveyPerson1Date = @pSurveyPerson1Date,

            surveyPerson2Name = @pSurveyPerson2Name,
            surveyPerson2Date = @pSurveyPerson2Date,

            surveyPerson3Name = @pSurveyPerson3Name,
            surveyPerson3Date = @pSurveyPerson3Date,

            repairMethod = @pRepairMethod,

            expectedRepairHours = @pExpectedRepairHours,
            expectedStartTime = @pExpectedStartTime,
            expectedEndTime = @pExpectedEndTime,

            estimatedCost = @pEstimatedCost,

            actualRepairHours = @pActualRepairHours,
            actualStartTime = @pActualStartTime,
            actualEndTime = @pActualEndTime,

            repairResult = @pRepairResult,
            repairResultOther = @pRepairResultOther,

            repairContent = @pRepairContent,

            operationStatus = @pOperationStatus,
            acceptanceResult = @pAcceptanceResult,
            acceptanceNote = @pAcceptanceNote,

            departmentRepresentativeName = @pDepartmentRepresentativeName,
            financeDeptHeadName = @pFinanceDeptHeadName,
            adminDeptHeadName = @pAdminDeptHeadName,
            directorName = @pDirectorName,
            repairTechnicianName = @pRepairTechnicianName,
            itRepresentativeName = @pItRepresentativeName,

            updatedAt = GETDATE()
        WHERE repairId = @pRepairId;
    END
    ELSE
    BEGIN
        INSERT INTO dbo.RepairReportDetails (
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
            itRepresentativeName
        )
        VALUES (
            @pRepairId,

            @pDeviceUseDate,

            @pDamageDescription,

            @pSurveyResult,
            @pSurveyPerson1Name,
            @pSurveyPerson1Date,
            @pSurveyPerson2Name,
            @pSurveyPerson2Date,
            @pSurveyPerson3Name,
            @pSurveyPerson3Date,

            @pRepairMethod,

            @pExpectedRepairHours,
            @pExpectedStartTime,
            @pExpectedEndTime,
            @pEstimatedCost,

            @pActualRepairHours,
            @pActualStartTime,
            @pActualEndTime,

            @pRepairResult,
            @pRepairResultOther,

            @pRepairContent,

            @pOperationStatus,
            @pAcceptanceResult,
            @pAcceptanceNote,

            @pDepartmentRepresentativeName,
            @pFinanceDeptHeadName,
            @pAdminDeptHeadName,
            @pDirectorName,
            @pRepairTechnicianName,
            @pItRepresentativeName
        );
    END;

    SELECT
        CAST(1 AS BIT) AS success,
        N'Lưu thông tin biểu mẫu sửa chữa thành công' AS message;
END;

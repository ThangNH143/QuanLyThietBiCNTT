CREATE PROCEDURE dbo.sp_Repairs_GetPrintDataById
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT
        r.id AS repairId,

        -- Dữ liệu từ repair/device
        d.code AS deviceCode,
        d.name AS deviceName,
        dt.name AS deviceType,

        hu.serialNumber AS serialNumber,
        h.name AS hardwareName,

        dep.name AS deptName,

        r.brokenDate,
        r.repairDate,
        r.status,
        r.note,

        r.userCreateName,
        u.name AS userResolveName,

        -- Dữ liệu riêng cho biểu mẫu
        rd.deviceUseDate,

        rd.damageDescription,

        rd.surveyResult,
        rd.surveyPerson1Name,
        rd.surveyPerson1Date,
        rd.surveyPerson2Name,
        rd.surveyPerson2Date,
        rd.surveyPerson3Name,
        rd.surveyPerson3Date,

        rd.repairMethod,

        rd.expectedRepairHours,
        rd.expectedStartTime,
        rd.expectedEndTime,
        rd.estimatedCost,

        rd.actualRepairHours,
        rd.actualStartTime,
        rd.actualEndTime,

        rd.repairResult,
        rd.repairResultOther,

        rd.repairContent,

        rd.operationStatus,
        rd.acceptanceResult,
        rd.acceptanceNote,

        rd.departmentRepresentativeName,
        rd.financeDeptHeadName,
        rd.adminDeptHeadName,
        rd.directorName,
        rd.repairTechnicianName,
        rd.itRepresentativeName,

        -- Mapping cho Biên bản kiểm tra thiết bị
        rd.damageDescription AS inspectionResult,
        rd.repairContent AS repairSuggestion
    FROM dbo.Repairs r
    LEFT JOIN dbo.Devices d
        ON r.deviceId = d.id
    LEFT JOIN dbo.DeviceTypes dt
        ON d.deviceTypeId = dt.id
	LEFT JOIN DeviceAssignments da
		ON d.id = da.deviceId
    LEFT JOIN dbo.Departments dep
        ON da.deptId = dep.id
    LEFT JOIN dbo.HardwareUnits hu
        ON r.hardwareUnitId = hu.id
    LEFT JOIN dbo.Hardwares h
        ON hu.hardwareId = h.id
    LEFT JOIN dbo.Users u
        ON r.userResolveId = u.id
    LEFT JOIN dbo.RepairReportDetails rd
        ON r.id = rd.repairId
    WHERE r.id = @pRepairId;
END;

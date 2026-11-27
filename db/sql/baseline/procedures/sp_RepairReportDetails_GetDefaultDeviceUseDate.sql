CREATE PROCEDURE dbo.sp_RepairReportDetails_GetDefaultDeviceUseDate
    @pRepairId INT
AS
BEGIN
    SET NOCOUNT ON;

    SELECT TOP 1
        da.startDate AS defaultDeviceUseDate
    FROM dbo.Repairs r
    INNER JOIN dbo.DeviceAssignments da
        ON r.deviceId = da.deviceId
    WHERE r.id = @pRepairId
    ORDER BY
        CASE WHEN da.endDate IS NULL THEN 0 ELSE 1 END,
        da.startDate DESC;
END;


CREATE PROCEDURE [dbo].[sp_Repairs_GetAll_Paged]
    @pDeviceKeyword NVARCHAR(100) = NULL,
    @pHardwareKeyword NVARCHAR(100) = NULL,
    @pStatus VARCHAR(20) = NULL,
    @pOffset INT = 0,
    @pLimit INT = 10
AS
BEGIN
    SET NOCOUNT ON;

    IF (@pOffset IS NULL OR @pOffset < 0) SET @pOffset = 0;
    IF (@pLimit IS NULL OR @pLimit < 1) SET @pLimit = 10;

    DECLARE @WhereClause NVARCHAR(MAX) = N' WHERE 1=1 ';

    IF @pStatus IS NOT NULL AND @pStatus IN ('opened', 'in-progress', 'completed', 'canceled')
        SET @WhereClause = @WhereClause + N' AND R.status = @pStatus';

    IF @pDeviceKeyword IS NOT NULL
        SET @WhereClause = @WhereClause + N' AND (D.name LIKE @pDeviceKeyword OR D.code LIKE @pDeviceKeyword)';

    IF @pHardwareKeyword IS NOT NULL
        SET @WhereClause = @WhereClause + N' AND (HU.serialNumber LIKE @pHardwareKeyword OR HU.code LIKE @pHardwareKeyword)';

    DECLARE @Sql NVARCHAR(MAX) = N'
        -- 1) Đổ toàn bộ kết quả đã filter vào temp table
        SELECT
            R.id, R.brokenDate, R.repairDate, R.status, R.note,
            D.id AS deviceId, D.code AS deviceCode, D.name AS deviceName,
            DT.name AS deviceType,
            DA.deptId, DP.name AS deptName,
            HU.id AS hardwareUnitId, HU.code AS hardwareCode, HU.serialNumber,
            H.name AS hardwareName,
            R.userCreateName AS senderName,
            U2.id AS receiverId, U2.name AS receiverName
        INTO #Base
        FROM Repairs R
        JOIN Devices D ON D.id = R.deviceId AND D.isInactive = 0
        LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
        LEFT JOIN DeviceAssignments DA ON DA.deviceId = D.id AND DA.isInactive = 0 AND DA.endDate IS NULL
        LEFT JOIN Departments DP ON DP.id = DA.deptId
        LEFT JOIN HardwareUnits HU ON HU.id = R.hardwareUnitId
        LEFT JOIN Hardwares H ON H.id = HU.hardwareId
        LEFT JOIN Users U2 ON U2.id = R.userResolveId AND U2.isInactive = 0
        ' + @WhereClause + N';

        -- 2) Data phân trang
        SELECT *
        FROM #Base
        ORDER BY brokenDate DESC, id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;

        -- 3) Total để tính totalPages
        SELECT COUNT(1) AS total FROM #Base;
    ';

    EXEC sp_executesql @Sql,
        N'@pDeviceKeyword NVARCHAR(100), @pHardwareKeyword NVARCHAR(100), @pStatus VARCHAR(20), @pOffset INT, @pLimit INT',
        @pDeviceKeyword = @pDeviceKeyword,
        @pHardwareKeyword = @pHardwareKeyword,
        @pStatus = @pStatus,
        @pOffset = @pOffset,
        @pLimit = @pLimit;
END

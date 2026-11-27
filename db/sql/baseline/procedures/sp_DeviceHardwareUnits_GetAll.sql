
CREATE PROCEDURE sp_DeviceHardwareUnits_GetAll
    @pOffset INT,
    @pLimit INT,
    @pFilterStatus VARCHAR(10) -- 'active', 'inactive', 'all'
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @WhereClause NVARCHAR(MAX) = N' WHERE 1=1 ';

    IF @pFilterStatus = 'active'
        SET @WhereClause += N' AND DHU.isInactive = 0 ';
    ELSE IF @pFilterStatus = 'inactive'
        SET @WhereClause += N' AND DHU.isInactive = 1 ';

    -- TRUY VẤN TỔNG SỐ LƯỢNG
    DECLARE @SQLCount NVARCHAR(MAX) = N'SELECT COUNT(id) AS total FROM DeviceHardwareUnits DHU ' + @WhereClause;
    EXEC sp_executesql @SQLCount;

    -- TRUY VẤN DỮ LIỆU PHÂN TRANG
    DECLARE @SQLQuery NVARCHAR(MAX) = N'
        SELECT DHU.id, DHU.deviceId, DHU.type, DHU.name, DHU.spec, DHU.isInactive, 
               D.name AS deviceName, D.code AS deviceCode
        FROM DeviceHardwareUnits DHU
        JOIN Devices D ON D.id = DHU.deviceId '
        + @WhereClause + 
        N' ORDER BY DHU.id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @SQLQuery, 
                       N'@pOffset INT, @pLimit INT', 
                       @pOffset, @pLimit;
END

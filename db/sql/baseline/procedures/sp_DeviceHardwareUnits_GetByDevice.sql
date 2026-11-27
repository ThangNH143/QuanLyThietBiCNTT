CREATE PROCEDURE sp_DeviceHardwareUnits_GetByDevice
    @pDeviceId INT,
    @pFilterStatus VARCHAR(10) = 'all' -- Tùy chọn lọc trạng thái
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @WhereClause NVARCHAR(MAX) = N' AND DHU.deviceId = @pDeviceId ';

    IF @pFilterStatus = 'active'
        SET @WhereClause += N' AND DHU.isInactive = 0 ';
    ELSE IF @pFilterStatus = 'inactive'
        SET @WhereClause += N' AND DHU.isInactive = 1 ';

    DECLARE @SQLQuery NVARCHAR(MAX) = N'
        SELECT DHU.id, DHU.type, DHU.name, DHU.spec, DHU.isInactive
        FROM DeviceHardwareUnits DHU
        WHERE 1=1 '
        + @WhereClause + 
        N' ORDER BY DHU.id ASC;
    ';

    EXEC sp_executesql @SQLQuery, 
                       N'@pDeviceId INT', 
                       @pDeviceId;
END

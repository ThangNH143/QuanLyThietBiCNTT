Create PROCEDURE [dbo].[sp_DeviceAssignments_Get_BK20250107]
    @pStatus VARCHAR(10),  -- 'active', 'revoked', 'all'
    @pDeviceNameSearch NVARCHAR(100) = NULL,
    @pDeptNameSearch NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Xây dựng Dynamic SQL
    DECLARE @SQLQuery NVARCHAR(MAX);
    DECLARE @WhereClause NVARCHAR(MAX) = N' WHERE 1=1 ';

    -- Thêm điều kiện lọc trạng thái (Active/Revoked/All)
    IF @pStatus = 'active'
        SET @WhereClause += N' AND DA.endDate IS NULL AND DA.isInactive = 0 ';
    ELSE IF @pStatus = 'revoked'
        SET @WhereClause += N' AND DA.endDate IS NOT NULL AND DA.isInactive = 1 ';

    -- Thêm điều kiện tìm kiếm theo Tên Thiết bị
    IF @pDeviceNameSearch IS NOT NULL
        SET @WhereClause += N' AND D.name LIKE @pDeviceNameSearch ';

    -- Thêm điều kiện tìm kiếm theo Tên Phòng ban
    IF @pDeptNameSearch IS NOT NULL
        SET @WhereClause += N' AND DP.name LIKE @pDeptNameSearch ';

    -- Xây dựng truy vấn chính
    SET @SQLQuery = N'
        SELECT DISTINCT 
            DA.id, 
            D.code as deviceCode, 
            D.name AS deviceName, 
            DT.name as deviceType,
			DA.deptId,
            DP.name AS deptName, 
            DA.startDate, 
            DA.endDate, 
            DA.note,
            -- Logic kiểm tra thiết bị có đang sửa chữa hay không
            CASE WHEN EXISTS (
                SELECT 1 FROM Repairs R 
                WHERE R.deviceId = D.id 
                AND R.isInactive = 0 
                AND R.status NOT IN (''completed'', ''canceled'')
            ) THEN 1 ELSE 0 END AS isUnderRepair
        FROM DeviceAssignments DA
        JOIN Devices D ON D.id = DA.deviceId
        LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
        JOIN Departments DP ON DP.id = DA.deptId
    ' 
    + @WhereClause + 
    N' ORDER BY DA.id DESC;';

    EXEC sp_executesql @SQLQuery, 
                       N'@pDeviceNameSearch NVARCHAR(100), @pDeptNameSearch NVARCHAR(100)', 
                       @pDeviceNameSearch, @pDeptNameSearch;
END

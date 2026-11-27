CREATE PROCEDURE sp_Devices_GetPaged
    @pOffset INT,
    @pLimit INT,
    @pFilterStatus VARCHAR(10), -- 'active', 'inactive', 'all'
    @pCode NVARCHAR(50) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pDeviceTypeId INT = NULL,
    @pStartDate DATE = NULL,
    @pEndDate DATE = NULL
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @WhereClause NVARCHAR(MAX) = N' WHERE 1=1 ';
    DECLARE @TotalQuery NVARCHAR(MAX);
    DECLARE @DataQuery NVARCHAR(MAX);

    -- Lọc trạng thái
    IF @pFilterStatus = 'active'
        SET @WhereClause += N' AND D.isInactive = 0 ';
    ELSE IF @pFilterStatus = 'inactive'
        SET @WhereClause += N' AND D.isInactive = 1 ';

    -- Lọc theo mã thiết bị
    IF @pCode IS NOT NULL
        SET @WhereClause += N' AND D.code LIKE @pCode ';
    
    -- Lọc theo tên thiết bị
    IF @pName IS NOT NULL
        SET @WhereClause += N' AND D.name LIKE @pName ';
    
    -- Lọc theo loại thiết bị
    IF @pDeviceTypeId IS NOT NULL
        SET @WhereClause += N' AND D.deviceTypeId = @pDeviceTypeId ';
    
    -- Lọc theo ngày mua (Từ ngày)
    IF @pStartDate IS NOT NULL
        SET @WhereClause += N' AND D.purchaseDate >= @pStartDate ';
    
    -- Lọc theo ngày mua (Đến ngày)
    IF @pEndDate IS NOT NULL
        SET @WhereClause += N' AND D.purchaseDate <= @pEndDate ';

    -- TRUY VẤN TỔNG SỐ LƯỢNG
    SET @TotalQuery = N'SELECT COUNT(D.id) AS total FROM Devices D ' + @WhereClause;
    EXEC sp_executesql @TotalQuery, 
                       N'@pCode NVARCHAR(50), @pName NVARCHAR(100), @pDeviceTypeId INT, @pStartDate DATE, @pEndDate DATE', 
                       @pCode, @pName, @pDeviceTypeId, @pStartDate, @pEndDate;

    -- TRUY VẤN DỮ LIỆU PHÂN TRANG
    SET @DataQuery = N'
        SELECT D.*, DT.name AS deviceTypeName
        FROM Devices D
        LEFT JOIN DeviceTypes DT ON D.deviceTypeId = DT.id '
        + @WhereClause + 
        N' ORDER BY D.id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @DataQuery, 
                       N'@pOffset INT, @pLimit INT, @pCode NVARCHAR(50), @pName NVARCHAR(100), @pDeviceTypeId INT, @pStartDate DATE, @pEndDate DATE', 
                       @pOffset, @pLimit, @pCode, @pName, @pDeviceTypeId, @pStartDate, @pEndDate;
END

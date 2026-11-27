CREATE PROCEDURE sp_HardwareUnits_GetAll
    @pOffset INT,
    @pLimit INT,
    @pCode VARCHAR(10) = NULL,
    @pSerialNumber VARCHAR(100) = NULL,
    @pHardwareName NVARCHAR(100) = NULL,
    @pStartDate DATETIME = NULL,
    @pEndDate DATETIME = NULL,
    @pFilter VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @WhereClause NVARCHAR(MAX) = N'WHERE 1=1';
    DECLARE @TotalCount INT;
    
    IF @pFilter = 'active' SET @WhereClause = @WhereClause + N' AND HU.isInactive = 0';
    ELSE IF @pFilter = 'inactive' SET @WhereClause = @WhereClause + N' AND HU.isInactive = 1';
        
    IF @pCode IS NOT NULL SET @WhereClause = @WhereClause + N' AND HU.code LIKE @pCode';
    IF @pSerialNumber IS NOT NULL SET @WhereClause = @WhereClause + N' AND HU.serialNumber LIKE @pSerialNumber';
    IF @pHardwareName IS NOT NULL SET @WhereClause = @WhereClause + N' AND H.name LIKE @pHardwareName';

    IF @pStartDate IS NOT NULL SET @WhereClause = @WhereClause + N' AND HU.purchaseDate >= @pStartDate';
        
    -- Tối ưu lọc ngày cuối: sử dụng DATEADD(DAY, 1, @pEndDate) để bao gồm trọn vẹn ngày đó.
    IF @pEndDate IS NOT NULL SET @WhereClause = @WhereClause + N' AND HU.purchaseDate < DATEADD(DAY, 1, @pEndDate)';

    DECLARE @CountQuery NVARCHAR(MAX) = N'
        SELECT @TotalCountOUT = COUNT(*) 
        FROM HardwareUnits HU
        JOIN Hardwares H ON HU.hardwareId = H.id
        ' + @WhereClause;
    
    EXEC sp_executesql @CountQuery, 
                       N'@TotalCountOUT INT OUTPUT, @pCode VARCHAR(10), @pSerialNumber VARCHAR(100), @pHardwareName NVARCHAR(100), @pStartDate DATETIME, @pEndDate DATETIME', 
                       @TotalCountOUT = @TotalCount OUTPUT, 
                       @pCode = @pCode, @pSerialNumber = @pSerialNumber, @pHardwareName = @pHardwareName, @pStartDate = @pStartDate, @pEndDate = @pEndDate;

    SELECT @TotalCount AS total;

    DECLARE @DataQuery NVARCHAR(MAX) = N'
        SELECT HU.*, H.name AS hardwareName
        FROM HardwareUnits HU
        JOIN Hardwares H ON HU.hardwareId = H.id
        ' + @WhereClause + N'
        ORDER BY HU.id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @DataQuery, 
                       N'@pOffset INT, @pLimit INT, @pCode VARCHAR(10), @pSerialNumber VARCHAR(100), @pHardwareName NVARCHAR(100), @pStartDate DATETIME, @pEndDate DATETIME', 
                       @pOffset = @pOffset, @pLimit = @pLimit, @pCode = @pCode, @pSerialNumber = @pSerialNumber, @pHardwareName = @pHardwareName, @pStartDate = @pStartDate, @pEndDate = @pEndDate;
END

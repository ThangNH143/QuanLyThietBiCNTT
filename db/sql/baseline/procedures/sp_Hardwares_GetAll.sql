CREATE PROCEDURE sp_Hardwares_GetAll
    @pOffset INT,
    @pLimit INT,
    @pCode VARCHAR(10) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pHardwareTypeId INT = NULL,
    @pFilter VARCHAR(20) = NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @WhereClause NVARCHAR(MAX) = N'WHERE 1=1';
    DECLARE @TotalCount INT;
    
    IF @pFilter = 'active' SET @WhereClause = @WhereClause + N' AND H.isInactive = 0';
    ELSE IF @pFilter = 'inactive' SET @WhereClause = @WhereClause + N' AND H.isInactive = 1';
        
    IF @pCode IS NOT NULL SET @WhereClause = @WhereClause + N' AND H.code LIKE @pCode';
    IF @pName IS NOT NULL SET @WhereClause = @WhereClause + N' AND H.name LIKE @pName';
    IF @pHardwareTypeId IS NOT NULL SET @WhereClause = @WhereClause + N' AND H.hardwareTypeId = @pHardwareTypeId';

    DECLARE @CountQuery NVARCHAR(MAX) = N'
        SELECT @TotalCountOUT = COUNT(*) 
        FROM Hardwares H
        LEFT JOIN HardwareTypes HT ON H.hardwareTypeId = HT.id
        ' + @WhereClause;
    
    EXEC sp_executesql @CountQuery, 
                       N'@TotalCountOUT INT OUTPUT, @pCode VARCHAR(10), @pName NVARCHAR(100), @pHardwareTypeId INT', 
                       @TotalCountOUT = @TotalCount OUTPUT, 
                       @pCode = @pCode, 
                       @pName = @pName, 
                       @pHardwareTypeId = @pHardwareTypeId;

    SELECT @TotalCount AS total;

    DECLARE @DataQuery NVARCHAR(MAX) = N'
        SELECT H.*, HT.name AS hardwareTypeName
        FROM Hardwares H
        LEFT JOIN HardwareTypes HT ON H.hardwareTypeId = HT.id
        ' + @WhereClause + N'
        ORDER BY H.id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @DataQuery, 
                       N'@pOffset INT, @pLimit INT, @pCode VARCHAR(10), @pName NVARCHAR(100), @pHardwareTypeId INT', 
                       @pOffset = @pOffset, 
                       @pLimit = @pLimit, 
                       @pCode = @pCode, 
                       @pName = @pName,
                       @pHardwareTypeId = @pHardwareTypeId;
END

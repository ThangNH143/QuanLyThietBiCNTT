CREATE PROCEDURE sp_Departments_GetAll
    @pOffset INT,
    @pLimit INT,
    @pCode VARCHAR(10) = NULL,
    @pName NVARCHAR(100) = NULL,
    @pFilter VARCHAR(20) = NULL -- 'active', 'inactive', hoặc NULL
AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @WhereClause NVARCHAR(MAX) = N'WHERE 1=1';
    DECLARE @TotalCount INT;

    IF @pFilter = 'active' SET @WhereClause = @WhereClause + N' AND isInactive = 0';
    ELSE IF @pFilter = 'inactive' SET @WhereClause = @WhereClause + N' AND isInactive = 1';
        
    -- Sử dụng NULLIF để tránh tìm kiếm LIKE NULL
    IF @pCode IS NOT NULL
        SET @WhereClause = @WhereClause + N' AND code LIKE @pCode';

    IF @pName IS NOT NULL
        SET @WhereClause = @WhereClause + N' AND name LIKE @pName';

    -- Lấy tổng số lượng
    DECLARE @CountQuery NVARCHAR(MAX) = N'SELECT @TotalCountOUT = COUNT(*) FROM Departments ' + @WhereClause;
    
    EXEC sp_executesql @CountQuery, 
                       N'@TotalCountOUT INT OUTPUT, @pCode VARCHAR(10), @pName NVARCHAR(100)', 
                       @TotalCountOUT = @TotalCount OUTPUT, 
                       @pCode = @pCode, 
                       @pName = @pName;

    SELECT @TotalCount AS total;

    -- Lấy dữ liệu phân trang
    DECLARE @DataQuery NVARCHAR(MAX) = N'
        SELECT * FROM Departments 
        ' + @WhereClause + N'
        ORDER BY id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @DataQuery, 
                       N'@pOffset INT, @pLimit INT, @pCode VARCHAR(10), @pName NVARCHAR(100)', 
                       @pOffset = @pOffset, 
                       @pLimit = @pLimit, 
                       @pCode = @pCode, 
                       @pName = @pName;
END

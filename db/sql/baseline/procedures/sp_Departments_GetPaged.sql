CREATE PROCEDURE sp_Departments_GetPaged
    @pOffset INT,
    @pLimit INT,
    @pFilterStatus VARCHAR(10),  -- 'active', 'inactive', 'all'
    @pNameSearch NVARCHAR(100) = NULL,
    @pNoteSearch NVARCHAR(100) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Xây dựng Dynamic SQL để xử lý các điều kiện tìm kiếm và lọc
    DECLARE @SQLQuery NVARCHAR(MAX);
    DECLARE @CountQuery NVARCHAR(MAX);
    DECLARE @WhereClause NVARCHAR(MAX) = N' WHERE 1=1 ';

    -- Thêm điều kiện lọc trạng thái (Active/Inactive)
    IF @pFilterStatus = 'active'
        SET @WhereClause += N' AND isInactive = 0 ';
    ELSE IF @pFilterStatus = 'inactive'
        SET @WhereClause += N' AND isInactive = 1 ';

    -- Thêm điều kiện tìm kiếm theo Tên (LIKE)
    IF @pNameSearch IS NOT NULL AND @pNameSearch <> ''
        SET @WhereClause += N' AND name LIKE @pNameSearch ';

    -- Thêm điều kiện tìm kiếm theo Ghi chú (LIKE)
    IF @pNoteSearch IS NOT NULL AND @pNoteSearch <> ''
        SET @WhereClause += N' AND note LIKE @pNoteSearch ';

    -- TRUY VẤN TỔNG SỐ LƯỢNG (Count)
    SET @CountQuery = N'SELECT COUNT(id) AS total FROM Departments' + @WhereClause;
    
    EXEC sp_executesql @CountQuery, 
                       N'@pNameSearch NVARCHAR(100), @pNoteSearch NVARCHAR(100)', 
                       @pNameSearch, @pNoteSearch;


    -- TRUY VẤN DỮ LIỆU PHÂN TRANG
    SET @SQLQuery = N'
        SELECT id, code, name, note, isInactive 
        FROM Departments ' 
        + @WhereClause + 
        N' ORDER BY id DESC
        OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;
    ';

    EXEC sp_executesql @SQLQuery, 
                       N'@pOffset INT, @pLimit INT, @pNameSearch NVARCHAR(100), @pNoteSearch NVARCHAR(100)', 
                       @pOffset, @pLimit, @pNameSearch, @pNoteSearch;
END

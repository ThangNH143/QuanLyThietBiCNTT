CREATE PROCEDURE sp_CheckRecordReference
    @pTableName NVARCHAR(128),
    @pFieldName NVARCHAR(128),
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    
    DECLARE @SQL NVARCHAR(MAX);
    DECLARE @CountResult INT = 0; -- Biến để nhận giá trị từ SQL động

    -- 1. Xây dựng câu lệnh SQL động với QUOTENAME để bảo mật tên bảng/cột
    -- @c bên trong chuỗi N'' là biến đại diện sẽ được gán giá trị OUTPUT
    SET @SQL = N'SELECT @c = COUNT(*) FROM ' + QUOTENAME(@pTableName) + 
               N' WHERE ' + QUOTENAME(@pFieldName) + N' = @id';

    -- 2. Thực thi SQL động
    -- Tham số thứ 2 của sp_executesql định nghĩa các biến sử dụng trong chuỗi SQL
    -- Chúng ta cần định nghĩa @id là input và @c là output
    EXEC sp_executesql @SQL, 
                       N'@id INT, @c INT OUTPUT', 
                       @id = @pId, 
                       @c = @CountResult OUTPUT;

    -- 3. Trả về kết quả cho Node.js
    SELECT @CountResult AS [count];
END

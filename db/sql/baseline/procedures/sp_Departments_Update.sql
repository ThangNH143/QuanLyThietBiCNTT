CREATE PROCEDURE sp_Departments_Update
    @pId INT,
    @pCode VARCHAR(10),
    @pName NVARCHAR(100),
    @pNote NVARCHAR(200)
AS
BEGIN
    SET NOCOUNT ON;
    -- Dùng COALESCE để đảm bảo các trường không NOT NULL không bị gán NULL nếu Note rỗng
    UPDATE Departments 
    SET code = @pCode, 
        name = @pName, 
        note = @pNote -- Giữ nguyên logic của bạn, không dùng COALESCE vì Note có thể NULL
    WHERE id = @pId;
END

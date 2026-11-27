CREATE PROCEDURE sp_Departments_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;
    -- Kiểm tra khóa ngoại tại tầng SP
    IF EXISTS (SELECT 1 FROM Users WHERE deptId = @pId)
        THROW 50000, N'Không thể xóa: Phòng ban đang có người dùng liên kết.', 1;
    IF EXISTS (SELECT 1 FROM DeviceAssignments WHERE deptId = @pId)
        THROW 50000, N'Không thể xóa: Phòng ban đang có thiết bị được gán.', 1;
    
    DELETE FROM Departments WHERE id = @pId;
END

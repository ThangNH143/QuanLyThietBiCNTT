CREATE PROCEDURE sp_DeviceAssignments_Update
    @pId INT,
    @pDeptId INT,
    @pStartDate DATETIME,
    @pEndDate DATETIME = NULL,
    @pNote NVARCHAR(200) = NULL
AS
BEGIN
    SET NOCOUNT ON;

    -- Kiểm tra và cập nhật isInactive nếu endDate được thiết lập
    DECLARE @pIsInactive BIT = 0;
    IF @pEndDate IS NOT NULL
        SET @pIsInactive = 1;

    UPDATE DeviceAssignments
    SET 
        deptId = @pDeptId, 
        startDate = @pStartDate, 
        endDate = @pEndDate, 
        note = @pNote,
        isInactive = @pIsInactive
    WHERE id = @pId;
END

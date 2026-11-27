CREATE PROCEDURE [dbo].[sp_DeviceAssignments_Get_Paged]
    @pStatus VARCHAR(10),
    @pDeviceNameSearch NVARCHAR(100) = NULL,
    @pDeptNameSearch NVARCHAR(100) = NULL,
    @pOffset INT,
    @pLimit INT
AS
BEGIN
    -- 1. Lấy dữ liệu trang hiện tại
    SELECT a.*, D.code as deviceCode, d.name as deviceName, de.name as deptName, DT.name as deviceType
	, CASE WHEN EXISTS (
                SELECT 1 FROM Repairs R 
                WHERE R.deviceId = D.id 
                AND R.isInactive = 0 
                AND R.status NOT IN ('completed', 'canceled')
            ) THEN 1 ELSE 0 END AS isUnderRepair
    FROM DeviceAssignments a
        JOIN Devices D ON D.id = a.deviceId
        LEFT JOIN DeviceTypes dt ON DT.id = D.deviceTypeId
        JOIN Departments de ON de.id = a.deptId
    WHERE (@pStatus = 'all' OR (@pStatus = 'active' AND a.endDate IS NULL) OR (@pStatus = 'revoked' AND a.endDate IS NOT NULL))
      AND (@pDeviceNameSearch IS NULL OR D.name LIKE @pDeviceNameSearch)
      AND (@pDeptNameSearch IS NULL OR de.name LIKE @pDeptNameSearch)
    ORDER BY a.startDate DESC
    OFFSET @pOffset ROWS FETCH NEXT @pLimit ROWS ONLY;

    -- 2. Đếm tổng số dòng (để tính số trang)
    SELECT COUNT(*) as total 
    FROM DeviceAssignments a
    JOIN Devices D ON D.id = a.deviceId
    LEFT JOIN DeviceTypes dt ON DT.id = D.deviceTypeId
    JOIN Departments de ON de.id = a.deptId
    WHERE (@pStatus = 'all' OR (@pStatus = 'active' AND a.endDate IS NULL) OR (@pStatus = 'revoked' AND a.endDate IS NOT NULL))
      AND (@pDeviceNameSearch IS NULL OR D.name LIKE @pDeviceNameSearch)
      AND (@pDeptNameSearch IS NULL OR de.name LIKE @pDeptNameSearch);
END

CREATE PROCEDURE sp_Devices_GetAssignable
AS
BEGIN
    SET NOCOUNT ON;

    SELECT 
        D.id, 
        D.code as deviceCode, 
        D.name AS deviceName, 
        DT.name as deviceType
    FROM Devices D
    LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
    WHERE D.isInactive = 0
    
      -- KHÔNG ĐANG SỬA CHỮA
      AND NOT EXISTS (
        SELECT 1 FROM Repairs R 
        WHERE R.deviceId = D.id 
        AND R.isInactive = 0 
        AND R.status NOT IN ('completed','canceled')
      )
      
      -- CHƯA ĐƯỢC GIAO HOẶC ĐÃ THU HỒI
      AND NOT EXISTS (
        SELECT 1 FROM DeviceAssignments DA
        WHERE DA.deviceId = D.id 
        AND DA.isInactive = 0 
        AND DA.endDate IS NULL
      )
    ORDER BY D.name;
END

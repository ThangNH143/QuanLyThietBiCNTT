CREATE PROCEDURE [dbo].[sp_DeviceHardwareUnits_GetDevicesWithHardware_Paged]
    @pDeviceName NVARCHAR(100) = NULL,
    @pHardwareKeyword NVARCHAR(100) = NULL,
    @pPage INT = 1,
    @pLimit INT = 10
AS
BEGIN
    SET NOCOUNT ON;

    -- 1) Normalize tham số: NULL hoặc '' => '%'
    IF (@pDeviceName IS NULL OR LTRIM(RTRIM(@pDeviceName)) = N'')
        SET @pDeviceName = N'%';

    IF (@pHardwareKeyword IS NULL OR LTRIM(RTRIM(@pHardwareKeyword)) = N'')
        SET @pHardwareKeyword = N'%';

    -- Nếu người dùng nhập keyword "CAP" thay vì "%CAP%", thì tự bọc % cho tiện
    IF (@pDeviceName <> N'%' AND CHARINDEX(N'%', @pDeviceName) = 0)
        SET @pDeviceName = N'%' + @pDeviceName + N'%';

    IF (@pHardwareKeyword <> N'%' AND CHARINDEX(N'%', @pHardwareKeyword) = 0)
        SET @pHardwareKeyword = N'%' + @pHardwareKeyword + N'%';

    -- 2) Page/limit an toàn
    SET @pPage = ISNULL(@pPage, 1);
    IF (@pPage < 1) SET @pPage = 1;

    SET @pLimit = ISNULL(@pLimit, 10);
    IF (@pLimit < 1) SET @pLimit = 10;

    DECLARE @offset INT = (@pPage - 1) * @pLimit;

    -- 3) Lọc danh sách deviceId trước (materialize)
    SELECT DISTINCT D.id
    INTO #FilteredDevices
    FROM Devices D
    LEFT JOIN Devices_HardwareUnits DH ON DH.deviceId = D.id AND DH.isInactive = 0
    LEFT JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    LEFT JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE
        D.isInactive = 0
        AND D.name LIKE @pDeviceName
        AND (
            @pHardwareKeyword = N'%'
            OR H.name LIKE @pHardwareKeyword
            OR HU.serialNumber LIKE @pHardwareKeyword
        );

    -- Resultset #2: tổng số thiết bị sau lọc
    SELECT COUNT(*) AS totalRecords FROM #FilteredDevices;

    -- 4) Lấy danh sách deviceId theo trang
    SELECT id
    INTO #PagedDevices
    FROM #FilteredDevices
    ORDER BY id
    OFFSET @offset ROWS FETCH NEXT @pLimit ROWS ONLY;

    -- 5) Resultset #1: dữ liệu chi tiết các phần cứng theo các thiết bị trong trang
    SELECT
        D.id AS deviceId,
        D.code AS deviceCode,
        D.name AS deviceName,
        DT.name AS deviceType,
        HU.id AS hwId,
        H.name AS hardwareName,
        HU.serialNumber,
        CASE
            WHEN EXISTS (
                SELECT 1
                FROM Repairs R
                WHERE R.hardwareUnitId = HU.id
                  AND R.status NOT IN ('completed', 'canceled')
            )
            THEN 1 ELSE 0
        END AS isUnderRepair
    FROM Devices D
    LEFT JOIN DeviceTypes DT ON DT.id = D.deviceTypeId
    LEFT JOIN Devices_HardwareUnits DH ON DH.deviceId = D.id AND DH.isInactive = 0
    LEFT JOIN HardwareUnits HU ON HU.id = DH.hardwareUnitId
    LEFT JOIN Hardwares H ON H.id = HU.hardwareId
    WHERE
        D.id IN (SELECT id FROM #PagedDevices)
        AND D.isInactive = 0
        AND D.name LIKE @pDeviceName
        AND (
            @pHardwareKeyword = N'%'
            OR H.name LIKE @pHardwareKeyword
            OR HU.serialNumber LIKE @pHardwareKeyword
        )
    ORDER BY D.id, HU.id;
END

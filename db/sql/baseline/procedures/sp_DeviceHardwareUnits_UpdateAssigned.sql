CREATE PROCEDURE sp_DeviceHardwareUnits_UpdateAssigned
    @pDeviceId INT,
    @pHardwareUnitIds VARCHAR(MAX) = NULL -- Chuỗi ID: '1,5,10'
AS
BEGIN
    SET NOCOUNT ON;
    
    BEGIN TRANSACTION;

    BEGIN TRY
        -- 1. XÓA TẤT CẢ LIÊN KẾT CŨ của thiết bị này
        DELETE FROM Devices_HardwareUnits WHERE deviceId = @pDeviceId;

        -- 2. TẠO LIÊN KẾT MỚI nếu có ID được truyền vào
        IF @pHardwareUnitIds IS NOT NULL AND @pHardwareUnitIds != ''
        BEGIN
            INSERT INTO Devices_HardwareUnits (deviceId, hardwareUnitId, isInactive)
            SELECT 
                @pDeviceId, 
                CAST(value AS INT), 
                0
            FROM STRING_SPLIT(@pHardwareUnitIds, ',')
            WHERE RTRIM(value) <> ''; -- Đảm bảo không có chuỗi rỗng

        END

        COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        THROW; -- Ném lỗi ra ngoài
    END CATCH
END

CREATE PROCEDURE dbo.sp_Repairs_Delete
    @pId INT
AS
BEGIN
    SET NOCOUNT ON;

    BEGIN TRY
        BEGIN TRANSACTION;

        IF NOT EXISTS (
            SELECT 1
            FROM dbo.Repairs
            WHERE id = @pId
        )
        BEGIN
            ROLLBACK TRANSACTION;

            SELECT
                CAST(0 AS BIT) AS success,
                N'Không tìm thấy phiếu sửa chữa' AS message;

            RETURN;
        END;

        -- Nếu bạn đang có rule chỉ cho xóa phiếu mới tiếp nhận
        IF EXISTS (
            SELECT 1
            FROM dbo.Repairs
            WHERE id = @pId
              AND status <> 'opened'
        )
        BEGIN
            ROLLBACK TRANSACTION;

            SELECT
                CAST(0 AS BIT) AS success,
                N'Chỉ được xóa phiếu sửa chữa ở trạng thái mới tiếp nhận' AS message;

            RETURN;
        END;

        -- Xóa dữ liệu biểu mẫu trước
        DELETE FROM dbo.RepairReportDetails
        WHERE repairId = @pId;

        -- Sau đó mới xóa phiếu sửa chữa
        DELETE FROM dbo.Repairs
        WHERE id = @pId;

        COMMIT TRANSACTION;

        SELECT
            CAST(1 AS BIT) AS success,
            N'Đã xóa phiếu sửa chữa' AS message;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        SELECT
            CAST(0 AS BIT) AS success,
            ERROR_MESSAGE() AS message;
    END CATCH
END;

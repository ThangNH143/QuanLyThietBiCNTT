CREATE PROCEDURE sp_DeviceTypes_GetDropdown
AS
BEGIN
    SET NOCOUNT ON;
    SELECT id, name FROM DeviceTypes WHERE isInactive = 0 ORDER BY name;
END

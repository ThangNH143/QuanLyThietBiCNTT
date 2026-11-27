create PROCEDURE sp_GetAllDepartments
As
Begin
select id, name from Departments
where isInactive = 0
end

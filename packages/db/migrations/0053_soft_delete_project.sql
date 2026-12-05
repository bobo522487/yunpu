-- ADR-0078 收尾：家族软删除。
--
-- PostgreSQL 18 对 UPDATE 的新行同时套用 SELECT 策略；tenant_select 隐藏
-- deleted_at 非空的行，因此应用角色无法自行把家族标记为已删除（42501）。
-- 与其它跨 RLS 写入一致，这个操作交给 owner = rls_definer（BYPASSRLS）的函数，
-- 并在函数内用 app.project_role() 校验调用者身份。
CREATE OR REPLACE FUNCTION app.soft_delete_project(p_project_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF app.project_role(p_project_id) IS DISTINCT FROM 'owner' THEN
    RAISE EXCEPTION '仅家族所有者可删除家族' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.project
     SET deleted_at = now(),
         updated_at = clock_timestamp()
   WHERE id = p_project_id
     AND deleted_at IS NULL;

  RETURN FOUND;
END;
$$;

ALTER FUNCTION app.soft_delete_project(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.soft_delete_project(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.soft_delete_project(uuid) TO genealogy_app;

-- rls_definer bypasses RLS but still needs the table-level UPDATE privilege.
GRANT UPDATE ON public.project TO rls_definer;
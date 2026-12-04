-- AD@0076 follow-up: 0048 moved organizations into the auth schema and dropped
-- public.organization / public.organization_member, but five SQL functions were
-- left behind.  Every project/lineage/person write hit 42P01 (relation
-- "public.organization" does not exist) because the archived-write trigger was
-- one of them.  Re-point all five at the new auth tables.

-- 1. ArchivedWrite trigger: status now lives in auth.organization.metadata.
--    Keep the invoker/security context and error contract (GX012, same message).
CREATE OR REPLACE FUNCTION app.reject_archived_org_write()
  RETURNS trigger
  LANGUAGE plpgsql
  SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_org uuid;
  v_metadata text;
BEGIN
  IF TG_OP = 'DELETE' THEN
    v_org := OLD.organization_id;
  ELSE
    v_org := NEW.organization_id;
  END IF;

  SELECT o.metadata INTO v_metadata
    FROM auth.organization o
   WHERE o.id = v_org;

  -- An organization without a row is treated like the pre-0048 "not active"
  -- case; metadata containing "archived" matches organizationStatus() in the
  -- API (apps/api/src/modules/organization/queries.ts).
  IF NOT FOUND OR v_metadata LIKE '%"archived"%' THEN
    RAISE EXCEPTION '组织已归档，无法写入'
      USING ERRCODE = 'GX012';
  END IF;

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$function$;

-- The SECURITY DEFINER functions below run as rls_definer.  Grant only what is
-- needed for the new auth tables (SELECT already granted by 0048).
GRANT INSERT ON auth.organization TO rls_definer;
GRANT INSERT, UPDATE ON auth.member TO rls_definer;

-- 2. create_organization: one user, one organization under ADR-0076.  If the
--    caller already belongs to an organization, return it instead of creating
--    a second membership (auth.member.user_id is UNIQUE).
CREATE OR REPLACE FUNCTION app.create_organization(p_name text)
  RETURNS uuid
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_user uuid;
  v_org uuid;
  v_existing uuid;
BEGIN
  v_user := app.current_user_id();
  IF v_user IS NULL THEN
    RAISE EXCEPTION '创建组织缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF btrim(p_name) = '' THEN
    RAISE EXCEPTION '组织名不能为空' USING ERRCODE = '23514';
  END IF;

  SELECT m.organization_id INTO v_existing
    FROM auth.member m
   WHERE m.user_id = v_user;
  IF v_existing IS NOT NULL THEN
    RETURN v_existing;
  END IF;

  v_org := uuidv7();
  INSERT INTO auth.organization (id, name, slug, metadata)
  VALUES (v_org, btrim(p_name), 'legacy-' || replace(v_org::text, '-', ''), '{"status": "active"}');

  INSERT INTO auth.member (id, organization_id, user_id, role)
  VALUES (uuidv7(), v_org, v_user, 'owner');

  INSERT INTO public.audit_log (organization_id, project_id, actor_user_id, action, entity_type, entity_id)
  VALUES (v_org, NULL, v_user, 'organization.created', 'organization', v_org);

  RETURN v_org;
END;
$function$;
ALTER FUNCTION app.create_organization(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.create_organization(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.create_organization(text) TO genealogy_app;

-- 3. transfer_organization_ownership: the owner is now auth.member.role='owner'.
CREATE OR REPLACE FUNCTION app.transfer_organization_ownership(p_org uuid, p_new_owner uuid)
  RETURNS void
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_actor uuid := app.current_user_id();
  v_prev uuid;
  v_metadata text;
  v_role text;
  v_promoted boolean;
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION '请求缺少认证上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT o.metadata INTO v_metadata
    FROM auth.organization o
   WHERE o.id = p_org;
  IF NOT FOUND THEN
    RAISE EXCEPTION '目标不存在或已失效' USING ERRCODE = 'GX005';
  END IF;
  IF v_metadata LIKE '%"archived"%' THEN
    RAISE EXCEPTION '组织已归档，无法写入' USING ERRCODE = 'GX012';
  END IF;

  SELECT m.user_id INTO v_prev
    FROM auth.member m
   WHERE m.organization_id = p_org AND m.role = 'owner';
  IF NOT FOUND THEN
    RAISE EXCEPTION '目标不存在或已失效' USING ERRCODE = 'GX005';
  END IF;

  IF v_prev IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION '只有组织 owner 可以转移所有权' USING ERRCODE = 'GX006';
  END IF;

  SELECT m.role INTO v_role
    FROM auth.member m
   WHERE m.organization_id = p_org AND m.user_id = p_new_owner
     FOR UPDATE;
  IF v_role IS NULL THEN
    RAISE EXCEPTION '新 owner 必须是组织成员' USING ERRCODE = 'GX006';
  END IF;

  v_promoted := v_role IS DISTINCT FROM 'owner';

  UPDATE auth.member m
     SET role = 'admin'
   WHERE m.organization_id = p_org AND m.user_id = v_prev;
  IF NOT FOUND THEN
    RAISE EXCEPTION '所有权已被并发请求抢先' USING ERRCODE = 'GX010';
  END IF;

  UPDATE auth.member m
     SET role = 'owner'
   WHERE m.organization_id = p_org AND m.user_id = p_new_owner;
  IF NOT FOUND THEN
    RAISE EXCEPTION '所有权已被并发转移' USING ERRCODE = 'GX010';
  END IF;

  INSERT INTO public.audit_log
    (organization_id, project_id, actor_user_id, action, entity_type, entity_id, payload)
  VALUES
    (p_org, NULL, v_actor, 'organization.owner_transferred', 'organization', p_org,
     jsonb_build_object('from', v_prev, 'to', p_new_owner, 'promoted_to_admin', v_promoted));
END;
$function$;
ALTER FUNCTION app.transfer_organization_ownership(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.transfer_organization_ownership(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.transfer_organization_ownership(uuid, uuid) TO genealogy_app;

-- 4. guard_owner_role_admin: its only trigger lived on the dropped
--    public.organization_member table.  No trigger or caller remains.
DROP FUNCTION IF EXISTS app.guard_owner_role_admin();

-- 5. direct_add_member: membership now lives in auth.member (one row per user).
CREATE OR REPLACE FUNCTION app.direct_add_member(p_org_id uuid, p_target_user_id uuid, p_role text)
  RETURNS boolean
  LANGUAGE plpgsql
  SECURITY DEFINER
  SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  v_caller uuid;
  v_metadata text;
  v_inserted uuid;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT o.metadata INTO v_metadata
    FROM auth.organization o
   WHERE o.id = p_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION '组织不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_metadata LIKE '%"archived"%' THEN
    RAISE EXCEPTION '组织已归档，无法写入' USING ERRCODE = 'GX012';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.member m
     WHERE m.organization_id = p_org_id
       AND m.user_id = v_caller
       AND m.role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION '仅管理员可添加成员' USING ERRCODE = 'GX006';
  END IF;

  INSERT INTO auth.member (id, organization_id, user_id, role)
  VALUES (uuidv7(), p_org_id, p_target_user_id,
          CASE WHEN p_role IN ('owner', 'admin') THEN p_role ELSE 'member' END)
  ON CONFLICT (user_id) DO NOTHING
  RETURNING user_id INTO v_inserted;

  RETURN v_inserted IS NOT NULL;
END;
$function$;
ALTER FUNCTION app.direct_add_member(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.direct_add_member(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.direct_add_member(uuid, uuid, text) TO genealogy_app;

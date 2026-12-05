-- ADR-0075: 组织 + 家族（Project）双层权限模型与单家族协作邀请

-- 1. 新增家族级协作者表 public.project_member
CREATE TABLE IF NOT EXISTS public.project_member (
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL REFERENCES public.organization(id) ON DELETE RESTRICT,
  user_id uuid NOT NULL REFERENCES auth."user"(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_project_member_org_user
  ON public.project_member (organization_id, user_id);

CREATE INDEX IF NOT EXISTS idx_project_member_user
  ON public.project_member (user_id);

ALTER TABLE public.project_member ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_member FORCE ROW LEVEL SECURITY;

CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.project_member
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

GRANT SELECT ON public.project_member TO genealogy_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_member TO rls_definer;

-- 2. 扩展 invite 与 organization_join_request 支持可空 project_id（NULL=组织级，非空=家族级）
ALTER TABLE public.invite
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.project(id) ON DELETE CASCADE;

ALTER TABLE public.organization_join_request
  ADD COLUMN IF NOT EXISTS project_id uuid REFERENCES public.project(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_invite_project_status
  ON public.invite (project_id, status)
  WHERE project_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_join_request_project_status
  ON public.organization_join_request (project_id, status, created_at DESC)
  WHERE project_id IS NOT NULL;

-- 更新唯一索引以按 (organization_id, coalesce(project_id, nil_uuid), email/phone) 隔离
DROP INDEX IF EXISTS uq_invite_pending_email;
CREATE UNIQUE INDEX uq_invite_pending_email
  ON public.invite (
    organization_id,
    coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
    email
  )
  WHERE status = 'pending' AND email IS NOT NULL;

DROP INDEX IF EXISTS uq_invite_pending_phone;
CREATE UNIQUE INDEX uq_invite_pending_phone
  ON public.invite (
    organization_id,
    coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
    phone
  )
  WHERE status = 'pending' AND phone IS NOT NULL;

DROP INDEX IF EXISTS uq_join_request_pending_org_user;
CREATE UNIQUE INDEX uq_join_request_pending_org_user
  ON public.organization_join_request (
    organization_id,
    coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
    user_id
  )
  WHERE status = 'pending';

-- 3. 双层 RLS 核心函数：app.visible_org_array() / app.visible_project_array() / app.project_role()
CREATE OR REPLACE FUNCTION app.visible_org_array()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT coalesce(array_agg(DISTINCT org_id), '{}'::uuid[])
    FROM (
      SELECT om.organization_id AS org_id
        FROM public.organization_member om
       WHERE om.user_id = app.current_user_id()
      UNION
      SELECT pm.organization_id AS org_id
        FROM public.project_member pm
       WHERE pm.user_id = app.current_user_id()
    ) s
$$;
ALTER FUNCTION app.visible_org_array() OWNER TO rls_definer;

CREATE OR REPLACE FUNCTION app.visible_project_array()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT coalesce(array_agg(DISTINCT p.id), '{}'::uuid[])
    FROM public.project p
   WHERE EXISTS (
     SELECT 1 FROM public.organization_member om
      WHERE om.organization_id = p.organization_id
        AND om.user_id = app.current_user_id()
   )
   OR EXISTS (
     SELECT 1 FROM public.project_member pm
      WHERE pm.project_id = p.id
        AND pm.user_id = app.current_user_id()
   )
$$;
ALTER FUNCTION app.visible_project_array() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.visible_project_array() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.visible_project_array() TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.visible_project_array() TO rls_definer;

CREATE OR REPLACE FUNCTION app.project_role(p_project_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT CASE max(rank)
    WHEN 3 THEN 'admin'
    WHEN 2 THEN 'editor'
    WHEN 1 THEN 'viewer'
    ELSE NULL
  END
  FROM (
    SELECT CASE om.role WHEN 'admin' THEN 3 WHEN 'editor' THEN 2 WHEN 'viewer' THEN 1 ELSE 0 END AS rank
      FROM public.project p
      JOIN public.organization_member om ON om.organization_id = p.organization_id
     WHERE p.id = p_project_id
       AND om.user_id = app.current_user_id()
    UNION ALL
    SELECT CASE pm.role WHEN 'admin' THEN 3 WHEN 'editor' THEN 2 WHEN 'viewer' THEN 1 ELSE 0 END AS rank
      FROM public.project_member pm
     WHERE pm.project_id = p_project_id
       AND pm.user_id = app.current_user_id()
  ) r
$$;
ALTER FUNCTION app.project_role(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.project_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.project_role(uuid) TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.project_role(uuid) TO rls_definer;

-- 4. 更新 public.project 与 public.project_member、invite、join_request 的 RLS 策略
DROP POLICY IF EXISTS tenant_select ON public.project_member;
CREATE POLICY tenant_select ON public.project_member
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.project_role(project_id) IS NOT NULL
    OR app.member_role(organization_id) = 'admin'
  );

DROP POLICY IF EXISTS tenant_select ON public.project;
CREATE POLICY tenant_select ON public.project
  FOR SELECT TO genealogy_app
  USING (id = ANY (app.visible_project_array()));

DROP POLICY IF EXISTS tenant_update ON public.project;
CREATE POLICY tenant_update ON public.project
  FOR UPDATE TO genealogy_app
  USING (app.project_role(id) IN ('editor', 'admin'))
  WITH CHECK (app.project_role(id) IN ('editor', 'admin'));

DROP POLICY IF EXISTS tenant_delete ON public.project;
CREATE POLICY tenant_delete ON public.project
  FOR DELETE TO genealogy_app
  USING (app.member_role(organization_id) = 'admin');

-- 允许家族管理员查看和插入本家族的邀请与加入申请
DROP POLICY IF EXISTS tenant_select ON public.invite;
CREATE POLICY tenant_select ON public.invite
  FOR SELECT TO genealogy_app
  USING (
    app.member_role(organization_id) = 'admin'
    OR (project_id IS NOT NULL AND app.project_role(project_id) = 'admin')
  );

DROP POLICY IF EXISTS tenant_insert ON public.invite;
CREATE POLICY tenant_insert ON public.invite
  FOR INSERT TO genealogy_app
  WITH CHECK (
    app.member_role(organization_id) = 'admin'
    OR (project_id IS NOT NULL AND app.project_role(project_id) = 'admin')
  );

DROP POLICY IF EXISTS tenant_select ON public.organization_join_request;
CREATE POLICY tenant_select ON public.organization_join_request
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.member_role(organization_id) = 'admin'
    OR (project_id IS NOT NULL AND app.project_role(project_id) = 'admin')
  );

-- 对所有含 project_id 的业务子表升级 RLS，使单家族协作者仅能读写自己被授权家族的数据
DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN
    SELECT DISTINCT c.table_name
      FROM information_schema.columns c
      JOIN information_schema.tables t
        ON t.table_schema = c.table_schema AND t.table_name = c.table_name
     WHERE c.table_schema = 'public'
       AND t.table_type = 'BASE TABLE'
       AND c.column_name = 'project_id'
       AND c.table_name NOT IN ('project_member', 'invite', 'organization_join_request')
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS tenant_select ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_select ON public.%I AS PERMISSIVE FOR SELECT TO genealogy_app USING (project_id = ANY (app.visible_project_array()))',
      tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_insert ON public.%I AS PERMISSIVE FOR INSERT TO genealogy_app WITH CHECK (project_id = ANY (app.visible_project_array()) AND app.project_role(project_id) IN (''editor'', ''admin''))',
      tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_update ON public.%I AS PERMISSIVE FOR UPDATE TO genealogy_app USING (project_id = ANY (app.visible_project_array()) AND app.project_role(project_id) IN (''editor'', ''admin'')) WITH CHECK (project_id = ANY (app.visible_project_array()) AND app.project_role(project_id) IN (''editor'', ''admin''))',
      tbl
    );
    EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public.%I', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_delete ON public.%I AS PERMISSIVE FOR DELETE TO genealogy_app USING (project_id = ANY (app.visible_project_array()) AND app.project_role(project_id) IN (''editor'', ''admin''))',
      tbl
    );
  END LOOP;
END;
$$;

-- 5. 家族协作者管理受控函数
CREATE OR REPLACE FUNCTION app.direct_add_project_member(
  p_project_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_caller uuid;
  v_org_id uuid;
  v_org_status text;
  v_inserted uuid;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT p.organization_id, o.status
    INTO v_org_id, v_org_status
    FROM public.project p
    JOIN public.organization o ON o.id = p.organization_id
   WHERE p.id = p_project_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '家族不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_org_status <> 'active' THEN
    RAISE EXCEPTION '组织已归档，无法写入' USING ERRCODE = 'GX012';
  END IF;
  IF app.project_role(p_project_id) <> 'admin' THEN
    RAISE EXCEPTION '仅管理员可添加家族协作者' USING ERRCODE = 'GX006';
  END IF;

  INSERT INTO public.project_member (project_id, organization_id, user_id, role)
  VALUES (p_project_id, v_org_id, p_target_user_id, p_role)
  ON CONFLICT (project_id, user_id) DO NOTHING
  RETURNING user_id INTO v_inserted;

  RETURN v_inserted IS NOT NULL;
END;
$$;
ALTER FUNCTION app.direct_add_project_member(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.direct_add_project_member(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.direct_add_project_member(uuid, uuid, text) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.update_project_member_role(
  p_project_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_updated uuid;
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF app.project_role(p_project_id) <> 'admin' THEN
    RAISE EXCEPTION '仅管理员可修改家族协作者角色' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.project_member
     SET role = p_role, updated_at = now()
   WHERE project_id = p_project_id AND user_id = p_target_user_id
   RETURNING user_id INTO v_updated;

  RETURN v_updated IS NOT NULL;
END;
$$;
ALTER FUNCTION app.update_project_member_role(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.update_project_member_role(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.update_project_member_role(uuid, uuid, text) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.remove_project_member(
  p_project_id uuid,
  p_target_user_id uuid
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_caller uuid;
  v_deleted uuid;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF v_caller <> p_target_user_id AND app.project_role(p_project_id) <> 'admin' THEN
    RAISE EXCEPTION '仅管理员可移除家族协作者' USING ERRCODE = 'GX006';
  END IF;

  DELETE FROM public.project_member
   WHERE project_id = p_project_id AND user_id = p_target_user_id
   RETURNING user_id INTO v_deleted;

  RETURN v_deleted IS NOT NULL;
END;
$$;
ALTER FUNCTION app.remove_project_member(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.remove_project_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.remove_project_member(uuid, uuid) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.revoke_collaborator_in_org(
  p_org_id uuid,
  p_target_user_id uuid
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_count integer;
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF app.member_role(p_org_id) <> 'admin' THEN
    RAISE EXCEPTION '仅组织管理员可清退协作者' USING ERRCODE = 'GX006';
  END IF;

  DELETE FROM public.project_member
   WHERE organization_id = p_org_id AND user_id = p_target_user_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
ALTER FUNCTION app.revoke_collaborator_in_org(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.revoke_collaborator_in_org(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.revoke_collaborator_in_org(uuid, uuid) TO genealogy_app;

-- 6. 升级 app.accept_invite / app.accept_invite_by_id / app.list_my_pending_invites / app.inspect_invite_target / app.rotate_invite / app.review_join_request 支持 project_id
CREATE OR REPLACE FUNCTION app.accept_invite(p_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_user uuid;
  v_hash bytea;
  v_invite_id uuid;
  v_org uuid;
  v_project uuid;
  v_kind text;
  v_email text;
  v_phone text;
  v_role text;
  v_status text;
  v_expires timestamptz;
  v_max_uses integer;
  v_used_count integer;
  v_require_approval boolean;
  v_user_email text;
  v_user_phone text;
  v_already_member boolean;
  v_next_used integer;
BEGIN
  v_user := app.current_user_id();
  IF v_user IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  v_hash := sha256(convert_to(p_token, 'UTF8'));

  SELECT i.id, i.organization_id, i.project_id, i.kind, i.email, i.phone, i.role,
         i.status, i.expires_at, i.max_uses, i.used_count, i.require_approval
    INTO v_invite_id, v_org, v_project, v_kind, v_email, v_phone, v_role,
         v_status, v_expires, v_max_uses, v_used_count, v_require_approval
    FROM public.invite i
   WHERE i.token_hash = v_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请无效或已过期' USING ERRCODE = 'GX005';
  END IF;

  -- 已是目标作用域成员：幂等返回，不消耗链接次数
  IF v_project IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM public.project_member pm
       WHERE pm.project_id = v_project AND pm.user_id = v_user
    ) OR EXISTS(
      SELECT 1 FROM public.organization_member om
       WHERE om.organization_id = v_org AND om.user_id = v_user
    ) INTO v_already_member;
  ELSE
    SELECT EXISTS(
      SELECT 1 FROM public.organization_member m
       WHERE m.organization_id = v_org AND m.user_id = v_user
    ) INTO v_already_member;
  END IF;

  IF v_already_member THEN
    UPDATE public.organization_member
       SET last_used_at = now()
     WHERE organization_id = v_org AND user_id = v_user;
    RETURN v_org;
  END IF;

  IF v_status = 'accepted' THEN
    RAISE EXCEPTION '邀请已被使用' USING ERRCODE = 'GX010';
  END IF;
  IF v_status = 'revoked' OR v_expires <= now() THEN
    RAISE EXCEPTION '邀请无效或已过期' USING ERRCODE = 'GX005';
  END IF;
  IF v_max_uses IS NOT NULL AND v_used_count >= v_max_uses THEN
    RAISE EXCEPTION '邀请已达使用上限' USING ERRCODE = 'GX010';
  END IF;

  IF v_kind = 'targeted' THEN
    SELECT u.email, u.phone_number
      INTO v_user_email, v_user_phone
      FROM auth."user" u
     WHERE u.id = v_user;

    IF v_phone IS NOT NULL THEN
      IF v_user_phone IS DISTINCT FROM v_phone THEN
        RAISE EXCEPTION '邀请手机号与当前账号绑定的手机号不一致' USING ERRCODE = 'GX009';
      END IF;
    ELSIF v_email IS NOT NULL THEN
      IF lower(coalesce(v_user_email, '')) IS DISTINCT FROM lower(v_email) THEN
        RAISE EXCEPTION '邀请邮箱与当前账号邮箱不一致' USING ERRCODE = 'GX009';
      END IF;
    END IF;
  END IF;

  IF v_kind = 'link' AND v_require_approval THEN
    INSERT INTO public.organization_join_request (
      organization_id, project_id, invite_id, user_id, role, status
    )
    VALUES (v_org, v_project, v_invite_id, v_user, v_role, 'pending')
    ON CONFLICT (
      organization_id,
      coalesce(project_id, '00000000-0000-0000-0000-000000000000'::uuid),
      user_id
    ) WHERE status = 'pending' DO NOTHING;

    RAISE EXCEPTION '加入申请已提交，等待管理员审批' USING ERRCODE = 'GX016';
  END IF;

  IF v_project IS NOT NULL THEN
    INSERT INTO public.project_member (project_id, organization_id, user_id, role)
    VALUES (v_project, v_org, v_user, v_role)
    ON CONFLICT (project_id, user_id) DO NOTHING;
  ELSE
    INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
    VALUES (v_org, v_user, v_role, now())
    ON CONFLICT (organization_id, user_id) DO UPDATE SET last_used_at = now();
  END IF;

  v_next_used := v_used_count + 1;
  UPDATE public.invite
     SET used_count = v_next_used,
         status = CASE
           WHEN v_max_uses IS NOT NULL AND v_next_used >= v_max_uses THEN 'accepted'
           ELSE status
         END,
         accepted_at = CASE
           WHEN v_max_uses IS NOT NULL AND v_next_used >= v_max_uses THEN now()
           ELSE accepted_at
         END,
         updated_at = now()
   WHERE id = v_invite_id;

  RETURN v_org;
END;
$$;
ALTER FUNCTION app.accept_invite(text) OWNER TO rls_definer;

DROP FUNCTION IF EXISTS app.inspect_invite_target(text);
CREATE OR REPLACE FUNCTION app.inspect_invite_target(p_token text)
RETURNS TABLE(
  kind text,
  email text,
  phone text,
  organization_name text,
  project_id uuid,
  project_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_hash bytea;
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  v_hash := sha256(convert_to(p_token, 'UTF8'));
  RETURN QUERY
    SELECT i.kind, i.email, i.phone, o.name, i.project_id, p.name
      FROM public.invite i
      JOIN public.organization o ON o.id = i.organization_id
      LEFT JOIN public.project p ON p.id = i.project_id
     WHERE i.token_hash = v_hash
     LIMIT 1;
END;
$$;
ALTER FUNCTION app.inspect_invite_target(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.inspect_invite_target(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.inspect_invite_target(text) TO genealogy_app;

DROP FUNCTION IF EXISTS app.list_my_pending_invites();
CREATE OR REPLACE FUNCTION app.list_my_pending_invites()
RETURNS TABLE(
  id uuid,
  organization_id uuid,
  organization_name text,
  project_id uuid,
  project_name text,
  email text,
  phone text,
  role text,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_user uuid;
  v_email text;
  v_phone text;
BEGIN
  v_user := app.current_user_id();
  IF v_user IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT u.email, u.phone_number INTO v_email, v_phone
    FROM auth."user" u
   WHERE u.id = v_user;

  RETURN QUERY
    SELECT i.id, i.organization_id, o.name, i.project_id, p.name,
           i.email, i.phone, i.role, i.expires_at, i.created_at
      FROM public.invite i
      JOIN public.organization o ON o.id = i.organization_id
      LEFT JOIN public.project p ON p.id = i.project_id
     WHERE i.kind = 'targeted'
       AND i.status = 'pending'
       AND i.expires_at > now()
       AND o.status = 'active'
       AND (
         (v_phone IS NOT NULL AND i.phone = v_phone)
         OR
         (v_email IS NOT NULL AND lower(v_email) NOT LIKE '%.yunpu.local' AND lower(i.email) = lower(v_email))
       )
       AND NOT (
         (i.project_id IS NULL AND EXISTS (
           SELECT 1 FROM public.organization_member m
            WHERE m.organization_id = i.organization_id AND m.user_id = v_user
         ))
         OR
         (i.project_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM public.project_member pm
            WHERE pm.project_id = i.project_id AND pm.user_id = v_user
         ))
       )
     ORDER BY i.created_at DESC;
END;
$$;
ALTER FUNCTION app.list_my_pending_invites() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_my_pending_invites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_my_pending_invites() TO genealogy_app;

CREATE OR REPLACE FUNCTION app.accept_invite_by_id(p_invite_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_user uuid;
  v_org uuid;
  v_project uuid;
  v_email text;
  v_phone text;
  v_role text;
  v_status text;
  v_expires timestamptz;
  v_user_email text;
  v_user_phone text;
BEGIN
  v_user := app.current_user_id();
  IF v_user IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT i.organization_id, i.project_id, i.email, i.phone, i.role, i.status, i.expires_at
    INTO v_org, v_project, v_email, v_phone, v_role, v_status, v_expires
    FROM public.invite i
   WHERE i.id = p_invite_id AND i.kind = 'targeted'
   FOR UPDATE;

  IF NOT FOUND OR v_status <> 'pending' OR v_expires <= now() THEN
    RAISE EXCEPTION '邀请无效或已过期' USING ERRCODE = 'GX005';
  END IF;

  SELECT u.email, u.phone_number INTO v_user_email, v_user_phone
    FROM auth."user" u
   WHERE u.id = v_user;

  IF v_phone IS NOT NULL AND v_user_phone IS DISTINCT FROM v_phone THEN
    RAISE EXCEPTION '邀请手机号与当前账号不一致' USING ERRCODE = 'GX009';
  END IF;
  IF v_email IS NOT NULL AND lower(coalesce(v_user_email, '')) IS DISTINCT FROM lower(v_email) THEN
    RAISE EXCEPTION '邀请邮箱与当前账号不一致' USING ERRCODE = 'GX009';
  END IF;

  IF v_project IS NOT NULL THEN
    INSERT INTO public.project_member (project_id, organization_id, user_id, role)
    VALUES (v_project, v_org, v_user, v_role)
    ON CONFLICT (project_id, user_id) DO NOTHING;
  ELSE
    INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
    VALUES (v_org, v_user, v_role, now())
    ON CONFLICT (organization_id, user_id) DO UPDATE SET last_used_at = now();
  END IF;

  UPDATE public.invite
     SET status = 'accepted',
         used_count = used_count + 1,
         accepted_at = now(),
         updated_at = now()
   WHERE id = p_invite_id;

  RETURN v_org;
END;
$$;
ALTER FUNCTION app.accept_invite_by_id(uuid) OWNER TO rls_definer;

CREATE OR REPLACE FUNCTION app.rotate_invite(
  p_invite_id uuid,
  p_role text,
  p_token_hash bytea,
  p_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_caller uuid;
  v_org uuid;
  v_project uuid;
  v_allowed boolean;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT i.organization_id, i.project_id INTO v_org, v_project
    FROM public.invite i
   WHERE i.id = p_invite_id AND i.status = 'pending'
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请无效或已失效' USING ERRCODE = 'GX005';
  END IF;

  v_allowed := app.member_role(v_org) = 'admin'
    OR (v_project IS NOT NULL AND app.project_role(v_project) = 'admin');
  IF NOT v_allowed THEN
    RAISE EXCEPTION '仅管理员可操作邀请' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.invite
     SET role = p_role,
         token_hash = p_token_hash,
         expires_at = p_expires_at,
         last_sent_at = now(),
         updated_at = now()
   WHERE id = p_invite_id;
END;
$$;
ALTER FUNCTION app.rotate_invite(uuid, text, bytea, timestamptz) OWNER TO rls_definer;

CREATE OR REPLACE FUNCTION app.review_join_request(
  p_request_id uuid,
  p_approve boolean
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_caller uuid;
  v_org uuid;
  v_project uuid;
  v_invite_id uuid;
  v_target_user uuid;
  v_role text;
  v_status text;
  v_allowed boolean;
  v_max_uses integer;
  v_used_count integer;
  v_next_used integer;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT r.organization_id, r.project_id, r.invite_id, r.user_id, r.role, r.status
    INTO v_org, v_project, v_invite_id, v_target_user, v_role, v_status
    FROM public.organization_join_request r
   WHERE r.id = p_request_id
   FOR UPDATE;

  IF NOT FOUND OR v_status <> 'pending' THEN
    RAISE EXCEPTION '加入申请不存在或已处理' USING ERRCODE = 'GX005';
  END IF;

  v_allowed := app.member_role(v_org) = 'admin'
    OR (v_project IS NOT NULL AND app.project_role(v_project) = 'admin');
  IF NOT v_allowed THEN
    RAISE EXCEPTION '仅管理员可审批加入申请' USING ERRCODE = 'GX006';
  END IF;

  IF p_approve THEN
    IF v_project IS NOT NULL THEN
      INSERT INTO public.project_member (project_id, organization_id, user_id, role)
      VALUES (v_project, v_org, v_target_user, v_role)
      ON CONFLICT (project_id, user_id) DO NOTHING;
    ELSE
      INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
      VALUES (v_org, v_target_user, v_role, now())
      ON CONFLICT (organization_id, user_id) DO NOTHING;
    END IF;

    SELECT i.max_uses, i.used_count
      INTO v_max_uses, v_used_count
      FROM public.invite i
     WHERE i.id = v_invite_id
     FOR UPDATE;

    IF FOUND THEN
      v_next_used := v_used_count + 1;
      UPDATE public.invite
         SET used_count = v_next_used,
             status = CASE
               WHEN v_max_uses IS NOT NULL AND v_next_used >= v_max_uses THEN 'accepted'
               ELSE status
             END,
             accepted_at = CASE
               WHEN v_max_uses IS NOT NULL AND v_next_used >= v_max_uses THEN now()
               ELSE accepted_at
             END,
             updated_at = now()
       WHERE id = v_invite_id;
    END IF;

    UPDATE public.organization_join_request
       SET status = 'approved',
           reviewed_by = v_caller,
           reviewed_at = now(),
           updated_at = now()
     WHERE id = p_request_id;
  ELSE
    UPDATE public.organization_join_request
       SET status = 'rejected',
           reviewed_by = v_caller,
           reviewed_at = now(),
           updated_at = now()
     WHERE id = p_request_id;
  END IF;

  RETURN v_org;
END;
$$;
ALTER FUNCTION app.review_join_request(uuid, boolean) OWNER TO rls_definer;

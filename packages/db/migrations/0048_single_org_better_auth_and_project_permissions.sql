-- ADR-0076: 一人一组织（Better Auth Organization 插件）与极简家族级权限模型
-- 1. 建 Better Auth organization 插件表（auth.organization / auth.member / auth.invitation + auth.session.active_organization_id）
-- 2. 无损迁移存量 public.organization / public.organization_member 数据，并在 auth.member(user_id) 加 UNIQUE 约束
-- 3. 扩展 public.project（deleted_at / public_slug / publish_fields / publish_living）
-- 4. 收口 public.project_member / invite / organization_join_request 为纯家族级（editor | viewer）
-- 5. 重指外键至 auth.organization(id) ON DELETE RESTRICT 并删除旧 public.organization / public.organization_member
-- 6. 重写 RLS 辅助函数、策略与 SECURITY DEFINER 权限函数

-- ============================================================
-- 1. Better Auth organization 插件表
-- ============================================================
CREATE TABLE IF NOT EXISTS auth.organization (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  name text NOT NULL,
  slug text NOT NULL,
  logo text,
  created_at timestamptz NOT NULL DEFAULT now(),
  metadata text
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_auth_organization_slug
  ON auth.organization (slug);

CREATE TABLE IF NOT EXISTS auth.member (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth."user"(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_auth_member_org
  ON auth.member (organization_id);

CREATE TABLE IF NOT EXISTS auth.invitation (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES auth.organization(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text,
  status text NOT NULL DEFAULT 'pending',
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  inviter_id uuid NOT NULL REFERENCES auth."user"(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_auth_invitation_org
  ON auth.invitation (organization_id);

ALTER TABLE auth.session
  ADD COLUMN IF NOT EXISTS active_organization_id uuid;

GRANT USAGE ON SCHEMA auth TO auth_runtime;
GRANT USAGE ON SCHEMA auth TO rls_definer;
GRANT USAGE ON SCHEMA auth TO genealogy_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON auth.organization, auth.member, auth.invitation TO auth_runtime;
GRANT SELECT ON auth.organization, auth.member TO rls_definer;
GRANT SELECT ON auth.organization, auth.member TO genealogy_app;

-- ============================================================
-- 2. 存量数据无损迁移（public.organization* -> auth.organization*）
-- ============================================================
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'organization'
  ) THEN
    -- 2.1 迁移所有组织（保留原 UUID，slug 保证全局唯一）
    INSERT INTO auth.organization (id, name, slug, created_at, metadata)
    SELECT
      o.id,
      o.name,
      'org-' || replace(o.id::text, '-', ''),
      o.created_at,
      jsonb_build_object('status', o.status)::text
    FROM public.organization o
    ON CONFLICT (id) DO NOTHING;

    -- 2.2 为每个有组织成员记录的用户选出唯一主组织（优先本人拥有的活跃组织 → 最早加入的活跃组织 → 最早加入的任意组织）
    IF EXISTS (
      SELECT 1 FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'organization_member'
    ) THEN
      WITH ranked AS (
        SELECT
          om.organization_id,
          om.user_id,
          om.role,
          om.created_at,
          o.owner_user_id,
          row_number() OVER (
            PARTITION BY om.user_id
            ORDER BY
              (o.owner_user_id = om.user_id AND o.status = 'active') DESC,
              (o.status = 'active') DESC,
              (o.owner_user_id = om.user_id) DESC,
              om.created_at ASC,
              om.organization_id ASC
          ) AS rn
        FROM public.organization_member om
        JOIN public.organization o ON o.id = om.organization_id
      )
      INSERT INTO auth.member (id, organization_id, user_id, role, created_at)
      SELECT
        uuidv7(),
        r.organization_id,
        r.user_id,
        CASE
          WHEN r.owner_user_id = r.user_id THEN 'owner'
          WHEN r.role = 'admin' THEN 'admin'
          ELSE 'member'
        END,
        r.created_at
      FROM ranked r
      WHERE r.rn = 1
      ON CONFLICT DO NOTHING;

      -- 2.3 将多组织用户在非主组织的权限无损展开至对应家族的 project_member（admin 降为 editor，不丢访问权）
      WITH ranked AS (
        SELECT
          om.organization_id,
          om.user_id,
          om.role,
          om.created_at,
          o.owner_user_id,
          row_number() OVER (
            PARTITION BY om.user_id
            ORDER BY
              (o.owner_user_id = om.user_id AND o.status = 'active') DESC,
              (o.status = 'active') DESC,
              (o.owner_user_id = om.user_id) DESC,
              om.created_at ASC,
              om.organization_id ASC
          ) AS rn
        FROM public.organization_member om
        JOIN public.organization o ON o.id = om.organization_id
      )
      INSERT INTO public.project_member (project_id, organization_id, user_id, role, created_at, updated_at)
      SELECT
        p.id,
        p.organization_id,
        r.user_id,
        CASE WHEN r.role IN ('admin', 'editor') THEN 'editor' ELSE 'viewer' END,
        r.created_at,
        now()
      FROM ranked r
      JOIN public.project p ON p.organization_id = r.organization_id
      WHERE r.rn > 1
      ON CONFLICT (project_id, user_id) DO NOTHING;
    END IF;
  END IF;

  -- 2.4 为尚无个人组织的用户（如纯协作者）自动补建个人组织与 owner 身份
  INSERT INTO auth.organization (id, name, slug, created_at, metadata)
  SELECT
    u.id,
    COALESCE(NULLIF(btrim(u.name), ''), split_part(u.email, '@', 1)) || '的组织',
    'org-' || replace(u.id::text, '-', ''),
    now(),
    jsonb_build_object('status', 'active')::text
  FROM auth."user" u
  WHERE NOT EXISTS (
    SELECT 1 FROM auth.member m WHERE m.user_id = u.id
  )
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO auth.member (id, organization_id, user_id, role, created_at)
  SELECT
    uuidv7(),
    o.id,
    u.id,
    'owner',
    now()
  FROM auth."user" u
  JOIN auth.organization o ON o.id = u.id
  WHERE NOT EXISTS (
    SELECT 1 FROM auth.member m WHERE m.user_id = u.id
  )
  ON CONFLICT DO NOTHING;
END;
$$;

-- 强制「一人一组织」唯一约束
CREATE UNIQUE INDEX IF NOT EXISTS member_user_id_uniq
  ON auth.member (user_id);

-- ============================================================
-- 3. 扩展 public.project 与收口 public.project_member / invite / join_request
-- ============================================================
ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS public_slug text,
  ADD COLUMN IF NOT EXISTS publish_fields jsonb NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS publish_living boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS project_public_slug_uniq
  ON public.project (public_slug)
  WHERE public_slug IS NOT NULL;

CREATE INDEX IF NOT EXISTS project_org_active_idx
  ON public.project (organization_id)
  WHERE deleted_at IS NULL;

ALTER TABLE public.project_member
  ADD COLUMN IF NOT EXISTS invited_by uuid REFERENCES auth."user"(id) ON DELETE SET NULL;

-- 收口 project_member.role：历史 admin 统一转为 editor，禁止再写入 admin
UPDATE public.project_member
   SET role = 'editor', updated_at = now()
 WHERE role = 'admin';

ALTER TABLE public.project_member
  DROP CONSTRAINT IF EXISTS project_member_role_check;
ALTER TABLE public.project_member
  ADD CONSTRAINT project_member_role_check CHECK (role IN ('editor', 'viewer'));

-- 收口 invite 与 organization_join_request：仅保留家族级（project_id NOT NULL）与 editor | viewer
DELETE FROM public.organization_join_request WHERE project_id IS NULL;
DELETE FROM public.invite WHERE project_id IS NULL;

UPDATE public.invite SET role = 'editor' WHERE role = 'admin';
UPDATE public.organization_join_request SET role = 'editor' WHERE role = 'admin';

ALTER TABLE public.invite
  ALTER COLUMN project_id SET NOT NULL;
ALTER TABLE public.invite
  DROP CONSTRAINT IF EXISTS invite_role_check;
ALTER TABLE public.invite
  ADD CONSTRAINT invite_role_check CHECK (role IN ('editor', 'viewer'));

ALTER TABLE public.organization_join_request
  ALTER COLUMN project_id SET NOT NULL;
ALTER TABLE public.organization_join_request
  DROP CONSTRAINT IF EXISTS organization_join_request_role_check;
ALTER TABLE public.organization_join_request
  ADD CONSTRAINT organization_join_request_role_check CHECK (role IN ('editor', 'viewer'));

DROP INDEX IF EXISTS uq_invite_pending_email;
DROP INDEX IF EXISTS uq_invite_pending_phone;
DROP INDEX IF EXISTS uq_invite_pending_email_org;
DROP INDEX IF EXISTS uq_invite_pending_phone_org;
DROP INDEX IF EXISTS uq_join_request_pending_org_user;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invite_pending_email_project
  ON public.invite (project_id, email)
  WHERE status = 'pending' AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invite_pending_phone_project
  ON public.invite (project_id, phone)
  WHERE status = 'pending' AND phone IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_join_request_pending_project_user
  ON public.organization_join_request (project_id, user_id)
  WHERE status = 'pending';

-- ============================================================
-- 4. 重指外键至 auth.organization(id) ON DELETE RESTRICT 并删除旧组织表
-- ============================================================
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN
    SELECT
      conrelid::regclass AS tbl,
      conname
    FROM pg_constraint
    WHERE confrelid = 'public.organization'::regclass
      AND contype = 'f'
  LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT IF EXISTS %I', rec.tbl, rec.conname);
  END LOOP;
END;
$$;

ALTER TABLE public.project
  ADD CONSTRAINT project_organization_id_auth_org_fk
  FOREIGN KEY (organization_id) REFERENCES auth.organization(id) ON DELETE RESTRICT;

ALTER TABLE public.project_member
  ADD CONSTRAINT project_member_organization_id_auth_org_fk
  FOREIGN KEY (organization_id) REFERENCES auth.organization(id) ON DELETE RESTRICT;

ALTER TABLE public.invite
  ADD CONSTRAINT invite_organization_id_auth_org_fk
  FOREIGN KEY (organization_id) REFERENCES auth.organization(id) ON DELETE RESTRICT;

ALTER TABLE public.organization_join_request
  ADD CONSTRAINT organization_join_request_organization_id_auth_org_fk
  FOREIGN KEY (organization_id) REFERENCES auth.organization(id) ON DELETE RESTRICT;

DROP TABLE IF EXISTS public.organization_member CASCADE;
DROP TABLE IF EXISTS public.organization CASCADE;

-- ============================================================
-- 5. 重写 RLS 辅助函数（改读 auth.member + public.project_member，过滤 deleted_at）
-- ============================================================
CREATE OR REPLACE FUNCTION app.is_org_manager(p_org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM auth.member m
     WHERE m.organization_id = p_org_id
       AND m.user_id = app.current_user_id()
       AND m.role IN ('owner', 'admin')
  )
$$;
ALTER FUNCTION app.is_org_manager(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.is_org_manager(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.is_org_manager(uuid) TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.is_org_manager(uuid) TO rls_definer;

CREATE OR REPLACE FUNCTION app.member_role(p_org uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT CASE
    WHEN m.role IN ('owner', 'admin') THEN 'admin'
    WHEN m.role = 'editor' THEN 'editor'
    WHEN m.role IS NOT NULL THEN 'viewer'
    ELSE NULL
  END
    FROM auth.member m
   WHERE m.organization_id = p_org
     AND m.user_id = app.current_user_id()
   LIMIT 1
$$;
ALTER FUNCTION app.member_role(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.member_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.member_role(uuid) TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.member_role(uuid) TO rls_definer;

CREATE OR REPLACE FUNCTION app.visible_org_array()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT coalesce(array_agg(DISTINCT org_id), '{}'::uuid[])
    FROM (
      SELECT m.organization_id AS org_id
        FROM auth.member m
       WHERE m.user_id = app.current_user_id()
      UNION
      SELECT pm.organization_id AS org_id
        FROM public.project_member pm
        JOIN public.project p ON p.id = pm.project_id
       WHERE pm.user_id = app.current_user_id()
         AND p.deleted_at IS NULL
    ) s
$$;
ALTER FUNCTION app.visible_org_array() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.visible_org_array() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.visible_org_array() TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.visible_org_array() TO rls_definer;

CREATE OR REPLACE FUNCTION app.visible_project_array()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT coalesce(array_agg(DISTINCT p.id), '{}'::uuid[])
    FROM public.project p
   WHERE p.deleted_at IS NULL
     AND (
       EXISTS (
         SELECT 1 FROM auth.member m
          WHERE m.organization_id = p.organization_id
            AND m.user_id = app.current_user_id()
            AND m.role IN ('owner', 'admin')
       )
       OR EXISTS (
         SELECT 1 FROM public.project_member pm
          WHERE pm.project_id = p.id
            AND pm.user_id = app.current_user_id()
       )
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
  SELECT CASE
    WHEN EXISTS (
      SELECT 1
        FROM public.project p
        JOIN auth.member m ON m.organization_id = p.organization_id
       WHERE p.id = p_project_id
         AND p.deleted_at IS NULL
         AND m.user_id = app.current_user_id()
         AND m.role IN ('owner', 'admin')
    ) THEN 'admin'
    ELSE (
      SELECT pm.role
        FROM public.project_member pm
        JOIN public.project p ON p.id = pm.project_id
       WHERE pm.project_id = p_project_id
         AND p.deleted_at IS NULL
         AND pm.user_id = app.current_user_id()
       LIMIT 1
    )
  END
$$;
ALTER FUNCTION app.project_role(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.project_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.project_role(uuid) TO genealogy_app;
GRANT EXECUTE ON FUNCTION app.project_role(uuid) TO rls_definer;

-- ============================================================
-- 6. 更新 public.project / project_member / invite / join_request 的 RLS 策略
-- ============================================================
DROP POLICY IF EXISTS tenant_select ON public.project;
CREATE POLICY tenant_select ON public.project
  FOR SELECT TO genealogy_app
  USING (
    deleted_at IS NULL
    AND (
      app.is_org_manager(organization_id)
      OR id = ANY (app.visible_project_array())
    )
  );

DROP POLICY IF EXISTS tenant_insert ON public.project;
CREATE POLICY tenant_insert ON public.project
  FOR INSERT TO genealogy_app
  WITH CHECK (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_update ON public.project;
CREATE POLICY tenant_update ON public.project
  FOR UPDATE TO genealogy_app
  USING (
    deleted_at IS NULL
    AND (
      app.is_org_manager(organization_id)
      OR app.project_role(id) = 'editor'
    )
  )
  WITH CHECK (
    app.is_org_manager(organization_id)
    OR (deleted_at IS NULL AND app.project_role(id) = 'editor')
  );

DROP POLICY IF EXISTS tenant_delete ON public.project;
CREATE POLICY tenant_delete ON public.project
  FOR DELETE TO genealogy_app
  USING (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_select ON public.project_member;
CREATE POLICY tenant_select ON public.project_member
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.is_org_manager(organization_id)
    OR app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS tenant_select ON public.invite;
CREATE POLICY tenant_select ON public.invite
  FOR SELECT TO genealogy_app
  USING (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_insert ON public.invite;
CREATE POLICY tenant_insert ON public.invite
  FOR INSERT TO genealogy_app
  WITH CHECK (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_update ON public.invite;
CREATE POLICY tenant_update ON public.invite
  FOR UPDATE TO genealogy_app
  USING (app.is_org_manager(organization_id))
  WITH CHECK (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_delete ON public.invite;
CREATE POLICY tenant_delete ON public.invite
  FOR DELETE TO genealogy_app
  USING (app.is_org_manager(organization_id));

DROP POLICY IF EXISTS tenant_select ON public.organization_join_request;
CREATE POLICY tenant_select ON public.organization_join_request
  FOR SELECT TO genealogy_app
  USING (
    user_id = app.current_user_id()
    OR app.is_org_manager(organization_id)
  );

-- ============================================================
-- 7. 更新受控 SECURITY DEFINER 协作与邀请函数（仅组织管理者可 manage_members，仅 editor/viewer）
-- ============================================================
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
  v_inserted uuid;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF p_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION '协作者角色仅支持 editor 或 viewer' USING ERRCODE = 'GX006';
  END IF;

  SELECT p.organization_id
    INTO v_org_id
    FROM public.project p
   WHERE p.id = p_project_id
     AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION '家族不存在' USING ERRCODE = 'GX005';
  END IF;
  IF NOT app.is_org_manager(v_org_id) THEN
    RAISE EXCEPTION '仅家族所有者可管理协作者' USING ERRCODE = 'GX006';
  END IF;

  -- 若目标用户已是该组织管理者，无需重复写入 project_member
  IF EXISTS (
    SELECT 1 FROM auth.member m
     WHERE m.organization_id = v_org_id
       AND m.user_id = p_target_user_id
       AND m.role IN ('owner', 'admin')
  ) THEN
    RETURN false;
  END IF;

  INSERT INTO public.project_member (project_id, organization_id, user_id, role, invited_by)
  VALUES (p_project_id, v_org_id, p_target_user_id, p_role, v_caller)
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
  v_org_id uuid;
  v_updated uuid;
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;
  IF p_role NOT IN ('editor', 'viewer') THEN
    RAISE EXCEPTION '协作者角色仅支持 editor 或 viewer' USING ERRCODE = 'GX006';
  END IF;

  SELECT p.organization_id INTO v_org_id
    FROM public.project p
   WHERE p.id = p_project_id AND p.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT app.is_org_manager(v_org_id) THEN
    RAISE EXCEPTION '仅家族所有者可修改协作者角色' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.project_member
     SET role = p_role, updated_at = now()
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id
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
  v_org_id uuid;
  v_deleted uuid;
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT p.organization_id INTO v_org_id
    FROM public.project p
   WHERE p.id = p_project_id AND p.deleted_at IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  IF NOT app.is_org_manager(v_org_id) THEN
    RAISE EXCEPTION '仅家族所有者可移除协作者' USING ERRCODE = 'GX006';
  END IF;

  DELETE FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id
  RETURNING user_id INTO v_deleted;

  RETURN v_deleted IS NOT NULL;
END;
$$;
ALTER FUNCTION app.remove_project_member(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.remove_project_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.remove_project_member(uuid, uuid) TO genealogy_app;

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
  v_hash := extensions.digest(p_token, 'sha256');
  RETURN QUERY
  SELECT
    i.kind,
    i.email,
    i.phone,
    o.name AS organization_name,
    i.project_id,
    p.name AS project_name
  FROM public.invite i
  JOIN auth.organization o ON o.id = i.organization_id
  JOIN public.project p ON p.id = i.project_id
  WHERE i.token_hash = v_hash
    AND p.deleted_at IS NULL
  LIMIT 1;
END;
$$;
ALTER FUNCTION app.inspect_invite_target(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.inspect_invite_target(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.inspect_invite_target(text) TO genealogy_app;

-- 返回列由 email/phone 改为 inviter_name，PostgreSQL 不允许 CREATE OR REPLACE 改返回类型
DROP FUNCTION IF EXISTS app.list_my_pending_invites();

CREATE OR REPLACE FUNCTION app.list_my_pending_invites()
RETURNS TABLE(
  id uuid,
  organization_id uuid,
  organization_name text,
  project_id uuid,
  project_name text,
  role text,
  inviter_name text,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_phone text;
BEGIN
  v_uid := app.current_user_id();
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT lower(u.email), u.phone_number
    INTO v_email, v_phone
    FROM auth."user" u
   WHERE u.id = v_uid;

  RETURN QUERY
  SELECT
    i.id,
    i.organization_id,
    o.name AS organization_name,
    i.project_id,
    p.name AS project_name,
    i.role,
    inviter.name AS inviter_name,
    i.expires_at,
    i.created_at
  FROM public.invite i
  JOIN auth.organization o ON o.id = i.organization_id
  JOIN public.project p ON p.id = i.project_id
  JOIN auth."user" inviter ON inviter.id = i.invited_by
  WHERE i.status = 'pending'
    AND i.kind = 'targeted'
    AND i.expires_at > now()
    AND p.deleted_at IS NULL
    AND (
      (i.email IS NOT NULL AND lower(i.email) = v_email)
      OR (i.phone IS NOT NULL AND v_phone IS NOT NULL AND i.phone = v_phone)
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.project_member pm
       WHERE pm.project_id = i.project_id AND pm.user_id = v_uid
    )
    AND NOT EXISTS (
      SELECT 1 FROM auth.member m
       WHERE m.organization_id = i.organization_id
         AND m.user_id = v_uid
         AND m.role IN ('owner', 'admin')
    )
  ORDER BY i.created_at DESC;
END;
$$;
ALTER FUNCTION app.list_my_pending_invites() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_my_pending_invites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_my_pending_invites() TO genealogy_app;

CREATE OR REPLACE FUNCTION app.accept_invite(p_token text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_phone text;
  v_hash bytea;
  v_inv public.invite%ROWTYPE;
BEGIN
  v_uid := app.current_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT lower(u.email), u.phone_number
    INTO v_email, v_phone
    FROM auth."user" u
   WHERE u.id = v_uid;

  v_hash := extensions.digest(p_token, 'sha256');
  SELECT * INTO v_inv
    FROM public.invite
   WHERE token_hash = v_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在或已失效' USING ERRCODE = 'GX005';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project p
     WHERE p.id = v_inv.project_id AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION '目标家族不存在或已删除' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.status = 'revoked' THEN
    RAISE EXCEPTION '邀请已被撤销' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '邀请已过期' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION '邀请已被使用' USING ERRCODE = 'GX010';
  END IF;
  IF v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION '邀请次数已达上限' USING ERRCODE = 'GX010';
  END IF;

  IF v_inv.kind = 'targeted' THEN
    IF v_inv.email IS NOT NULL AND lower(v_inv.email) <> COALESCE(v_email, '') THEN
      RAISE EXCEPTION '当前账号邮箱与邀请目标不一致' USING ERRCODE = 'GX009';
    END IF;
    IF v_inv.phone IS NOT NULL AND v_inv.phone <> COALESCE(v_phone, '') THEN
      RAISE EXCEPTION '当前账号手机号与邀请目标不一致' USING ERRCODE = 'GX009';
    END IF;
  END IF;

  IF v_inv.require_approval THEN
    INSERT INTO public.organization_join_request (
      organization_id, project_id, invite_id, user_id, role, status
    )
    VALUES (
      v_inv.organization_id, v_inv.project_id, v_inv.id, v_uid, v_inv.role, 'pending'
    )
    ON CONFLICT DO NOTHING;
    RETURN v_inv.organization_id;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.member m
     WHERE m.organization_id = v_inv.organization_id
       AND m.user_id = v_uid
       AND m.role IN ('owner', 'admin')
  ) THEN
    INSERT INTO public.project_member (project_id, organization_id, user_id, role, invited_by)
    VALUES (v_inv.project_id, v_inv.organization_id, v_uid, v_inv.role, v_inv.invited_by)
    ON CONFLICT (project_id, user_id) DO UPDATE
      SET role = CASE
        WHEN public.project_member.role = 'editor' OR EXCLUDED.role = 'editor' THEN 'editor'
        ELSE 'viewer'
      END,
      updated_at = now();
  END IF;

  UPDATE public.invite
     SET used_count = used_count + 1,
         status = CASE
           WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN 'accepted'
           ELSE status
         END,
         accepted_at = COALESCE(accepted_at, now()),
         updated_at = now()
   WHERE id = v_inv.id;

  RETURN v_inv.organization_id;
END;
$$;
ALTER FUNCTION app.accept_invite(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.accept_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invite(text) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.accept_invite_by_id(p_invite_id uuid)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid;
  v_email text;
  v_phone text;
  v_inv public.invite%ROWTYPE;
BEGIN
  v_uid := app.current_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT lower(u.email), u.phone_number
    INTO v_email, v_phone
    FROM auth."user" u
   WHERE u.id = v_uid;

  SELECT * INTO v_inv
    FROM public.invite
   WHERE id = p_invite_id
   FOR UPDATE;

  IF NOT FOUND OR v_inv.kind <> 'targeted' THEN
    RAISE EXCEPTION '邀请不存在或已失效' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.status <> 'pending' OR v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '邀请已过期或已失效' USING ERRCODE = 'GX005';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.project p
     WHERE p.id = v_inv.project_id AND p.deleted_at IS NULL
  ) THEN
    RAISE EXCEPTION '目标家族不存在或已删除' USING ERRCODE = 'GX005';
  END IF;

  IF v_inv.email IS NOT NULL AND lower(v_inv.email) <> COALESCE(v_email, '') THEN
    RAISE EXCEPTION '当前账号邮箱与邀请目标不一致' USING ERRCODE = 'GX009';
  END IF;
  IF v_inv.phone IS NOT NULL AND v_inv.phone <> COALESCE(v_phone, '') THEN
    RAISE EXCEPTION '当前账号手机号与邀请目标不一致' USING ERRCODE = 'GX009';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM auth.member m
     WHERE m.organization_id = v_inv.organization_id
       AND m.user_id = v_uid
       AND m.role IN ('owner', 'admin')
  ) THEN
    INSERT INTO public.project_member (project_id, organization_id, user_id, role, invited_by)
    VALUES (v_inv.project_id, v_inv.organization_id, v_uid, v_inv.role, v_inv.invited_by)
    ON CONFLICT (project_id, user_id) DO UPDATE
      SET role = CASE
        WHEN public.project_member.role = 'editor' OR EXCLUDED.role = 'editor' THEN 'editor'
        ELSE 'viewer'
      END,
      updated_at = now();
  END IF;

  UPDATE public.invite
     SET used_count = used_count + 1,
         status = 'accepted',
         accepted_at = now(),
         updated_at = now()
   WHERE id = v_inv.id;

  RETURN v_inv.organization_id;
END;
$$;
ALTER FUNCTION app.accept_invite_by_id(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.accept_invite_by_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invite_by_id(uuid) TO genealogy_app;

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
  v_uid uuid;
  v_req public.organization_join_request%ROWTYPE;
BEGIN
  v_uid := app.current_user_id();
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT * INTO v_req
    FROM public.organization_join_request
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND OR v_req.status <> 'pending' THEN
    RAISE EXCEPTION '申请不存在或已处理' USING ERRCODE = 'GX005';
  END IF;
  IF NOT app.is_org_manager(v_req.organization_id) THEN
    RAISE EXCEPTION '仅家族所有者可审批加入申请' USING ERRCODE = 'GX006';
  END IF;

  IF p_approve THEN
    IF NOT EXISTS (
      SELECT 1 FROM auth.member m
       WHERE m.organization_id = v_req.organization_id
         AND m.user_id = v_req.user_id
         AND m.role IN ('owner', 'admin')
    ) THEN
      INSERT INTO public.project_member (project_id, organization_id, user_id, role, invited_by)
      VALUES (v_req.project_id, v_req.organization_id, v_req.user_id, v_req.role, v_uid)
      ON CONFLICT (project_id, user_id) DO UPDATE
        SET role = CASE
          WHEN public.project_member.role = 'editor' OR EXCLUDED.role = 'editor' THEN 'editor'
          ELSE 'viewer'
        END,
        updated_at = now();
    END IF;
  END IF;

  UPDATE public.organization_join_request
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         reviewed_by = v_uid,
         reviewed_at = now(),
         updated_at = now()
   WHERE id = v_req.id;

  RETURN v_req.organization_id;
END;
$$;
ALTER FUNCTION app.review_join_request(uuid, boolean) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.review_join_request(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.review_join_request(uuid, boolean) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.revoke_invite(
  p_invite_id uuid,
  p_reason text DEFAULT 'manual'
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  SELECT i.organization_id INTO v_org_id
    FROM public.invite i
   WHERE i.id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF NOT app.is_org_manager(v_org_id) THEN
    RAISE EXCEPTION '仅家族所有者可撤销邀请' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.invite
     SET status = 'revoked',
         revoked_at = now(),
         updated_at = now()
   WHERE id = p_invite_id
     AND status = 'pending';
END;
$$;
ALTER FUNCTION app.revoke_invite(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.revoke_invite(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.revoke_invite(uuid, text) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.rotate_invite(
  p_invite_id uuid,
  p_new_token_hash bytea,
  p_new_expires_at timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_org_id uuid;
BEGIN
  SELECT i.organization_id INTO v_org_id
    FROM public.invite i
   WHERE i.id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF NOT app.is_org_manager(v_org_id) THEN
    RAISE EXCEPTION '仅家族所有者可重发邀请' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.invite
     SET token_hash = p_new_token_hash,
         expires_at = p_new_expires_at,
         last_sent_at = now(),
         updated_at = now()
   WHERE id = p_invite_id
     AND status = 'pending';
END;
$$;
ALTER FUNCTION app.rotate_invite(uuid, bytea, timestamptz) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.rotate_invite(uuid, bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.rotate_invite(uuid, bytea, timestamptz) TO genealogy_app;

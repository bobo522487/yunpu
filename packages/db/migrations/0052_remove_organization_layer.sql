-- ADR-0078: 彻底移除组织层（Organization）、单表三角色（owner / editor / viewer）与纯 project_id RLS
-- 1. 将 auth.member(owner/admin) 所有权无损回填至 public.project_member(role = 'owner')
-- 2. 将 public.organization_join_request 重命名为 public.project_join_request
-- 3. 从全部业务表移除 organization_id 列，改用纯 project_id 外键与索引
-- 4. 删除 auth.organization / auth.member / auth.invitation 及 auth.session.active_organization_id
-- 5. 重写全部 app.* 辅助函数与 RLS 策略为纯 public.project_member 单表模型

-- =====================================================================
-- 1. 扩充 project_member.role 约束为 ('owner', 'editor', 'viewer') 并回填 owner
-- =====================================================================
ALTER TABLE public.project_member
  DROP CONSTRAINT IF EXISTS ck_project_member_role;

ALTER TABLE public.project_member
  DROP CONSTRAINT IF EXISTS project_member_role_check;

UPDATE public.project_member
   SET role = 'owner'
 WHERE role = 'admin';

DO $$
BEGIN
  IF to_regclass('auth.member') IS NOT NULL THEN
    INSERT INTO public.project_member (
      project_id,
      organization_id,
      user_id,
      role,
      created_at,
      updated_at
    )
    SELECT p.id,
           p.organization_id,
           m.user_id,
           'owner',
           COALESCE(m.created_at, now()),
           now()
      FROM public.project p
      JOIN auth.member m
        ON m.organization_id = p.organization_id
       AND m.role IN ('owner', 'admin')
    ON CONFLICT (project_id, user_id) DO UPDATE
       SET role = 'owner',
           updated_at = now();
  END IF;
END $$;

ALTER TABLE public.project_member
  ADD CONSTRAINT ck_project_member_role
  CHECK (role IN ('owner', 'editor', 'viewer'));

-- =====================================================================
-- 2. 重命名 organization_join_request -> project_join_request
-- =====================================================================
DO $$
BEGIN
  IF to_regclass('public.organization_join_request') IS NOT NULL
     AND to_regclass('public.project_join_request') IS NULL THEN
    ALTER TABLE public.organization_join_request
      RENAME TO project_join_request;
  END IF;
END $$;

-- =====================================================================
-- 3. 清理全部历史组织相关触发器与函数
-- =====================================================================
DROP TRIGGER IF EXISTS trg_reject_archived_org_project ON public.project;
DROP TRIGGER IF EXISTS trg_reject_archived_org_person ON public.person;
DROP TRIGGER IF EXISTS trg_reject_archived_org_person_name ON public.person_name;
DROP TRIGGER IF EXISTS trg_reject_archived_org_person_relation ON public.person_relation;
DROP TRIGGER IF EXISTS trg_reject_archived_org_lineage_projection ON public.lineage_projection;
DROP TRIGGER IF EXISTS trg_reject_archived_org_invite ON public.invite;
DROP TRIGGER IF EXISTS trg_audit_invite_created ON public.invite;

DROP FUNCTION IF EXISTS app.is_org_manager(uuid) CASCADE;
DROP FUNCTION IF EXISTS app.member_role(uuid) CASCADE;
DROP FUNCTION IF EXISTS app.visible_org_array() CASCADE;
DROP FUNCTION IF EXISTS app.create_organization(text) CASCADE;
DROP FUNCTION IF EXISTS app.transfer_organization_ownership(uuid, uuid) CASCADE;
DROP FUNCTION IF EXISTS app.direct_add_member(uuid, uuid, text) CASCADE;
DROP FUNCTION IF EXISTS app.revoke_collaborator_in_org(uuid, uuid) CASCADE;
DROP FUNCTION IF EXISTS app.reject_archived_org_write() CASCADE;
DROP FUNCTION IF EXISTS app.audit_organization_archived() CASCADE;
DROP FUNCTION IF EXISTS app.audit_member_removed() CASCADE;
DROP FUNCTION IF EXISTS app.audit_member_role_changed() CASCADE;
DROP FUNCTION IF EXISTS app.audit_invite_created() CASCADE;
DROP FUNCTION IF EXISTS app.guard_owner_role_admin() CASCADE;
DROP FUNCTION IF EXISTS app.guard_member_self_update() CASCADE;

-- =====================================================================
-- 4. 清理旧 RLS 策略（解除对 organization_id 列的依赖）
-- =====================================================================
DO $$
DECLARE
  pol record;
BEGIN
  FOR pol IN
    SELECT schemaname, tablename, policyname
      FROM pg_policies
     WHERE schemaname = 'public'
  LOOP
    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      pol.policyname,
      pol.schemaname,
      pol.tablename
    );
  END LOOP;
END $$;

-- =====================================================================
-- 5. 移除全部业务表上的 organization_id 列，收敛为纯 project_id 外键
-- =====================================================================
ALTER TABLE public.project_person_binding DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.media_link DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person_event DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.lineage_projection DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person_relation DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person_address DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person_attribute DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person_name DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.person DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.media_asset DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.lineage DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.folder DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.article_lineage_ref DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.article_person_ref DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.book_edition DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.book DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.article_revision DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.article DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.audit_log DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.project_join_request DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.invite DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.project_member DROP COLUMN IF EXISTS organization_id CASCADE;
ALTER TABLE public.project DROP COLUMN IF EXISTS organization_id CASCADE;

-- 补齐纯 project_id -> public.project(id) 外键（原复合外键随 organization_id 级联删除）
DO $$
DECLARE
  tbl text;
  fk_name text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'folder',
    'lineage',
    'media_asset',
    'person',
    'person_name',
    'person_attribute',
    'person_address',
    'person_relation',
    'lineage_projection',
    'person_event',
    'media_link',
    'project_person_binding',
    'article',
    'article_revision',
    'book',
    'book_edition',
    'article_person_ref',
    'article_lineage_ref'
  ]
  LOOP
    fk_name := 'fk_' || tbl || '_project_id';
    IF NOT EXISTS (
      SELECT 1 FROM pg_constraint WHERE conname = fk_name
    ) THEN
      EXECUTE format(
        'ALTER TABLE public.%I ADD CONSTRAINT %I FOREIGN KEY (project_id) REFERENCES public.project(id) ON DELETE CASCADE',
        tbl,
        fk_name
      );
    END IF;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS idx_project_active_updated
  ON public.project (updated_at DESC, id DESC)
  WHERE deleted_at IS NULL;

-- 旧索引是 (project_id, created_at) 升序，重建为 created_at DESC 必须显式删除
DROP INDEX IF EXISTS public.idx_audit_log_project_created;
CREATE INDEX IF NOT EXISTS idx_audit_log_project_created
  ON public.audit_log (project_id, created_at DESC);

-- =====================================================================
-- 6. 删除 Better Auth organization 表与 session.active_organization_id
-- =====================================================================
ALTER TABLE auth.session DROP COLUMN IF EXISTS active_organization_id;
DROP TABLE IF EXISTS auth.invitation CASCADE;
DROP TABLE IF EXISTS auth.member CASCADE;
DROP TABLE IF EXISTS auth.organization CASCADE;

-- =====================================================================
-- 7. 重写纯 project_member 单表辅助函数与谱系触发器函数
-- =====================================================================
CREATE OR REPLACE FUNCTION app.guard_scope_immutable()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF (to_jsonb(NEW) ->> 'project_id') IS DISTINCT FROM (to_jsonb(OLD) ->> 'project_id') THEN
    RAISE EXCEPTION 'scope 不可迁移：project_id 创建后不可修改'
      USING ERRCODE = 'GX002';
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION app.project_role(p_project_id uuid)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT pm.role
    FROM public.project_member pm
    JOIN public.project p ON p.id = pm.project_id
   WHERE pm.project_id = p_project_id
     AND pm.user_id = app.current_user_id()
     AND p.deleted_at IS NULL
   LIMIT 1;
$$;
ALTER FUNCTION app.project_role(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.project_role(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.project_role(uuid) TO genealogy_app, rls_definer;

CREATE OR REPLACE FUNCTION app.visible_project_array()
RETURNS uuid[]
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT COALESCE(array_agg(pm.project_id), ARRAY[]::uuid[])
    FROM public.project_member pm
    JOIN public.project p ON p.id = pm.project_id
   WHERE pm.user_id = app.current_user_id()
     AND p.deleted_at IS NULL;
$$;
ALTER FUNCTION app.visible_project_array() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.visible_project_array() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.visible_project_array() TO genealogy_app, rls_definer;

-- 谱系投影函数移除 organization_id
CREATE OR REPLACE FUNCTION app.lineage_projection_after_person_insert()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  INSERT INTO public.lineage_projection AS lp
    (project_id, person_id, primary_path, generation, updated_at)
  VALUES
    (NEW.project_id, NEW.id, app.lineage_label(NEW.id), 0, clock_timestamp())
  ON CONFLICT (project_id, person_id) DO NOTHING;
  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION app.shift_lineage_subtree(
  p_project uuid,
  p_person uuid,
  p_old_path public.ltree,
  p_old_generation integer,
  p_new_path public.ltree,
  p_new_generation integer
)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF p_new_path IS NOT DISTINCT FROM p_old_path
     AND p_new_generation IS NOT DISTINCT FROM p_old_generation THEN
    RETURN;
  END IF;

  IF p_old_path IS NULL THEN
    INSERT INTO public.lineage_projection AS lp
      (project_id, person_id, primary_path, generation, updated_at)
    VALUES
      (p_project, p_person, p_new_path, p_new_generation, clock_timestamp())
    ON CONFLICT (project_id, person_id) DO UPDATE
       SET primary_path = EXCLUDED.primary_path,
           generation = EXCLUDED.generation,
           updated_at = clock_timestamp()
     WHERE lp.primary_path IS DISTINCT FROM EXCLUDED.primary_path
        OR lp.generation IS DISTINCT FROM EXCLUDED.generation;
    RETURN;
  END IF;

  UPDATE public.lineage_projection AS lp
     SET primary_path = CASE
           WHEN lp.person_id = p_person THEN p_new_path
           ELSE p_new_path || subpath(
             lp.primary_path,
             nlevel(p_old_path),
             nlevel(lp.primary_path) - nlevel(p_old_path)
           )
         END,
         generation = CASE
           WHEN lp.person_id = p_person THEN p_new_generation
           ELSE lp.generation + (p_new_generation - p_old_generation)
         END,
         updated_at = clock_timestamp()
   WHERE lp.project_id = p_project
     AND (
       lp.primary_path::text = p_old_path::text
       OR lp.primary_path <@ p_old_path
     );
END;
$$;

CREATE OR REPLACE FUNCTION app.rebuild_project_lineage(p_project uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
BEGIN
  INSERT INTO public.lineage_projection AS lp
    (project_id, person_id, primary_path, generation, updated_at)
  WITH RECURSIVE ranked_parent AS (
    SELECT DISTINCT ON (r.to_person_id)
           r.to_person_id AS person_id,
           r.from_person_id AS parent_id
      FROM public.person_relation r
     WHERE r.project_id = p_project
       AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
     ORDER BY r.to_person_id,
              CASE r.kind
                WHEN 'biological_parent' THEN 0
                WHEN 'adoptive_parent' THEN 1
                ELSE 2
              END,
              r.from_person_id
  ),
  rebuilt AS (
    SELECT p.id AS person_id,
           app.lineage_label(p.id) AS primary_path,
           0 AS generation
      FROM public.person p
     WHERE p.project_id = p_project
       AND NOT EXISTS (
         SELECT 1 FROM ranked_parent rp WHERE rp.person_id = p.id
       )
    UNION ALL
    SELECT rp.person_id,
           (b.primary_path || app.lineage_label(rp.person_id)),
           b.generation + 1
      FROM ranked_parent rp
      JOIN rebuilt b ON b.person_id = rp.parent_id
     WHERE NOT (b.primary_path @> app.lineage_label(rp.person_id))
  )
  SELECT p_project, r.person_id, r.primary_path, r.generation, clock_timestamp()
    FROM rebuilt r
  ON CONFLICT (project_id, person_id) DO UPDATE
     SET primary_path = EXCLUDED.primary_path,
         generation = EXCLUDED.generation,
         updated_at = clock_timestamp()
   WHERE lp.primary_path IS DISTINCT FROM EXCLUDED.primary_path
      OR lp.generation IS DISTINCT FROM EXCLUDED.generation;
END;
$$;

-- 家族成员与邀请 SECURITY DEFINER 辅助函数（纯 project_id + owner 校验）
-- 旧签名返回 boolean，新签名返回 text；PostgreSQL 不允许 CREATE OR REPLACE 改返回类型
DROP FUNCTION IF EXISTS app.direct_add_project_member(uuid, uuid, text);
CREATE OR REPLACE FUNCTION app.direct_add_project_member(
  p_project_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_existing_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;
  IF app.project_role(p_project_id) <> 'owner' THEN
    RAISE EXCEPTION '仅家族所有者可添加成员' USING ERRCODE = 'GX006';
  END IF;
  IF p_role NOT IN ('owner', 'editor', 'viewer') THEN
    RAISE EXCEPTION '无效的家族成员角色' USING ERRCODE = 'GX002';
  END IF;

  SELECT role INTO v_existing_role
    FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id;

  IF FOUND THEN
    RETURN 'already_member';
  END IF;

  INSERT INTO public.project_member (project_id, user_id, role, invited_by)
  VALUES (p_project_id, p_target_user_id, p_role, v_uid);

  RETURN 'added';
END;
$$;
ALTER FUNCTION app.direct_add_project_member(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.direct_add_project_member(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.direct_add_project_member(uuid, uuid, text) TO genealogy_app;

-- 旧签名返回 boolean，新签名返回 void；PostgreSQL 不允许 CREATE OR REPLACE 改返回类型
DROP FUNCTION IF EXISTS app.update_project_member_role(uuid, uuid, text);
CREATE OR REPLACE FUNCTION app.update_project_member_role(
  p_project_id uuid,
  p_target_user_id uuid,
  p_role text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_current_role text;
  v_owner_count integer;
BEGIN
  IF app.project_role(p_project_id) <> 'owner' THEN
    RAISE EXCEPTION '仅家族所有者可修改成员角色' USING ERRCODE = 'GX006';
  END IF;
  IF p_role NOT IN ('owner', 'editor', 'viewer') THEN
    RAISE EXCEPTION '无效的家族成员角色' USING ERRCODE = 'GX002';
  END IF;

  SELECT role INTO v_current_role
    FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '该用户不是此家族成员' USING ERRCODE = 'GX005';
  END IF;

  IF v_current_role = 'owner' AND p_role <> 'owner' THEN
    SELECT count(*) INTO v_owner_count
      FROM public.project_member
     WHERE project_id = p_project_id
       AND role = 'owner';
    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION '家族至少保留一位所有者，无法降级最后一位所有者' USING ERRCODE = 'GX006';
    END IF;
  END IF;

  UPDATE public.project_member
     SET role = p_role,
         updated_at = now()
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id;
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
  v_current_role text;
  v_owner_count integer;
BEGIN
  IF app.project_role(p_project_id) <> 'owner' THEN
    RAISE EXCEPTION '仅家族所有者可移除成员' USING ERRCODE = 'GX006';
  END IF;

  SELECT role INTO v_current_role
    FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_current_role = 'owner' THEN
    SELECT count(*) INTO v_owner_count
      FROM public.project_member
     WHERE project_id = p_project_id
       AND role = 'owner';
    IF v_owner_count <= 1 THEN
      RAISE EXCEPTION '家族至少保留一位所有者，无法移除最后一位所有者' USING ERRCODE = 'GX006';
    END IF;
  END IF;

  DELETE FROM public.project_person_binding
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id;

  DELETE FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id;

  RETURN true;
END;
$$;
ALTER FUNCTION app.remove_project_member(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.remove_project_member(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.remove_project_member(uuid, uuid) TO genealogy_app;

-- 邀请函数（纯 project_id）
DROP FUNCTION IF EXISTS app.resolve_invite_by_token(text);
CREATE OR REPLACE FUNCTION app.resolve_invite_by_token(p_token text)
RETURNS TABLE (
  invite_id uuid,
  project_id uuid,
  project_name text,
  kind text,
  role text,
  email text,
  phone text,
  status text,
  require_approval boolean,
  max_uses integer,
  used_count integer,
  expires_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT i.id AS invite_id,
         i.project_id,
         p.name AS project_name,
         i.kind,
         i.role,
         i.email,
         i.phone,
         i.status,
         i.require_approval,
         i.max_uses,
         i.used_count,
         i.expires_at
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;
$$;
ALTER FUNCTION app.resolve_invite_by_token(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.resolve_invite_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.resolve_invite_by_token(text) TO genealogy_app;

DROP FUNCTION IF EXISTS app.inspect_invite_target(text);
CREATE OR REPLACE FUNCTION app.inspect_invite_target(p_token text)
RETURNS TABLE (
  project_id uuid,
  project_name text,
  kind text,
  role text,
  status text,
  expires_at timestamptz,
  require_approval boolean,
  target_channel text,
  target_masked text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT i.project_id,
         p.name AS project_name,
         i.kind,
         i.role,
         i.status,
         i.expires_at,
         i.require_approval,
         CASE
           WHEN i.phone IS NOT NULL THEN 'phone'
           WHEN i.email IS NOT NULL THEN 'email'
           ELSE NULL
         END AS target_channel,
         CASE
           WHEN i.phone IS NOT NULL THEN left(i.phone, 3) || '****' || right(i.phone, 4)
           WHEN i.email IS NOT NULL THEN left(split_part(i.email, '@', 1), 2) || '***@' || split_part(i.email, '@', 2)
           ELSE NULL
         END AS target_masked
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;
$$;
ALTER FUNCTION app.inspect_invite_target(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.inspect_invite_target(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.inspect_invite_target(text) TO genealogy_app;

DROP FUNCTION IF EXISTS app.list_my_pending_invites();
CREATE OR REPLACE FUNCTION app.list_my_pending_invites()
RETURNS TABLE (
  id uuid,
  project_id uuid,
  project_name text,
  email text,
  phone text,
  role text,
  expires_at timestamptz,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
  SELECT i.id,
         i.project_id,
         p.name AS project_name,
         i.email,
         i.phone,
         i.role,
         i.expires_at,
         i.created_at
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
    JOIN auth.user u ON u.id = app.current_user_id()
   WHERE i.status = 'pending'
     AND i.kind = 'targeted'
     AND i.expires_at > now()
     AND (
       (i.email IS NOT NULL AND lower(i.email) = lower(u.email))
       OR (i.phone IS NOT NULL AND u.phone_number IS NOT NULL AND i.phone = u.phone_number)
     )
   ORDER BY i.created_at DESC;
$$;
ALTER FUNCTION app.list_my_pending_invites() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_my_pending_invites() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_my_pending_invites() TO genealogy_app;

DROP FUNCTION IF EXISTS app.accept_invite(text);
CREATE OR REPLACE FUNCTION app.accept_invite(p_token text)
RETURNS TABLE (
  outcome text,
  project_id uuid,
  role text,
  join_request_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_user record;
  v_inv record;
  v_req_id uuid;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT email, phone_number INTO v_user
    FROM auth.user
   WHERE id = v_uid;

  SELECT i.* INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   FOR UPDATE OF i;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.status <> 'pending' THEN
    RAISE EXCEPTION '该邀请已被使用或撤销' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '该邀请已过期' USING ERRCODE = 'GX003';
  END IF;
  IF v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses THEN
    RAISE EXCEPTION '该邀请已达到使用次数上限' USING ERRCODE = 'GX003';
  END IF;

  IF v_inv.kind = 'targeted' THEN
    IF v_inv.email IS NOT NULL AND lower(COALESCE(v_user.email, '')) <> lower(v_inv.email) THEN
      RAISE EXCEPTION '该邀请仅限指定邮箱账号使用' USING ERRCODE = 'GX006';
    END IF;
    IF v_inv.phone IS NOT NULL AND COALESCE(v_user.phone_number, '') <> v_inv.phone THEN
      RAISE EXCEPTION '该邀请仅限指定手机号账号使用' USING ERRCODE = 'GX006';
    END IF;
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_member pm
     WHERE pm.project_id = v_inv.project_id AND pm.user_id = v_uid
  ) THEN
    RETURN QUERY SELECT 'already_member'::text, v_inv.project_id, v_inv.role, NULL::uuid;
    RETURN;
  END IF;

  IF v_inv.kind = 'link' AND v_inv.require_approval THEN
    INSERT INTO public.project_join_request (
      project_id, invite_id, user_id, role, status
    )
    VALUES (
      v_inv.project_id, v_inv.id, v_uid, v_inv.role, 'pending'
    )
    ON CONFLICT DO NOTHING
    RETURNING id INTO v_req_id;

    IF v_req_id IS NULL THEN
      SELECT id INTO v_req_id
        FROM public.project_join_request
       WHERE project_id = v_inv.project_id
         AND user_id = v_uid
         AND status = 'pending'
       LIMIT 1;
    END IF;

    RETURN QUERY SELECT 'pending_approval'::text, v_inv.project_id, v_inv.role, v_req_id;
    RETURN;
  END IF;

  INSERT INTO public.project_member (project_id, user_id, role, invited_by)
  VALUES (v_inv.project_id, v_uid, v_inv.role, v_inv.invited_by)
  ON CONFLICT ON CONSTRAINT project_member_pkey DO NOTHING;

  UPDATE public.invite
     SET used_count = used_count + 1,
         accepted_at = COALESCE(accepted_at, now()),
         status = CASE
           WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN 'accepted'
           ELSE status
         END,
         updated_at = now()
   WHERE id = v_inv.id;

  RETURN QUERY SELECT 'joined'::text, v_inv.project_id, v_inv.role, NULL::uuid;
END;
$$;
ALTER FUNCTION app.accept_invite(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.accept_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invite(text) TO genealogy_app;

DROP FUNCTION IF EXISTS app.accept_invite_by_id(uuid);
CREATE OR REPLACE FUNCTION app.accept_invite_by_id(p_invite_id uuid)
RETURNS TABLE (
  outcome text,
  project_id uuid,
  role text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_user record;
  v_inv record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT email, phone_number INTO v_user FROM auth.user WHERE id = v_uid;

  SELECT i.* INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.id = p_invite_id
   FOR UPDATE OF i;

  IF NOT FOUND OR v_inv.kind <> 'targeted' THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_inv.status <> 'pending' OR v_inv.expires_at <= now() THEN
    RAISE EXCEPTION '该邀请已失效' USING ERRCODE = 'GX003';
  END IF;
  IF (v_inv.email IS NOT NULL AND lower(COALESCE(v_user.email, '')) <> lower(v_inv.email))
     OR (v_inv.phone IS NOT NULL AND COALESCE(v_user.phone_number, '') <> v_inv.phone) THEN
    RAISE EXCEPTION '该邀请不属于当前账号' USING ERRCODE = 'GX006';
  END IF;

  INSERT INTO public.project_member (project_id, user_id, role, invited_by)
  VALUES (v_inv.project_id, v_uid, v_inv.role, v_inv.invited_by)
  ON CONFLICT ON CONSTRAINT project_member_pkey DO NOTHING;

  UPDATE public.invite
     SET used_count = used_count + 1,
         accepted_at = now(),
         status = 'accepted',
         updated_at = now()
   WHERE id = v_inv.id;

  RETURN QUERY SELECT 'joined'::text, v_inv.project_id, v_inv.role;
END;
$$;
ALTER FUNCTION app.accept_invite_by_id(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.accept_invite_by_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invite_by_id(uuid) TO genealogy_app;

DROP FUNCTION IF EXISTS app.review_join_request(uuid, boolean);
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
  v_uid uuid := app.current_user_id();
  v_req record;
BEGIN
  SELECT * INTO v_req
    FROM public.project_join_request
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '加入申请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF app.project_role(v_req.project_id) <> 'owner' THEN
    RAISE EXCEPTION '仅家族所有者可审批加入申请' USING ERRCODE = 'GX006';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION '该申请已处理' USING ERRCODE = 'GX003';
  END IF;

  IF p_approve THEN
    INSERT INTO public.project_member (project_id, user_id, role, invited_by)
    VALUES (v_req.project_id, v_req.user_id, v_req.role, v_uid)
    ON CONFLICT (project_id, user_id) DO NOTHING;

    UPDATE public.invite
       SET used_count = used_count + 1,
           status = CASE
             WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN 'accepted'
             ELSE status
           END,
           updated_at = now()
     WHERE id = v_req.invite_id;
  END IF;

  UPDATE public.project_join_request
     SET status = CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
         reviewed_by = v_uid,
         reviewed_at = now(),
         updated_at = now()
   WHERE id = v_req.id;

  RETURN v_req.project_id;
END;
$$;
ALTER FUNCTION app.review_join_request(uuid, boolean) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.review_join_request(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.review_join_request(uuid, boolean) TO genealogy_app;

DROP FUNCTION IF EXISTS app.revoke_invite(uuid, text);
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
  v_project_id uuid;
BEGIN
  SELECT project_id INTO v_project_id
    FROM public.invite
   WHERE id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF app.project_role(v_project_id) <> 'owner' THEN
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

-- 4 参数重载引用已删除的 app.member_role / app.project_role='admin' 旧语义，一并清理
DROP FUNCTION IF EXISTS app.rotate_invite(uuid, text, bytea, timestamptz);
DROP FUNCTION IF EXISTS app.rotate_invite(uuid, bytea, timestamptz);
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
  v_project_id uuid;
BEGIN
  SELECT project_id INTO v_project_id
    FROM public.invite
   WHERE id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF app.project_role(v_project_id) <> 'owner' THEN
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

-- =====================================================================
-- 8. 统一重建全部业务表的纯 project_id RLS 策略
-- =====================================================================
-- public.project
CREATE POLICY tenant_select ON public.project
  FOR SELECT TO genealogy_app
  USING (deleted_at IS NULL AND app.project_role(id) IS NOT NULL);

CREATE POLICY tenant_insert ON public.project
  FOR INSERT TO genealogy_app
  WITH CHECK (app.current_user_id() IS NOT NULL);

CREATE POLICY tenant_update ON public.project
  FOR UPDATE TO genealogy_app
  USING (app.project_role(id) IN ('owner', 'editor'))
  WITH CHECK (
    app.project_role(id) IN ('owner', 'editor')
    OR deleted_at IS NOT NULL
  );

CREATE POLICY tenant_delete ON public.project
  FOR DELETE TO genealogy_app
  USING (app.project_role(id) = 'owner');

-- public.project_member
GRANT SELECT, INSERT, UPDATE, DELETE ON public.project_member TO genealogy_app;
CREATE POLICY tenant_select ON public.project_member
  FOR SELECT TO genealogy_app
  USING (user_id = app.current_user_id() OR app.project_role(project_id) IS NOT NULL);

CREATE POLICY tenant_insert ON public.project_member
  FOR INSERT TO genealogy_app
  WITH CHECK (
    (user_id = app.current_user_id() AND role = 'owner')
    OR app.project_role(project_id) = 'owner'
  );

CREATE POLICY tenant_update ON public.project_member
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) = 'owner')
  WITH CHECK (app.project_role(project_id) = 'owner');

CREATE POLICY tenant_delete ON public.project_member
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) = 'owner');

-- public.project_person_binding
CREATE POLICY tenant_select ON public.project_person_binding
  FOR SELECT TO genealogy_app
  USING (user_id = app.current_user_id() OR app.project_role(project_id) IS NOT NULL);

CREATE POLICY tenant_insert ON public.project_person_binding
  FOR INSERT TO genealogy_app
  WITH CHECK (
    app.project_role(project_id) = 'owner'
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

CREATE POLICY tenant_update ON public.project_person_binding
  FOR UPDATE TO genealogy_app
  USING (
    app.project_role(project_id) = 'owner'
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  )
  WITH CHECK (
    app.project_role(project_id) = 'owner'
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

CREATE POLICY tenant_delete ON public.project_person_binding
  FOR DELETE TO genealogy_app
  USING (
    app.project_role(project_id) = 'owner'
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

-- public.invite & public.project_join_request & public.audit_log
CREATE POLICY tenant_select ON public.invite
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) = 'owner');
CREATE POLICY tenant_insert ON public.invite
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) = 'owner');
CREATE POLICY tenant_update ON public.invite
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) = 'owner')
  WITH CHECK (app.project_role(project_id) = 'owner');

CREATE POLICY tenant_select ON public.project_join_request
  FOR SELECT TO genealogy_app
  USING (user_id = app.current_user_id() OR app.project_role(project_id) = 'owner');
CREATE POLICY tenant_update ON public.project_join_request
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) = 'owner')
  WITH CHECK (app.project_role(project_id) = 'owner');

CREATE POLICY tenant_select ON public.audit_log
  FOR SELECT TO genealogy_app
  USING (project_id IS NOT NULL AND app.project_role(project_id) = 'owner');
CREATE POLICY tenant_insert ON public.audit_log
  FOR INSERT TO genealogy_app
  WITH CHECK (project_id IS NULL OR app.project_role(project_id) IS NOT NULL);

-- 其余全部家族内容表：成员可读，owner/editor 可写
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'folder',
    'lineage',
    'media_asset',
    'person',
    'person_name',
    'person_attribute',
    'person_address',
    'person_relation',
    'lineage_projection',
    'person_event',
    'media_link',
    'article',
    'article_revision',
    'book',
    'book_edition',
    'article_person_ref',
    'article_lineage_ref'
  ]
  LOOP
    EXECUTE format(
      'CREATE POLICY tenant_select ON public.%I FOR SELECT TO genealogy_app USING (app.project_role(project_id) IS NOT NULL)',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_insert ON public.%I FOR INSERT TO genealogy_app WITH CHECK (app.project_role(project_id) IN (''owner'', ''editor''))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_update ON public.%I FOR UPDATE TO genealogy_app USING (app.project_role(project_id) IN (''owner'', ''editor'')) WITH CHECK (app.project_role(project_id) IN (''owner'', ''editor''))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_delete ON public.%I FOR DELETE TO genealogy_app USING (app.project_role(project_id) IN (''owner'', ''editor''))',
      tbl
    );
  END LOOP;
END $$;

-- ADR-0074: 双轨用户邀请（手机号/邮件定向邀请 + 链接/二维码邀请）、已注册精准直加、跨通道核验与加入审批

-- 1. 扩展 public.invite 支持定向邀请（email/phone）与链接邀请（max_uses/used_count/require_approval）
ALTER TABLE public.invite
  ALTER COLUMN email DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'targeted',
  ADD COLUMN IF NOT EXISTS phone text,
  ADD COLUMN IF NOT EXISTS max_uses integer DEFAULT 1,
  ADD COLUMN IF NOT EXISTS used_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS require_approval boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS last_sent_at timestamptz;

ALTER TABLE public.invite
  DROP CONSTRAINT IF EXISTS ck_invite_kind,
  ADD CONSTRAINT ck_invite_kind CHECK (kind IN ('targeted', 'link'));

ALTER TABLE public.invite
  DROP CONSTRAINT IF EXISTS ck_invite_uses,
  ADD CONSTRAINT ck_invite_uses CHECK (
    (max_uses IS NULL OR max_uses > 0) AND used_count >= 0
  );

ALTER TABLE public.invite
  DROP CONSTRAINT IF EXISTS ck_invite_kind_target,
  ADD CONSTRAINT ck_invite_kind_target CHECK (
    (kind = 'targeted' AND ((email IS NOT NULL AND phone IS NULL) OR (email IS NULL AND phone IS NOT NULL)) AND max_uses = 1)
    OR
    (kind = 'link' AND email IS NULL AND phone IS NULL)
  );

DROP INDEX IF EXISTS uq_invite_pending_email;
CREATE UNIQUE INDEX uq_invite_pending_email
  ON public.invite (organization_id, email)
  WHERE status = 'pending' AND email IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_invite_pending_phone
  ON public.invite (organization_id, phone)
  WHERE status = 'pending' AND phone IS NOT NULL;

-- 2. 新增组织加入申请表（链接邀请开启 require_approval 时落库）
CREATE TABLE IF NOT EXISTS public.organization_join_request (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  organization_id uuid NOT NULL REFERENCES public.organization(id) ON DELETE RESTRICT,
  invite_id uuid NOT NULL REFERENCES public.invite(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth."user"(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('admin', 'editor', 'viewer')),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  note text,
  reviewed_by uuid REFERENCES auth."user"(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_join_request_pending_org_user
  ON public.organization_join_request (organization_id, user_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_join_request_org_status
  ON public.organization_join_request (organization_id, status, created_at DESC);

ALTER TABLE public.organization_join_request ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_join_request FORCE ROW LEVEL SECURITY;

CREATE POLICY tenant_select ON public.organization_join_request
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    OR EXISTS (
      SELECT 1 FROM public.organization_member m
       WHERE m.organization_id = organization_join_request.organization_id
         AND m.user_id = app.current_user_id()
         AND m.role = 'admin'
    )
  );

CREATE TRIGGER trg_touch_updated_at
  BEFORE UPDATE ON public.organization_join_request
  FOR EACH ROW EXECUTE FUNCTION app.touch_updated_at();

CREATE TRIGGER trg_guard_scope_immutable
  BEFORE UPDATE ON public.organization_join_request
  FOR EACH ROW EXECUTE FUNCTION app.guard_scope_immutable();

-- 3. 权限补齐：rls_definer 需读写新列及加入申请表；genealogy_app 可查询加入申请与更新邀请重发字段
GRANT UPDATE (role, token_hash, expires_at, used_count, last_sent_at, status, accepted_at, revoked_at, updated_at)
  ON public.invite TO rls_definer;
GRANT SELECT, INSERT, UPDATE ON public.organization_join_request TO rls_definer;
GRANT SELECT ON public.organization_join_request TO genealogy_app;
GRANT SELECT ON auth."user" TO rls_definer;

-- 4. 精确查找已注册用户（仅允许精确邮箱或手机号，禁止模糊搜索防枚举）
CREATE OR REPLACE FUNCTION app.lookup_user_by_identifier(
  p_email text,
  p_phone text
)
RETURNS TABLE(id uuid, name text, email text, phone_number text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
BEGIN
  IF app.current_user_id() IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  IF p_phone IS NOT NULL THEN
    RETURN QUERY
      SELECT u.id, u.name, u.email, u.phone_number
        FROM auth."user" u
       WHERE u.phone_number = p_phone
       LIMIT 1;
    RETURN;
  END IF;

  IF p_email IS NOT NULL THEN
    RETURN QUERY
      SELECT u.id, u.name, u.email, u.phone_number
        FROM auth."user" u
       WHERE lower(u.email) = lower(p_email)
         AND lower(u.email) NOT LIKE '%.yunpu.local'
       LIMIT 1;
    RETURN;
  END IF;
END;
$$;
ALTER FUNCTION app.lookup_user_by_identifier(text, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.lookup_user_by_identifier(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.lookup_user_by_identifier(text, text) TO genealogy_app;

-- 5. 场景二：管理员直接添加已注册用户进入组织
CREATE OR REPLACE FUNCTION app.direct_add_member(
  p_org_id uuid,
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
  v_org_status text;
  v_is_admin boolean;
  v_inserted uuid;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT o.status INTO v_org_status
    FROM public.organization o
   WHERE o.id = p_org_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION '组织不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_org_status <> 'active' THEN
    RAISE EXCEPTION '组织已归档，无法写入' USING ERRCODE = 'GX012';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.organization_member m
     WHERE m.organization_id = p_org_id
       AND m.user_id = v_caller
       AND m.role = 'admin'
  ) INTO v_is_admin;
  IF NOT v_is_admin THEN
    RAISE EXCEPTION '仅管理员可添加成员' USING ERRCODE = 'GX006';
  END IF;

  INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
  VALUES (p_org_id, p_target_user_id, p_role, now())
  ON CONFLICT (organization_id, user_id) DO NOTHING
  RETURNING user_id INTO v_inserted;

  RETURN v_inserted IS NOT NULL;
END;
$$;
ALTER FUNCTION app.direct_add_member(uuid, uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.direct_add_member(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.direct_add_member(uuid, uuid, text) TO genealogy_app;

-- 6. 升级 app.accept_invite：支持定向邀请（邮箱/手机号严格校验）与链接邀请（幂等/配额/需审批）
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

  SELECT i.id, i.organization_id, i.kind, i.email, i.phone, i.role,
         i.status, i.expires_at, i.max_uses, i.used_count, i.require_approval
    INTO v_invite_id, v_org, v_kind, v_email, v_phone, v_role,
         v_status, v_expires, v_max_uses, v_used_count, v_require_approval
    FROM public.invite i
   WHERE i.token_hash = v_hash
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请无效或已过期' USING ERRCODE = 'GX005';
  END IF;

  -- 已是成员：幂等直进工作区，不消耗链接次数
  SELECT EXISTS(
    SELECT 1 FROM public.organization_member m
     WHERE m.organization_id = v_org AND m.user_id = v_user
  ) INTO v_already_member;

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

  -- 定向邀请严格校验目标身份（邮箱或手机号）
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

  -- 链接邀请开启审批：落加入申请并抛 GX016 由服务层转为 pending_approval 响应
  IF v_kind = 'link' AND v_require_approval THEN
    INSERT INTO public.organization_join_request (
      organization_id, invite_id, user_id, role, status
    )
    VALUES (v_org, v_invite_id, v_user, v_role, 'pending')
    ON CONFLICT (organization_id, user_id) WHERE status = 'pending' DO NOTHING;

    RAISE EXCEPTION '加入申请已提交，等待管理员审批' USING ERRCODE = 'GX016';
  END IF;

  INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
  VALUES (v_org, v_user, v_role, now())
  ON CONFLICT (organization_id, user_id) DO UPDATE SET last_used_at = now();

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

-- 7. 查询邀请元信息（仅返回通道类型与脱敏目标，用于跨通道补绑引导）
CREATE OR REPLACE FUNCTION app.inspect_invite_target(p_token text)
RETURNS TABLE(kind text, email text, phone text, organization_name text)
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
    SELECT i.kind, i.email, i.phone, o.name
      FROM public.invite i
      JOIN public.organization o ON o.id = i.organization_id
     WHERE i.token_hash = v_hash
     LIMIT 1;
END;
$$;
ALTER FUNCTION app.inspect_invite_target(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.inspect_invite_target(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.inspect_invite_target(text) TO genealogy_app;

-- 8. 站内「待处理邀请」列表与一键接受
CREATE OR REPLACE FUNCTION app.list_my_pending_invites()
RETURNS TABLE(
  id uuid,
  organization_id uuid,
  organization_name text,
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
    SELECT i.id, i.organization_id, o.name, i.email, i.phone, i.role, i.expires_at, i.created_at
      FROM public.invite i
      JOIN public.organization o ON o.id = i.organization_id
     WHERE i.kind = 'targeted'
       AND i.status = 'pending'
       AND i.expires_at > now()
       AND o.status = 'active'
       AND (
         (v_phone IS NOT NULL AND i.phone = v_phone)
         OR
         (v_email IS NOT NULL AND lower(v_email) NOT LIKE '%.yunpu.local' AND lower(i.email) = lower(v_email))
       )
       AND NOT EXISTS (
         SELECT 1 FROM public.organization_member m
          WHERE m.organization_id = i.organization_id AND m.user_id = v_user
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

  SELECT i.organization_id, i.email, i.phone, i.role, i.status, i.expires_at
    INTO v_org, v_email, v_phone, v_role, v_status, v_expires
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

  INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
  VALUES (v_org, v_user, v_role, now())
  ON CONFLICT (organization_id, user_id) DO UPDATE SET last_used_at = now();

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
REVOKE ALL ON FUNCTION app.accept_invite_by_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.accept_invite_by_id(uuid) TO genealogy_app;

-- 9. 刷新/重发定向邀请（轮换 token、更新角色与有效期）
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
  v_is_admin boolean;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT i.organization_id INTO v_org
    FROM public.invite i
   WHERE i.id = p_invite_id AND i.status = 'pending'
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请无效或已失效' USING ERRCODE = 'GX005';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.organization_member m
     WHERE m.organization_id = v_org AND m.user_id = v_caller AND m.role = 'admin'
  ) INTO v_is_admin;
  IF NOT v_is_admin THEN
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
REVOKE ALL ON FUNCTION app.rotate_invite(uuid, text, bytea, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.rotate_invite(uuid, text, bytea, timestamptz) TO genealogy_app;

-- 10. 审批加入申请（通过 / 拒绝）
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
  v_invite_id uuid;
  v_target_user uuid;
  v_role text;
  v_status text;
  v_is_admin boolean;
  v_max_uses integer;
  v_used_count integer;
  v_next_used integer;
BEGIN
  v_caller := app.current_user_id();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION '缺少已认证用户上下文' USING ERRCODE = 'GX008';
  END IF;

  SELECT r.organization_id, r.invite_id, r.user_id, r.role, r.status
    INTO v_org, v_invite_id, v_target_user, v_role, v_status
    FROM public.organization_join_request r
   WHERE r.id = p_request_id
   FOR UPDATE;

  IF NOT FOUND OR v_status <> 'pending' THEN
    RAISE EXCEPTION '加入申请不存在或已处理' USING ERRCODE = 'GX005';
  END IF;

  SELECT EXISTS(
    SELECT 1 FROM public.organization_member m
     WHERE m.organization_id = v_org AND m.user_id = v_caller AND m.role = 'admin'
  ) INTO v_is_admin;
  IF NOT v_is_admin THEN
    RAISE EXCEPTION '仅管理员可审批加入申请' USING ERRCODE = 'GX006';
  END IF;

  IF p_approve THEN
    INSERT INTO public.organization_member (organization_id, user_id, role, last_used_at)
    VALUES (v_org, v_target_user, v_role, now())
    ON CONFLICT (organization_id, user_id) DO NOTHING;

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
REVOKE ALL ON FUNCTION app.review_join_request(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.review_join_request(uuid, boolean) TO genealogy_app;

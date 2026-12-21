-- Fix: app.preview_invite 匿名调用时报 SQLSTATE 55000 (record "v_req" is not assigned yet)。
-- 根因：v_req 是 record 变量，仅在 v_uid IS NOT NULL（已登录）时 SELECT INTO 赋值；
-- 而 /invites/preview 是公开端点，未登录用户点开邀请链接时 app.current_user_id() 为 NULL，
-- RETURN QUERY 引用该未赋值 record 的字段直接抛错 → 前端显示「服务器内部错误」500。
-- 修复：改用三个显式初始化为 NULL 的标量变量承接 join_request 字段，
-- 匿名时天然为 NULL，已登录行为不变。其余逻辑与 0076 版逐字一致。
DROP FUNCTION IF EXISTS app.preview_invite(text);
CREATE OR REPLACE FUNCTION app.preview_invite(p_token text)
RETURNS TABLE (
  project_id uuid,
  project_name text,
  role text,
  kind text,
  require_approval boolean,
  status text,
  expires_at timestamptz,
  is_expired boolean,
  is_exhausted boolean,
  already_member boolean,
  join_request_id uuid,
  join_request_status text,
  applicant_profile jsonb,
  inviter_display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv record;
  v_proj_name text;
  v_is_member boolean := false;
  v_req_id uuid := NULL;
  v_req_status text := NULL;
  v_req_profile jsonb := NULL;
  v_inviter_name text := NULL;
BEGIN
  SELECT i.*, p.name AS proj_name, p.member_invite_policy AS member_invite_policy
    INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;

  IF v_inv.member_invite_policy = 'disabled'
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_member pm
        WHERE pm.project_id = v_inv.project_id
          AND pm.user_id = v_inv.invited_by
          AND pm.role = 'owner'
     ) THEN
    RAISE EXCEPTION '家族已关闭普通成员邀请，请联系家族所有者' USING ERRCODE = 'GX003';
  END IF;

  v_proj_name := v_inv.proj_name;

  IF v_inv.invited_by IS NOT NULL THEN
    SELECT COALESCE(
      (
        SELECT bp.display_name
          FROM public.project_person_binding ppb
          JOIN public.person bp
            ON bp.id = ppb.person_id
           AND bp.project_id = ppb.project_id
           AND bp.merged_into_id IS NULL
         WHERE ppb.project_id = v_inv.project_id
           AND ppb.user_id = v_inv.invited_by
         LIMIT 1
      ),
      (
        SELECT u.name
          FROM auth.user u
         WHERE u.id = v_inv.invited_by
         LIMIT 1
      )
    ) INTO v_inviter_name;
  END IF;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.project_member pm
       WHERE pm.project_id = v_inv.project_id
         AND pm.user_id = v_uid
    ) INTO v_is_member;

    SELECT jr.id, jr.status, jr.applicant_profile
      INTO v_req_id, v_req_status, v_req_profile
      FROM public.project_join_request jr
     WHERE jr.project_id = v_inv.project_id
       AND jr.user_id = v_uid
     ORDER BY jr.created_at DESC
     LIMIT 1;
  END IF;

  RETURN QUERY SELECT
    v_inv.project_id,
    v_proj_name,
    v_inv.role,
    v_inv.kind,
    v_inv.require_approval,
    v_inv.status,
    v_inv.expires_at,
    (v_inv.expires_at <= now()),
    (v_inv.max_uses IS NOT NULL AND v_inv.used_count >= v_inv.max_uses),
    v_is_member,
    v_req_id,
    v_req_status,
    v_req_profile,
    v_inviter_name;
END;
$$;
ALTER FUNCTION app.preview_invite(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.preview_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.preview_invite(text) TO genealogy_app;

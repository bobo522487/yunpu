-- ADR-0104: 微信小程序统一邀请加入、个人资料采集与双轨认证
-- 1. 为 project_join_request 新增结构化个人资料快照列 applicant_profile jsonb
-- 2. 新增 4 个 SECURITY DEFINER 辅助函数，在受邀人尚未成为家族成员时安全完成：
--    - app.preview_invite(p_token)
--    - app.submit_invite_profile(p_token, p_applicant_profile, p_note)
--    - app.match_invite_phone_candidate(p_token, p_normalized_phone)
--    - app.complete_invite_self_verify(p_token, p_person_id, p_verified_phone, p_wechat_fallback, p_birth_date_structured, p_birth_sort_date, p_birth_place_structured)

ALTER TABLE public.project_join_request
  ADD COLUMN IF NOT EXISTS applicant_profile jsonb;

-- 1. 预览邀请链接（允许匿名或已登录用户查询，仅返回家族名称与邀请状态，不泄露任何谱系人物信息）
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
  applicant_profile jsonb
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
  v_req record;
BEGIN
  SELECT i.*, p.name AS proj_name
    INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请链接无效或不存在' USING ERRCODE = 'GX005';
  END IF;

  v_proj_name := v_inv.proj_name;

  IF v_uid IS NOT NULL THEN
    SELECT EXISTS (
      SELECT 1
        FROM public.project_member pm
       WHERE pm.project_id = v_inv.project_id
         AND pm.user_id = v_uid
    ) INTO v_is_member;

    SELECT jr.id, jr.status, jr.applicant_profile
      INTO v_req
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
    v_req.id,
    v_req.status,
    v_req.applicant_profile;
END;
$$;
ALTER FUNCTION app.preview_invite(text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.preview_invite(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.preview_invite(text) TO genealogy_app;

-- 2. 受邀人提交个人资料，生成或更新待审加入申请
DROP FUNCTION IF EXISTS app.submit_invite_profile(text, jsonb, text);
CREATE OR REPLACE FUNCTION app.submit_invite_profile(
  p_token text,
  p_applicant_profile jsonb,
  p_note text DEFAULT NULL
)
RETURNS TABLE (
  outcome text,
  project_id uuid,
  project_name text,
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

  SELECT i.*, p.name AS proj_name INTO v_inv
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
    RETURN QUERY SELECT 'already_member'::text, v_inv.project_id, v_inv.proj_name, v_inv.role, NULL::uuid;
    RETURN;
  END IF;

  -- 若当前用户已有待审申请，直接更新其个人资料快照与备注；否则新建待审申请
  SELECT jr.id INTO v_req_id
    FROM public.project_join_request jr
   WHERE jr.project_id = v_inv.project_id
     AND jr.user_id = v_uid
     AND jr.status = 'pending'
   FOR UPDATE
   LIMIT 1;

  IF v_req_id IS NOT NULL THEN
    UPDATE public.project_join_request
       SET invite_id = v_inv.id,
           role = v_inv.role,
           applicant_profile = p_applicant_profile,
           note = COALESCE(p_note, note),
           updated_at = now()
     WHERE id = v_req_id;
  ELSE
    INSERT INTO public.project_join_request (
      project_id, invite_id, user_id, role, status, note, applicant_profile
    )
    VALUES (
      v_inv.project_id, v_inv.id, v_uid, v_inv.role, 'pending', p_note, p_applicant_profile
    )
    RETURNING id INTO v_req_id;
  END IF;

  RETURN QUERY SELECT 'pending_approval'::text, v_inv.project_id, v_inv.proj_name, v_inv.role, v_req_id;
END;
$$;
ALTER FUNCTION app.submit_invite_profile(text, jsonb, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.submit_invite_profile(text, jsonb, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.submit_invite_profile(text, jsonb, text) TO genealogy_app;

-- 3. 自助验证：根据手机号匹配目标家族内在世未绑定族人（单人精确匹配才返回 person_id）
DROP FUNCTION IF EXISTS app.match_invite_phone_candidate(text, text);
CREATE OR REPLACE FUNCTION app.match_invite_phone_candidate(
  p_token text,
  p_normalized_phone text
)
RETURNS TABLE (
  match_status text,
  project_id uuid,
  person_id uuid,
  lineage_id uuid,
  display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv record;
  v_total_living int := 0;
  v_unbound_count int := 0;
  v_bound_count int := 0;
  v_match record;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT i.* INTO v_inv
    FROM public.invite i
    JOIN public.project p ON p.id = i.project_id AND p.deleted_at IS NULL
   WHERE i.token_hash = pg_catalog.sha256(convert_to(p_token, 'UTF8'))
   LIMIT 1;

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

  WITH matched_persons AS (
    SELECT DISTINCT p.id, p.lineage_id, p.display_name,
      EXISTS (
        SELECT 1
          FROM public.project_person_binding ppb
         WHERE ppb.project_id = p.project_id
           AND ppb.person_id = p.id
      ) AS is_bound
      FROM public.person p
      JOIN public.person_attribute pa
        ON pa.project_id = p.project_id
       AND pa.person_id = p.id
       AND pa.kind = 'phone'
     WHERE p.project_id = v_inv.project_id
       AND p.merged_into_id IS NULL
       AND p.is_living = true
       AND (
         regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g') = p_normalized_phone
         OR right(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g'), 11) = right(p_normalized_phone, 11)
       )
       AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 11
  )
  SELECT
    count(*)::int,
    count(*) FILTER (WHERE NOT is_bound)::int,
    count(*) FILTER (WHERE is_bound)::int
    INTO v_total_living, v_unbound_count, v_bound_count
    FROM matched_persons;

  IF v_total_living = 0 THEN
    RETURN QUERY SELECT 'not_found'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_unbound_count = 0 AND v_bound_count > 0 THEN
    RETURN QUERY SELECT 'already_bound'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  IF v_unbound_count > 1 THEN
    RETURN QUERY SELECT 'multiple'::text, v_inv.project_id, NULL::uuid, NULL::uuid, NULL::text;
    RETURN;
  END IF;

  SELECT p.id, p.lineage_id, p.display_name
    INTO v_match
    FROM public.person p
    JOIN public.person_attribute pa
      ON pa.project_id = p.project_id
     AND pa.person_id = p.id
     AND pa.kind = 'phone'
   WHERE p.project_id = v_inv.project_id
     AND p.merged_into_id IS NULL
     AND p.is_living = true
     AND NOT EXISTS (
       SELECT 1
         FROM public.project_person_binding ppb
        WHERE ppb.project_id = p.project_id
          AND ppb.person_id = p.id
     )
     AND (
       regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g') = p_normalized_phone
       OR right(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g'), 11) = right(p_normalized_phone, 11)
     )
     AND length(regexp_replace(COALESCE(pa.value_plain, ''), '[^0-9]', '', 'g')) >= 11
   LIMIT 1;

  RETURN QUERY SELECT 'matched'::text, v_inv.project_id, v_match.id, v_match.lineage_id, v_match.display_name;
END;
$$;
ALTER FUNCTION app.match_invite_phone_candidate(text, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.match_invite_phone_candidate(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.match_invite_phone_candidate(text, text) TO genealogy_app;

-- 4. 自助验证确认：单事务原子完成批准加入 + 人物绑定 + 覆盖更新申报资料 + 自动补充手机与微信
DROP FUNCTION IF EXISTS app.complete_invite_self_verify(text, uuid, text, text, jsonb, date, jsonb);
CREATE OR REPLACE FUNCTION app.complete_invite_self_verify(
  p_token text,
  p_person_id uuid,
  p_verified_phone text,
  p_wechat_fallback text DEFAULT NULL,
  p_birth_date_structured jsonb DEFAULT NULL,
  p_birth_sort_date date DEFAULT NULL,
  p_birth_place_structured jsonb DEFAULT NULL
)
RETURNS TABLE (
  project_id uuid,
  project_name text,
  role text,
  person_id uuid,
  lineage_id uuid,
  display_name text,
  join_request_id uuid
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_inv record;
  v_person record;
  v_req record;
  v_profile jsonb;
  v_display_name text;
  v_surname text;
  v_sex text;
  v_gen_word text;
  v_birth_year int;
  v_bio text;
  v_courtesy text;
  v_art text;
  v_edu text;
  v_occ text;
  v_addr text;
  v_wechat text;
  v_phone text;
  v_existing_id uuid;
  v_final_display_name text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT i.*, p.name AS proj_name INTO v_inv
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

  SELECT p.* INTO v_person
    FROM public.person p
   WHERE p.project_id = v_inv.project_id
     AND p.id = p_person_id
     AND p.merged_into_id IS NULL
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '目标族人不存在' USING ERRCODE = 'GX005';
  END IF;
  IF NOT v_person.is_living THEN
    RAISE EXCEPTION '仅可绑定在世族人' USING ERRCODE = 'GX003';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_person_binding ppb
     WHERE ppb.project_id = v_inv.project_id
       AND ppb.person_id = p_person_id
  ) THEN
    RAISE EXCEPTION '该族人已绑定其他账号' USING ERRCODE = 'GX003';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_person_binding ppb
     WHERE ppb.project_id = v_inv.project_id
       AND ppb.user_id = v_uid
  ) THEN
    RAISE EXCEPTION '您已在本家族绑定了其他族人' USING ERRCODE = 'GX003';
  END IF;

  -- 1) 加入家族成员
  INSERT INTO public.project_member (project_id, user_id, role, invited_by)
  VALUES (v_inv.project_id, v_uid, v_inv.role, v_inv.invited_by)
  ON CONFLICT ON CONSTRAINT project_member_pkey DO NOTHING;

  -- 2) 写入人物绑定
  INSERT INTO public.project_person_binding (
    project_id, user_id, person_id, verification_method, bound_by
  )
  VALUES (
    v_inv.project_id, v_uid, p_person_id, 'sms_phone', v_uid
  );

  -- 3) 若存在待审加入申请，标记为已通过并读取 applicant_profile
  SELECT jr.id, jr.applicant_profile INTO v_req
    FROM public.project_join_request jr
   WHERE jr.project_id = v_inv.project_id
     AND jr.user_id = v_uid
     AND jr.status = 'pending'
   FOR UPDATE
   LIMIT 1;

  IF v_req.id IS NOT NULL THEN
    UPDATE public.project_join_request
       SET status = 'approved',
           reviewed_by = v_uid,
           reviewed_at = now(),
           updated_at = now()
     WHERE id = v_req.id;
    v_profile := v_req.applicant_profile;
  ELSE
    v_profile := NULL;
  END IF;

  -- 4) 推进邀请使用计数
  UPDATE public.invite
     SET used_count = used_count + 1,
         accepted_at = COALESCE(accepted_at, now()),
         status = CASE
           WHEN max_uses IS NOT NULL AND used_count + 1 >= max_uses THEN 'accepted'
           ELSE status
         END,
         updated_at = now()
   WHERE id = v_inv.id;

  -- 5) 将申请人提交的新增/变更非空字段以覆盖方式写回该族人档案
  v_display_name := NULLIF(btrim(COALESCE(v_profile->>'displayName', '')), '');
  v_surname := NULLIF(btrim(COALESCE(v_profile->>'surname', '')), '');
  v_sex := NULLIF(btrim(COALESCE(v_profile->>'sex', '')), '');
  v_gen_word := NULLIF(btrim(COALESCE(v_profile->>'generationWord', '')), '');
  v_bio := NULLIF(btrim(COALESCE(v_profile->>'biography', '')), '');
  v_courtesy := NULLIF(btrim(COALESCE(v_profile->>'courtesyName', '')), '');
  v_art := NULLIF(btrim(COALESCE(v_profile->>'artName', '')), '');
  v_edu := NULLIF(btrim(COALESCE(v_profile->>'education', '')), '');
  v_occ := NULLIF(btrim(COALESCE(v_profile->>'occupation', '')), '');
  v_addr := NULLIF(btrim(COALESCE(v_profile->>'currentResidence', '')), '');
  v_phone := COALESCE(NULLIF(btrim(COALESCE(p_verified_phone, '')), ''), NULLIF(btrim(COALESCE(v_profile->>'phone', '')), ''));
  v_wechat := COALESCE(NULLIF(btrim(COALESCE(v_profile->>'wechat', '')), ''), NULLIF(btrim(COALESCE(p_wechat_fallback, '')), ''));

  IF v_profile ? 'birthYear' AND NULLIF(btrim(COALESCE(v_profile->>'birthYear', '')), '') IS NOT NULL THEN
    v_birth_year := (v_profile->>'birthYear')::int;
  ELSE
    v_birth_year := NULL;
  END IF;

  IF v_sex IS NOT NULL AND v_sex NOT IN ('male', 'female', 'other', 'unknown') THEN
    v_sex := NULL;
  END IF;

  UPDATE public.person
     SET display_name = COALESCE(v_display_name, display_name),
         surname = COALESCE(v_surname, surname),
         sex = COALESCE(v_sex, sex),
         generation_word = COALESCE(v_gen_word, generation_word),
         birth_year = COALESCE(v_birth_year, birth_year),
         biography = COALESCE(v_bio, biography),
         version = version + 1,
         updated_at = now()
   WHERE project_id = v_inv.project_id
     AND id = p_person_id
   RETURNING display_name INTO v_final_display_name;

  -- 主姓名同步覆盖
  IF v_display_name IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_inv.project_id
       AND pn.person_id = p_person_id
       AND pn.is_primary = true
     LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name
         SET value = v_display_name,
             surname = COALESCE(v_surname, surname),
             updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, surname, is_primary, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'formal', v_display_name, v_surname, true, 0);
    END IF;
  END IF;

  -- 字 / 号覆盖更新
  IF v_courtesy IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_inv.project_id
       AND pn.person_id = p_person_id
       AND pn.kind = 'courtesy'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_courtesy, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'courtesy', v_courtesy, false, 1);
    END IF;
  END IF;

  IF v_art IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_inv.project_id
       AND pn.person_id = p_person_id
       AND pn.kind = 'art'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_art, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'art', v_art, false, 2);
    END IF;
  END IF;

  -- 出生事件（日期/出生地）覆盖更新
  IF p_birth_date_structured IS NOT NULL OR p_birth_place_structured IS NOT NULL THEN
    SELECT pe.id INTO v_existing_id
      FROM public.person_event pe
     WHERE pe.project_id = v_inv.project_id
       AND pe.person_id = p_person_id
       AND pe.type = 'birth'
     ORDER BY pe.sort_order ASC, pe.created_at ASC
     LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_event
         SET structured_date = COALESCE(p_birth_date_structured, structured_date),
             sort_date = COALESCE(p_birth_sort_date, sort_date),
             structured_place = COALESCE(p_birth_place_structured, structured_place),
             updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_event (
        project_id, person_id, type, structured_date, sort_date, structured_place, visibility, origin, sort_order
      )
      VALUES (
        v_inv.project_id, p_person_id, 'birth', p_birth_date_structured, p_birth_sort_date, p_birth_place_structured, 'clan', 'asserted', 0
      );
    END IF;
  END IF;

  -- 扩展属性覆盖更新（education_level / occupation / address / phone / wechat）
  IF v_edu IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'education_level'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_edu, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'education_level', v_edu, 'clan', 'asserted', 0);
    END IF;
  END IF;

  IF v_occ IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'occupation'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_occ, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'occupation', v_occ, 'clan', 'asserted', 0);
    END IF;
  END IF;

  IF v_addr IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'address'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_addr, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'address', v_addr, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  IF v_phone IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'phone'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_phone, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'phone', v_phone, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  IF v_wechat IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'wechat'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_wechat, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'wechat', v_wechat, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  RETURN QUERY SELECT
    v_inv.project_id,
    v_inv.proj_name,
    v_inv.role,
    p_person_id,
    v_person.lineage_id,
    COALESCE(v_final_display_name, v_person.display_name),
    v_req.id;
END;
$$;
ALTER FUNCTION app.complete_invite_self_verify(text, uuid, text, text, jsonb, date, jsonb) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.complete_invite_self_verify(text, uuid, text, text, jsonb, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.complete_invite_self_verify(text, uuid, text, text, jsonb, date, jsonb) TO genealogy_app;

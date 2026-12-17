-- ADR-0104 修订：
-- 1. public.person_name.kind 扩展支持 GEDCOM 7.0 `aka`（「别名」，对应 `2 TYPE AKA`）
-- 2. 升级 app.complete_invite_self_verify 支持将邀请申报表单的 alias（别名）与 email（邮箱）覆盖写回人物档案

ALTER TABLE public.person_name
  DROP CONSTRAINT IF EXISTS ck_person_name_kind;

ALTER TABLE public.person_name
  ADD CONSTRAINT ck_person_name_kind
  CHECK (kind IN ('formal', 'aka', 'courtesy', 'art', 'milk', 'genealogy', 'posthumous', 'former', 'other'));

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
  v_alias text;
  v_courtesy text;
  v_art text;
  v_edu text;
  v_occ text;
  v_email text;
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
  v_alias := NULLIF(btrim(COALESCE(v_profile->>'alias', '')), '');
  v_courtesy := NULLIF(btrim(COALESCE(v_profile->>'courtesyName', '')), '');
  v_art := NULLIF(btrim(COALESCE(v_profile->>'artName', '')), '');
  v_edu := NULLIF(btrim(COALESCE(v_profile->>'education', '')), '');
  v_occ := NULLIF(btrim(COALESCE(v_profile->>'occupation', '')), '');
  v_email := NULLIF(btrim(COALESCE(v_profile->>'email', '')), '');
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

  -- 别名 / 字 / 号覆盖更新
  IF v_alias IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_inv.project_id
       AND pn.person_id = p_person_id
       AND pn.kind = 'aka'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_alias, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'aka', v_alias, false, 3);
    END IF;
  END IF;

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

  -- 扩展属性覆盖更新（education_level / occupation / email / address / phone / wechat）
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

  IF v_email IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id
      FROM public.person_attribute pa
     WHERE pa.project_id = v_inv.project_id AND pa.person_id = p_person_id AND pa.kind = 'email'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_email, updated_at = now()
       WHERE project_id = v_inv.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_inv.project_id, p_person_id, 'email', v_email, 'editors_only', 'asserted', 0);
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

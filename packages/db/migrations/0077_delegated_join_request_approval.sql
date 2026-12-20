-- ADR-0136 Phase 2: 直系委托审批（核心家庭 + 直系后代强校验与原邀请人审核）
-- 1. public.project_join_request 新增 inviter_select RLS，允许邀请人查看经由自己链接提交的加入申请
-- 2. app.list_delegated_unbound_relatives(p_project_id, p_self_person_id): 单一真源计算核心家庭 + 直系后代中在世未绑定族人
-- 3. app.delegated_approve_join_request(...): SECURITY DEFINER 原子完成范围校验、入族、绑定、资料写回与审计留痕
-- 4. app.delegated_reject_join_request(p_request_id): SECURITY DEFINER 拒绝本人发出的待审加入申请

DROP POLICY IF EXISTS inviter_select ON public.project_join_request;
CREATE POLICY inviter_select ON public.project_join_request
  FOR SELECT TO genealogy_app
  USING (
    EXISTS (
      SELECT 1
        FROM public.invite i
       WHERE i.id = project_join_request.invite_id
         AND i.invited_by = app.current_user_id()
    )
  );

-- 单一真源：计算指定人物的「核心家庭 + 直系后代」中在世且未绑定账号的族人集合
DROP FUNCTION IF EXISTS app.list_delegated_unbound_relatives(uuid, uuid);
CREATE OR REPLACE FUNCTION app.list_delegated_unbound_relatives(
  p_project_id uuid,
  p_self_person_id uuid
)
RETURNS TABLE (
  person_id uuid,
  display_name text,
  sex text,
  generation int,
  lineage_id uuid,
  lineage_name text,
  relation_label text,
  sort_rank int
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
  WITH parent_kinds AS (
    SELECT unnest(ARRAY[
      'biological_parent',
      'adoptive_parent',
      'ritual_heir',
      'step_parent',
      'foster_parent'
    ]::text[]) AS kind
  ),
  spouse_kinds AS (
    SELECT unnest(ARRAY['spouse', 'partner']::text[]) AS kind
  ),
  -- 1. 配偶
  spouses AS (
    SELECT
      CASE
        WHEN pr.from_person_id = p_self_person_id THEN pr.to_person_id
        ELSE pr.from_person_id
      END AS pid,
      '配偶'::text AS relation_label,
      1 AS sort_rank
    FROM public.person_relation pr
    JOIN spouse_kinds sk ON sk.kind = pr.kind
    WHERE pr.project_id = p_project_id
      AND (pr.from_person_id = p_self_person_id OR pr.to_person_id = p_self_person_id)
  ),
  -- 2. 父母
  parents AS (
    SELECT
      pr.from_person_id AS pid,
      '父母'::text AS relation_label,
      2 AS sort_rank
    FROM public.person_relation pr
    JOIN parent_kinds pk ON pk.kind = pr.kind
    WHERE pr.project_id = p_project_id
      AND pr.to_person_id = p_self_person_id
  ),
  -- 3. 直系儿女（1 跳）
  direct_children AS (
    SELECT
      pr.to_person_id AS pid,
      '儿女'::text AS relation_label,
      3 AS sort_rank
    FROM public.person_relation pr
    JOIN parent_kinds pk ON pk.kind = pr.kind
    WHERE pr.project_id = p_project_id
      AND pr.from_person_id = p_self_person_id
  ),
  -- 4. 亲兄弟姐妹（与本人共享至少一位父母）
  siblings AS (
    SELECT
      pr.to_person_id AS pid,
      '兄妹'::text AS relation_label,
      4 AS sort_rank
    FROM public.person_relation pr
    JOIN parent_kinds pk ON pk.kind = pr.kind
    JOIN parents pa ON pa.pid = pr.from_person_id
    WHERE pr.project_id = p_project_id
      AND pr.to_person_id <> p_self_person_id
  ),
  -- 5. 直系后代（通过 ltree primary_path 从本人及直系儿女向下覆盖，兼容外姓依附配偶）
  descendant_roots AS (
    SELECT lp.primary_path AS root_path
    FROM public.lineage_projection lp
    WHERE lp.project_id = p_project_id
      AND lp.person_id = p_self_person_id
      AND lp.primary_path IS NOT NULL
    UNION
    SELECT lp.primary_path AS root_path
    FROM public.lineage_projection lp
    JOIN direct_children dc ON dc.pid = lp.person_id
    WHERE lp.project_id = p_project_id
      AND lp.primary_path IS NOT NULL
  ),
  all_descendants AS (
    SELECT
      lp.person_id AS pid,
      '直系后代'::text AS relation_label,
      5 AS sort_rank
    FROM public.lineage_projection lp
    JOIN descendant_roots dr
      ON lp.primary_path <@ dr.root_path
    WHERE lp.project_id = p_project_id
      AND lp.person_id <> p_self_person_id
  ),
  -- 6. 直系后代的配偶
  descendant_spouses AS (
    SELECT
      CASE
        WHEN pr.from_person_id = d.pid THEN pr.to_person_id
        ELSE pr.from_person_id
      END AS pid,
      '后代配偶'::text AS relation_label,
      6 AS sort_rank
    FROM (
      SELECT pid FROM direct_children
      UNION
      SELECT pid FROM all_descendants
    ) d
    JOIN public.person_relation pr
      ON pr.project_id = p_project_id
     AND (pr.from_person_id = d.pid OR pr.to_person_id = d.pid)
    JOIN spouse_kinds sk ON sk.kind = pr.kind
  ),
  combined AS (
    SELECT pid, relation_label, sort_rank FROM spouses
    UNION ALL
    SELECT pid, relation_label, sort_rank FROM parents
    UNION ALL
    SELECT pid, relation_label, sort_rank FROM direct_children
    UNION ALL
    SELECT pid, relation_label, sort_rank FROM siblings
    UNION ALL
    SELECT pid, relation_label, sort_rank FROM all_descendants
    UNION ALL
    SELECT pid, relation_label, sort_rank FROM descendant_spouses
  ),
  deduped AS (
    SELECT DISTINCT ON (pid)
      pid,
      relation_label,
      sort_rank
    FROM combined
    WHERE pid <> p_self_person_id
    ORDER BY pid, sort_rank ASC
  )
  SELECT
    p.id AS person_id,
    p.display_name,
    p.sex,
    lp.generation,
    p.lineage_id,
    l.name AS lineage_name,
    d.relation_label,
    d.sort_rank
  FROM deduped d
  JOIN public.person p
    ON p.project_id = p_project_id
   AND p.id = d.pid
   AND p.merged_into_id IS NULL
   AND p.is_living = true
  LEFT JOIN public.lineage l
    ON l.project_id = p_project_id
   AND l.id = p.lineage_id
  LEFT JOIN public.lineage_projection lp
    ON lp.project_id = p_project_id
   AND lp.person_id = p.id
  WHERE NOT EXISTS (
    SELECT 1
      FROM public.project_person_binding ppb
     WHERE ppb.project_id = p_project_id
       AND ppb.person_id = p.id
  )
  ORDER BY d.sort_rank ASC, COALESCE(lp.generation, 9999) ASC, p.display_name ASC;
$$;
ALTER FUNCTION app.list_delegated_unbound_relatives(uuid, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_delegated_unbound_relatives(uuid, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_delegated_unbound_relatives(uuid, uuid) TO genealogy_app;

-- 直系委托审批：同意并绑定至核心家庭/直系后代范围内的已有在世未绑定族人
DROP FUNCTION IF EXISTS app.delegated_approve_join_request(uuid, uuid, text, text, jsonb, date, jsonb);
CREATE OR REPLACE FUNCTION app.delegated_approve_join_request(
  p_request_id uuid,
  p_person_id uuid,
  p_phone_fallback text DEFAULT NULL,
  p_wechat_fallback text DEFAULT NULL,
  p_birth_date_structured jsonb DEFAULT NULL,
  p_birth_sort_date date DEFAULT NULL,
  p_birth_place_structured jsonb DEFAULT NULL
)
RETURNS TABLE (
  project_id uuid,
  person_id uuid,
  display_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_req record;
  v_inv record;
  v_policy text;
  v_self_person_id uuid;
  v_person record;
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

  SELECT * INTO v_req
    FROM public.project_join_request
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '加入申请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION '该申请已处理' USING ERRCODE = 'GX003';
  END IF;

  SELECT p.member_invite_policy INTO v_policy
    FROM public.project p
   WHERE p.id = v_req.project_id
     AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION '家族不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_policy <> 'delegated_approval' THEN
    RAISE EXCEPTION '当前家族未开启直系委托审批，请联系家族所有者审核' USING ERRCODE = 'GX006';
  END IF;

  SELECT * INTO v_inv
    FROM public.invite
   WHERE id = v_req.invite_id
   FOR UPDATE;

  IF NOT FOUND OR v_inv.invited_by <> v_uid THEN
    RAISE EXCEPTION '仅原邀请人可委托审批本人发出的邀请申请' USING ERRCODE = 'GX006';
  END IF;

  SELECT ppb.person_id INTO v_self_person_id
    FROM public.project_person_binding ppb
   WHERE ppb.project_id = v_req.project_id
     AND ppb.user_id = v_uid
   LIMIT 1;

  IF v_self_person_id IS NULL THEN
    RAISE EXCEPTION '请先完成本人身份绑定后再审批亲友申请' USING ERRCODE = 'GX006';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM app.list_delegated_unbound_relatives(v_req.project_id, v_self_person_id) r
     WHERE r.person_id = p_person_id
  ) THEN
    RAISE EXCEPTION '目标族人不在您的直系近亲可审批范围内，请交由家族所有者审批' USING ERRCODE = 'GX006';
  END IF;

  SELECT p.* INTO v_person
    FROM public.person p
   WHERE p.project_id = v_req.project_id
     AND p.id = p_person_id
     AND p.merged_into_id IS NULL
   FOR UPDATE;

  IF NOT FOUND OR NOT v_person.is_living THEN
    RAISE EXCEPTION '目标族人不存在或非在世状态' USING ERRCODE = 'GX003';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_person_binding ppb
     WHERE ppb.project_id = v_req.project_id
       AND ppb.person_id = p_person_id
  ) THEN
    RAISE EXCEPTION '该族人已绑定其他账号' USING ERRCODE = 'GX003';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.project_person_binding ppb
     WHERE ppb.project_id = v_req.project_id
       AND ppb.user_id = v_req.user_id
  ) THEN
    RAISE EXCEPTION '该申请人已在本家族绑定其他族人' USING ERRCODE = 'GX003';
  END IF;

  -- 1) 批准加入家族（强制 viewer）
  INSERT INTO public.project_member (project_id, user_id, role, invited_by)
  VALUES (v_req.project_id, v_req.user_id, 'viewer', v_uid)
  ON CONFLICT ON CONSTRAINT project_member_pkey DO NOTHING;

  -- 2) 写入人物绑定
  INSERT INTO public.project_person_binding (
    project_id, user_id, person_id, verification_method, bound_by
  )
  VALUES (
    v_req.project_id, v_req.user_id, p_person_id, 'direct', v_uid
  );

  -- 3) 标记申请为已通过
  UPDATE public.project_join_request
     SET status = 'approved',
         reviewed_by = v_uid,
         reviewed_at = now(),
         updated_at = now()
   WHERE id = v_req.id;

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

  -- 5) 覆盖写回申请人提交的非空字段（与 ADR-0104 一致）
  v_profile := v_req.applicant_profile;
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
  v_phone := COALESCE(NULLIF(btrim(COALESCE(v_profile->>'phone', '')), ''), NULLIF(btrim(COALESCE(p_phone_fallback, '')), ''));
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
   WHERE project_id = v_req.project_id
     AND id = p_person_id
   RETURNING display_name INTO v_final_display_name;

  IF v_display_name IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_req.project_id
       AND pn.person_id = p_person_id
       AND pn.is_primary = true
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name
         SET value = v_display_name,
             surname = COALESCE(v_surname, surname),
             updated_at = now()
       WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, surname, is_primary, sort_order)
      VALUES (v_req.project_id, p_person_id, 'formal', v_display_name, v_surname, true, 0);
    END IF;
  END IF;

  IF v_alias IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_req.project_id AND pn.person_id = p_person_id AND pn.kind = 'aka'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_alias, updated_at = now()
       WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_req.project_id, p_person_id, 'aka', v_alias, false, 3);
    END IF;
  END IF;

  IF v_courtesy IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_req.project_id AND pn.person_id = p_person_id AND pn.kind = 'courtesy'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_courtesy, updated_at = now()
       WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_req.project_id, p_person_id, 'courtesy', v_courtesy, false, 1);
    END IF;
  END IF;

  IF v_art IS NOT NULL THEN
    SELECT pn.id INTO v_existing_id
      FROM public.person_name pn
     WHERE pn.project_id = v_req.project_id AND pn.person_id = p_person_id AND pn.kind = 'art'
     LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_name SET value = v_art, updated_at = now()
       WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_name (project_id, person_id, kind, value, is_primary, sort_order)
      VALUES (v_req.project_id, p_person_id, 'art', v_art, false, 2);
    END IF;
  END IF;

  IF p_birth_date_structured IS NOT NULL OR p_birth_place_structured IS NOT NULL THEN
    SELECT pe.id INTO v_existing_id
      FROM public.person_event pe
     WHERE pe.project_id = v_req.project_id AND pe.person_id = p_person_id AND pe.type = 'birth'
     ORDER BY pe.sort_order ASC, pe.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_event
         SET structured_date = COALESCE(p_birth_date_structured, structured_date),
             sort_date = COALESCE(p_birth_sort_date, sort_date),
             structured_place = COALESCE(p_birth_place_structured, structured_place),
             updated_at = now()
       WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_event (
        project_id, person_id, type, structured_date, sort_date, structured_place, visibility, origin, sort_order
      )
      VALUES (
        v_req.project_id, p_person_id, 'birth', p_birth_date_structured, p_birth_sort_date, p_birth_place_structured, 'clan', 'asserted', 0
      );
    END IF;
  END IF;

  IF v_edu IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'education_level'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_edu, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'education_level', v_edu, 'clan', 'asserted', 0);
    END IF;
  END IF;

  IF v_occ IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'occupation'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_occ, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'occupation', v_occ, 'clan', 'asserted', 0);
    END IF;
  END IF;

  IF v_email IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'email'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_email, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'email', v_email, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  IF v_addr IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'address'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_addr, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'address', v_addr, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  IF v_phone IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'phone'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_phone, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'phone', v_phone, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  IF v_wechat IS NOT NULL THEN
    SELECT pa.id INTO v_existing_id FROM public.person_attribute pa
     WHERE pa.project_id = v_req.project_id AND pa.person_id = p_person_id AND pa.kind = 'wechat'
     ORDER BY pa.sort_order ASC, pa.created_at ASC LIMIT 1;
    IF v_existing_id IS NOT NULL THEN
      UPDATE public.person_attribute SET value_plain = v_wechat, updated_at = now() WHERE project_id = v_req.project_id AND id = v_existing_id;
    ELSE
      INSERT INTO public.person_attribute (project_id, person_id, kind, value_plain, visibility, origin, sort_order)
      VALUES (v_req.project_id, p_person_id, 'wechat', v_wechat, 'editors_only', 'asserted', 0);
    END IF;
  END IF;

  -- 6) 审计留痕
  INSERT INTO public.audit_log (
    project_id, actor_user_id, action, entity_type, entity_id, payload
  )
  VALUES (
    v_req.project_id,
    v_uid,
    'person.bind',
    'person',
    p_person_id,
    jsonb_build_object(
      'delegatedApproval', true,
      'joinRequestId', v_req.id,
      'applicantUserId', v_req.user_id,
      'personId', p_person_id
    )
  );

  RETURN QUERY SELECT
    v_req.project_id,
    p_person_id,
    COALESCE(v_final_display_name, v_person.display_name);
END;
$$;
ALTER FUNCTION app.delegated_approve_join_request(uuid, uuid, text, text, jsonb, date, jsonb) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.delegated_approve_join_request(uuid, uuid, text, text, jsonb, date, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.delegated_approve_join_request(uuid, uuid, text, text, jsonb, date, jsonb) TO genealogy_app;

-- 直系委托审批：拒绝本人发出的待审加入申请
DROP FUNCTION IF EXISTS app.delegated_reject_join_request(uuid);
CREATE OR REPLACE FUNCTION app.delegated_reject_join_request(
  p_request_id uuid
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_uid uuid := app.current_user_id();
  v_req record;
  v_inv record;
  v_policy text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;

  SELECT * INTO v_req
    FROM public.project_join_request
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION '加入申请不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_req.status <> 'pending' THEN
    RAISE EXCEPTION '该申请已处理' USING ERRCODE = 'GX003';
  END IF;

  SELECT p.member_invite_policy INTO v_policy
    FROM public.project p
   WHERE p.id = v_req.project_id
     AND p.deleted_at IS NULL;

  IF NOT FOUND THEN
    RAISE EXCEPTION '家族不存在' USING ERRCODE = 'GX005';
  END IF;
  IF v_policy <> 'delegated_approval' THEN
    RAISE EXCEPTION '当前家族未开启直系委托审批，请联系家族所有者审核' USING ERRCODE = 'GX006';
  END IF;

  SELECT * INTO v_inv
    FROM public.invite
   WHERE id = v_req.invite_id;

  IF NOT FOUND OR v_inv.invited_by <> v_uid THEN
    RAISE EXCEPTION '仅原邀请人可拒绝本人发出的邀请申请' USING ERRCODE = 'GX006';
  END IF;

  UPDATE public.project_join_request
     SET status = 'rejected',
         reviewed_by = v_uid,
         reviewed_at = now(),
         updated_at = now()
   WHERE id = v_req.id;

  RETURN v_req.project_id;
END;
$$;
ALTER FUNCTION app.delegated_reject_join_request(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.delegated_reject_join_request(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.delegated_reject_join_request(uuid) TO genealogy_app;

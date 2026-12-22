-- ADR-0154: 扩展家族成员四角色权限模型（owner / admin / editor / viewer）并同步更新 RLS 策略与安全函数。

-- 1. 放宽 project_member.role 检查约束（加入 admin）
ALTER TABLE public.project_member
  DROP CONSTRAINT IF EXISTS ck_project_member_role;

ALTER TABLE public.project_member
  ADD CONSTRAINT ck_project_member_role
  CHECK (role IN ('owner', 'admin', 'editor', 'viewer'));

-- 若 invite / project_join_request 存在历史 role 检查约束，一并兼容四角色
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.invite'::regclass
       AND conname = 'ck_invite_role'
  ) THEN
    ALTER TABLE public.invite DROP CONSTRAINT ck_invite_role;
    ALTER TABLE public.invite
      ADD CONSTRAINT ck_invite_role
      CHECK (role IN ('owner', 'admin', 'editor', 'viewer'));
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conrelid = 'public.project_join_request'::regclass
       AND conname = 'ck_project_join_request_role'
  ) THEN
    ALTER TABLE public.project_join_request DROP CONSTRAINT ck_project_join_request_role;
    ALTER TABLE public.project_join_request
      ADD CONSTRAINT ck_project_join_request_role
      CHECK (role IN ('owner', 'admin', 'editor', 'viewer'));
  END IF;
END $$;

-- 2. 更新成员与审批安全函数（支持 owner / admin，并强制层级隔离：admin 不可操作 owner 或其他 admin）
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
  v_actor_role text;
  v_existing_role text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION '未认证' USING ERRCODE = 'GX001';
  END IF;
  v_actor_role := app.project_role(p_project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可添加成员' USING ERRCODE = 'GX006';
  END IF;
  IF p_role NOT IN ('owner', 'admin', 'editor', 'viewer') THEN
    RAISE EXCEPTION '无效的家族成员角色' USING ERRCODE = 'GX002';
  END IF;
  IF v_actor_role = 'admin' AND p_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION '管理者仅可添加编辑者或查看者' USING ERRCODE = 'GX006';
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
  v_actor_role text;
  v_current_role text;
  v_owner_count integer;
BEGIN
  v_actor_role := app.project_role(p_project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可修改成员角色' USING ERRCODE = 'GX006';
  END IF;
  IF p_role NOT IN ('owner', 'admin', 'editor', 'viewer') THEN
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

  IF v_actor_role = 'admin' AND (
    v_current_role IN ('owner', 'admin')
    OR p_role IN ('owner', 'admin')
  ) THEN
    RAISE EXCEPTION '管理者不可变更所有者或管理者角色' USING ERRCODE = 'GX006';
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
  v_actor_role text;
  v_current_role text;
  v_owner_count integer;
BEGIN
  v_actor_role := app.project_role(p_project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可移除成员' USING ERRCODE = 'GX006';
  END IF;

  SELECT role INTO v_current_role
    FROM public.project_member
   WHERE project_id = p_project_id
     AND user_id = p_target_user_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF v_actor_role = 'admin' AND v_current_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION '管理者不可移除所有者或其他管理者' USING ERRCODE = 'GX006';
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
  v_actor_role text;
  v_req public.project_join_request%ROWTYPE;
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

  v_actor_role := app.project_role(v_req.project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可审批加入申请' USING ERRCODE = 'GX006';
  END IF;
  IF v_actor_role = 'admin' AND v_req.role IN ('owner', 'admin') THEN
    RAISE EXCEPTION '管理者不可审批所有者或管理者角色的加入申请' USING ERRCODE = 'GX006';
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
  v_actor_role text;
  v_invite_role text;
BEGIN
  SELECT project_id, role INTO v_project_id, v_invite_role
    FROM public.invite
   WHERE id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  v_actor_role := app.project_role(v_project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可撤销邀请' USING ERRCODE = 'GX006';
  END IF;
  IF v_actor_role = 'admin' AND v_invite_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION '管理者不可撤销所有者或管理者邀请' USING ERRCODE = 'GX006';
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
  v_project_id uuid;
  v_actor_role text;
  v_invite_role text;
BEGIN
  SELECT project_id, role INTO v_project_id, v_invite_role
    FROM public.invite
   WHERE id = p_invite_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION '邀请不存在' USING ERRCODE = 'GX005';
  END IF;
  v_actor_role := app.project_role(v_project_id);
  IF v_actor_role NOT IN ('owner', 'admin') THEN
    RAISE EXCEPTION '仅家族所有者或管理者可重发邀请' USING ERRCODE = 'GX006';
  END IF;
  IF v_actor_role = 'admin' AND v_invite_role IN ('owner', 'admin') THEN
    RAISE EXCEPTION '管理者不可重发所有者或管理者邀请' USING ERRCODE = 'GX006';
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

-- 3. 媒体下载权限函数加入 admin
CREATE OR REPLACE FUNCTION app.can_download_project_media(
  p_project_id uuid,
  p_object_key text
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_role text;
  v_projects_prefix text;
  v_articles_prefix text;
BEGIN
  IF p_project_id IS NULL OR p_object_key IS NULL THEN
    RETURN false;
  END IF;

  v_role := app.project_role(p_project_id);
  IF v_role IS NULL THEN
    RETURN false;
  END IF;

  v_projects_prefix := 'projects/' || p_project_id::text || '/';
  v_articles_prefix := 'article-assets/' || p_project_id::text || '/';

  IF position('..' in p_object_key) > 0
     OR position(chr(92) in p_object_key) > 0
     OR NOT (
       (starts_with(p_object_key, v_projects_prefix) AND length(p_object_key) > length(v_projects_prefix))
       OR (starts_with(p_object_key, v_articles_prefix) AND length(p_object_key) > length(v_articles_prefix))
     ) THEN
    RETURN false;
  END IF;

  IF v_role IN ('owner', 'admin', 'editor') THEN
    RETURN true;
  END IF;

  IF starts_with(p_object_key, v_projects_prefix || 'census-') THEN
    RETURN false;
  END IF;

  IF EXISTS (
    SELECT 1
      FROM public.media_asset ma
     WHERE ma.project_id = p_project_id
       AND ma.object_key = p_object_key
       AND ma.visibility = 'editors_only'
  ) THEN
    RETURN false;
  END IF;

  RETURN true;
END;
$$;
ALTER FUNCTION app.can_download_project_media(uuid, text) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.can_download_project_media(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.can_download_project_media(uuid, text) TO genealogy_app;

-- 4. 更新家族治理表 RLS 策略（project / project_member / project_person_binding / invite / project_join_request / audit_log / family_announcement）
-- public.project: 仅 owner / admin 可修改家族基本信息（editor 不可改）
DROP POLICY IF EXISTS tenant_update ON public.project;
CREATE POLICY tenant_update ON public.project
  FOR UPDATE TO genealogy_app
  USING (app.project_role(id) IN ('owner', 'admin'))
  WITH CHECK (
    app.project_role(id) IN ('owner', 'admin')
    OR deleted_at IS NOT NULL
  );

-- public.project_member
DROP POLICY IF EXISTS tenant_insert ON public.project_member;
CREATE POLICY tenant_insert ON public.project_member
  FOR INSERT TO genealogy_app
  WITH CHECK (
    (user_id = app.current_user_id() AND role = 'owner')
    OR app.project_role(project_id) IN ('owner', 'admin')
  );

DROP POLICY IF EXISTS tenant_update ON public.project_member;
CREATE POLICY tenant_update ON public.project_member
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_delete ON public.project_member;
CREATE POLICY tenant_delete ON public.project_member
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'));

-- public.project_person_binding
DROP POLICY IF EXISTS tenant_insert ON public.project_person_binding;
CREATE POLICY tenant_insert ON public.project_person_binding
  FOR INSERT TO genealogy_app
  WITH CHECK (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

DROP POLICY IF EXISTS tenant_update ON public.project_person_binding;
CREATE POLICY tenant_update ON public.project_person_binding
  FOR UPDATE TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  )
  WITH CHECK (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

DROP POLICY IF EXISTS tenant_delete ON public.project_person_binding;
CREATE POLICY tenant_delete ON public.project_person_binding
  FOR DELETE TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (user_id = app.current_user_id() AND app.project_role(project_id) IS NOT NULL)
  );

-- public.invite & public.project_join_request & public.audit_log
DROP POLICY IF EXISTS tenant_select ON public.invite;
CREATE POLICY tenant_select ON public.invite
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_insert ON public.invite;
CREATE POLICY tenant_insert ON public.invite
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_update ON public.invite;
CREATE POLICY tenant_update ON public.invite
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_select ON public.project_join_request;
CREATE POLICY tenant_select ON public.project_join_request
  FOR SELECT TO genealogy_app
  USING (user_id = app.current_user_id() OR app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_update ON public.project_join_request;
CREATE POLICY tenant_update ON public.project_join_request
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS tenant_select ON public.audit_log;
CREATE POLICY tenant_select ON public.audit_log
  FOR SELECT TO genealogy_app
  USING (project_id IS NOT NULL AND app.project_role(project_id) IN ('owner', 'admin'));

-- 5. 更新所有内容表写策略：owner / admin / editor 均可写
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
    'article_lineage_ref',
    'census_task',
    'census_submission'
  ]
  LOOP
    IF to_regclass(format('public.%I', tbl)) IS NOT NULL THEN
      EXECUTE format('DROP POLICY IF EXISTS tenant_insert ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_insert ON public.%I FOR INSERT TO genealogy_app WITH CHECK (app.project_role(project_id) IN (''owner'', ''admin'', ''editor''))',
        tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS tenant_update ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_update ON public.%I FOR UPDATE TO genealogy_app USING (app.project_role(project_id) IN (''owner'', ''admin'', ''editor'')) WITH CHECK (app.project_role(project_id) IN (''owner'', ''admin'', ''editor''))',
        tbl
      );
      EXECUTE format('DROP POLICY IF EXISTS tenant_delete ON public.%I', tbl);
      EXECUTE format(
        'CREATE POLICY tenant_delete ON public.%I FOR DELETE TO genealogy_app USING (app.project_role(project_id) IN (''owner'', ''admin'', ''editor''))',
        tbl
      );
    END IF;
  END LOOP;
END $$;

-- census_task / census_submission 读策略同步加入 admin
DROP POLICY IF EXISTS tenant_select ON public.census_task;
CREATE POLICY tenant_select ON public.census_task
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin', 'editor'));

DROP POLICY IF EXISTS tenant_select ON public.census_submission;
CREATE POLICY tenant_select ON public.census_submission
  FOR SELECT TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin', 'editor'));

-- 0069 细粒度可见性读策略加入 admin
DROP POLICY IF EXISTS tenant_select ON public.article;
CREATE POLICY tenant_select ON public.article
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND privacy <> 'editors'
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.article_revision;
CREATE POLICY tenant_select ON public.article_revision
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.article a
         WHERE a.project_id = article_revision.project_id
           AND a.id = article_revision.article_id
           AND a.privacy <> 'editors'
      )
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.book_edition;
CREATE POLICY tenant_select ON public.book_edition
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND published_at IS NOT NULL
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.book;
CREATE POLICY tenant_select ON public.book
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.book_edition be
         WHERE be.project_id = book.project_id
           AND be.book_id = book.id
           AND be.published_at IS NOT NULL
      )
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.media_asset;
CREATE POLICY tenant_select ON public.media_asset
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND visibility <> 'editors_only'
    )
  );

DROP POLICY IF EXISTS tenant_select ON public.media_link;
CREATE POLICY tenant_select ON public.media_link
  FOR SELECT TO genealogy_app
  USING (
    app.project_role(project_id) IN ('owner', 'admin', 'editor')
    OR (
      app.project_role(project_id) IS NOT NULL
      AND EXISTS (
        SELECT 1
          FROM public.media_asset ma
         WHERE ma.project_id = media_link.project_id
           AND ma.id = media_link.asset_id
           AND ma.visibility <> 'editors_only'
      )
    )
  );

-- family_activity & family_announcement 策略加入 admin
DROP POLICY IF EXISTS family_activity_editor_insert ON public.family_activity;
CREATE POLICY family_activity_editor_insert ON public.family_activity
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin', 'editor'));

DROP POLICY IF EXISTS family_announcement_owner_insert ON public.family_announcement;
CREATE POLICY family_announcement_owner_insert ON public.family_announcement
  FOR INSERT TO genealogy_app
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS family_announcement_owner_update ON public.family_announcement;
CREATE POLICY family_announcement_owner_update ON public.family_announcement
  FOR UPDATE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'))
  WITH CHECK (app.project_role(project_id) IN ('owner', 'admin'));

DROP POLICY IF EXISTS family_announcement_owner_delete ON public.family_announcement;
CREATE POLICY family_announcement_owner_delete ON public.family_announcement
  FOR DELETE TO genealogy_app
  USING (app.project_role(project_id) IN ('owner', 'admin'));

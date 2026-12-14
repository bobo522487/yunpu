-- ADR-0082 修订二：允许查看者（viewer）在受控白名单下修改已绑定的本人资料与主姓名。
-- PostgreSQL RLS 对同一命令的多条 PERMISSIVE 策略按 OR 合并，不放宽 owner/editor 现有策略，
-- 并在数据库层强制锁定：仅可更新 project_person_binding 指向的本人行（且保持 is_living = true）
-- 及该人物现有的 is_primary = true 主姓名行。

DROP POLICY IF EXISTS viewer_self_update ON public.person;
CREATE POLICY viewer_self_update ON public.person
  FOR UPDATE TO genealogy_app
  USING (
    app.project_role(project_id) = 'viewer'
    AND EXISTS (
      SELECT 1
        FROM public.project_person_binding ppb
       WHERE ppb.project_id = person.project_id
         AND ppb.user_id = app.current_user_id()
         AND ppb.person_id = person.id
    )
  )
  WITH CHECK (
    app.project_role(project_id) = 'viewer'
    AND is_living = true
    AND EXISTS (
      SELECT 1
        FROM public.project_person_binding ppb
       WHERE ppb.project_id = person.project_id
         AND ppb.user_id = app.current_user_id()
         AND ppb.person_id = person.id
    )
  );

DROP POLICY IF EXISTS viewer_self_update ON public.person_name;
CREATE POLICY viewer_self_update ON public.person_name
  FOR UPDATE TO genealogy_app
  USING (
    app.project_role(project_id) = 'viewer'
    AND is_primary = true
    AND EXISTS (
      SELECT 1
        FROM public.project_person_binding ppb
       WHERE ppb.project_id = person_name.project_id
         AND ppb.user_id = app.current_user_id()
         AND ppb.person_id = person_name.person_id
    )
  )
  WITH CHECK (
    app.project_role(project_id) = 'viewer'
    AND is_primary = true
    AND EXISTS (
      SELECT 1
        FROM public.project_person_binding ppb
       WHERE ppb.project_id = person_name.project_id
         AND ppb.user_id = app.current_user_id()
         AND ppb.person_id = person_name.person_id
    )
  );

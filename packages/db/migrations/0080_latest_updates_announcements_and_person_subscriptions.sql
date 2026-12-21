-- ADR-0139: 最新动态、我的日历、家族公告与显式人物订阅

-- 1. 扩展 family_activity.type 支持谱文发布、新增族人、亲友审批入谱、GEDCOM 批量导入汇总
ALTER TABLE public.family_activity
  DROP CONSTRAINT IF EXISTS family_activity_type_check;

ALTER TABLE public.family_activity
  ADD CONSTRAINT family_activity_type_check
  CHECK (
    type IN (
      'book_published',
      'article_published',
      'newborn_added',
      'person_added',
      'member_joined',
      'gedcom_imported'
    )
  );

-- 2. 家族公告表（仅家族所有者 Owner 可写，全体项目成员只读）
CREATE TABLE IF NOT EXISTS public.family_announcement (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 40),
  content text NOT NULL CHECK (char_length(btrim(content)) BETWEEN 1 AND 1000),
  is_pinned boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_family_announcement_project_pin_created
  ON public.family_announcement (project_id, is_pinned DESC, created_at DESC);

ALTER TABLE public.family_announcement ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.family_announcement FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS family_announcement_member_select ON public.family_announcement;
CREATE POLICY family_announcement_member_select ON public.family_announcement
  FOR SELECT
  USING (app.project_role(project_id) IS NOT NULL);

DROP POLICY IF EXISTS family_announcement_owner_insert ON public.family_announcement;
CREATE POLICY family_announcement_owner_insert ON public.family_announcement
  FOR INSERT
  WITH CHECK (app.project_role(project_id) = 'owner');

DROP POLICY IF EXISTS family_announcement_owner_update ON public.family_announcement;
CREATE POLICY family_announcement_owner_update ON public.family_announcement
  FOR UPDATE
  USING (app.project_role(project_id) = 'owner')
  WITH CHECK (app.project_role(project_id) = 'owner');

DROP POLICY IF EXISTS family_announcement_owner_delete ON public.family_announcement;
CREATE POLICY family_announcement_owner_delete ON public.family_announcement
  FOR DELETE
  USING (app.project_role(project_id) = 'owner');

GRANT SELECT, INSERT, UPDATE, DELETE ON public.family_announcement TO genealogy_app;

-- 3. 显式人物订阅表（订阅了谁，就展示和推送谁；不设屏蔽名单）
CREATE TABLE IF NOT EXISTS public.reminder_person_subscription (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  person_id uuid NOT NULL REFERENCES public.person(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_person_sub UNIQUE (project_id, user_id, person_id)
);

CREATE INDEX IF NOT EXISTS idx_reminder_person_sub_project_user
  ON public.reminder_person_subscription (project_id, user_id, created_at DESC);

ALTER TABLE public.reminder_person_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_person_subscription FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reminder_person_sub_self_select ON public.reminder_person_subscription;
CREATE POLICY reminder_person_sub_self_select ON public.reminder_person_subscription
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_person_sub_self_insert ON public.reminder_person_subscription;
CREATE POLICY reminder_person_sub_self_insert ON public.reminder_person_subscription
  FOR INSERT
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_person_sub_self_delete ON public.reminder_person_subscription;
CREATE POLICY reminder_person_sub_self_delete ON public.reminder_person_subscription
  FOR DELETE
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

GRANT SELECT, INSERT, DELETE ON public.reminder_person_subscription TO genealogy_app;

-- 4. 一次性五服默认订阅初始化标记（确保用户自主清空后不再暗中回填）
CREATE TABLE IF NOT EXISTS public.reminder_person_subscription_state (
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  wufu_seeded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

ALTER TABLE public.reminder_person_subscription_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_person_subscription_state FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reminder_person_sub_state_self_select ON public.reminder_person_subscription_state;
CREATE POLICY reminder_person_sub_state_self_select ON public.reminder_person_subscription_state
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_person_sub_state_self_insert ON public.reminder_person_subscription_state;
CREATE POLICY reminder_person_sub_state_self_insert ON public.reminder_person_subscription_state
  FOR INSERT
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_person_sub_state_self_update ON public.reminder_person_subscription_state;
CREATE POLICY reminder_person_sub_state_self_update ON public.reminder_person_subscription_state
  FOR UPDATE
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  )
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

GRANT SELECT, INSERT, UPDATE ON public.reminder_person_subscription_state TO genealogy_app;

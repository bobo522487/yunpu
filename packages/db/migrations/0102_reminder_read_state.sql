-- ADR-0221: 最新动态已读游标表（按用户与家族记录 last_read_at）

CREATE TABLE IF NOT EXISTS public.reminder_read_state (
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  last_read_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (project_id, user_id)
);

ALTER TABLE public.reminder_read_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_read_state FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reminder_read_state_self_select ON public.reminder_read_state;
CREATE POLICY reminder_read_state_self_select ON public.reminder_read_state
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_read_state_self_insert ON public.reminder_read_state;
CREATE POLICY reminder_read_state_self_insert ON public.reminder_read_state
  FOR INSERT
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_read_state_self_update ON public.reminder_read_state;
CREATE POLICY reminder_read_state_self_update ON public.reminder_read_state
  FOR UPDATE
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  )
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

GRANT SELECT, INSERT, UPDATE ON public.reminder_read_state TO genealogy_app;

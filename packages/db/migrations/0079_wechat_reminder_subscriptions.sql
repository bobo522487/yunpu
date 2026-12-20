-- ADR-0137 Phase 2: 微信一次性订阅消息配额表、幂等发送日志表与受控调度函数

CREATE TABLE IF NOT EXISTS public.reminder_subscription (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('calendar', 'activity')),
  template_id text NOT NULL,
  wechat_openid text NOT NULL,
  remaining_quota integer NOT NULL DEFAULT 0 CHECK (remaining_quota >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_subscription_project_user_channel UNIQUE (project_id, user_id, channel)
);

CREATE INDEX IF NOT EXISTS idx_reminder_subscription_channel_quota
  ON public.reminder_subscription (channel, project_id)
  WHERE remaining_quota > 0;

CREATE TABLE IF NOT EXISTS public.reminder_dispatch_log (
  id uuid PRIMARY KEY DEFAULT uuidv7(),
  project_id uuid NOT NULL REFERENCES public.project(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  channel text NOT NULL CHECK (channel IN ('calendar', 'activity')),
  dedupe_key text NOT NULL,
  status text NOT NULL CHECK (status IN ('pending', 'sent', 'skipped', 'failed')),
  wechat_errcode integer NULL,
  error_message text NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT uq_reminder_dispatch_dedupe UNIQUE (project_id, user_id, channel, dedupe_key)
);

CREATE INDEX IF NOT EXISTS idx_reminder_dispatch_project_created
  ON public.reminder_dispatch_log (project_id, created_at DESC);

ALTER TABLE public.reminder_subscription ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_subscription FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reminder_subscription_self_select ON public.reminder_subscription;
CREATE POLICY reminder_subscription_self_select ON public.reminder_subscription
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_subscription_self_insert ON public.reminder_subscription;
CREATE POLICY reminder_subscription_self_insert ON public.reminder_subscription
  FOR INSERT
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

DROP POLICY IF EXISTS reminder_subscription_self_update ON public.reminder_subscription;
CREATE POLICY reminder_subscription_self_update ON public.reminder_subscription
  FOR UPDATE
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  )
  WITH CHECK (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

ALTER TABLE public.reminder_dispatch_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reminder_dispatch_log FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS reminder_dispatch_log_self_select ON public.reminder_dispatch_log;
CREATE POLICY reminder_dispatch_log_self_select ON public.reminder_dispatch_log
  FOR SELECT
  USING (
    user_id = app.current_user_id()
    AND app.project_role(project_id) IS NOT NULL
  );

GRANT SELECT, INSERT, UPDATE ON public.reminder_subscription TO genealogy_app;
GRANT SELECT ON public.reminder_dispatch_log TO genealogy_app;

-- ---- 受控跨租户调度 SECURITY DEFINER 函数 ----

CREATE OR REPLACE FUNCTION app.list_active_reminder_subscriptions(
  p_channel text,
  p_project_id uuid DEFAULT NULL
)
RETURNS TABLE (
  project_id uuid,
  project_name text,
  user_id uuid,
  template_id text,
  wechat_openid text,
  remaining_quota integer
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT
    rs.project_id,
    p.name AS project_name,
    rs.user_id,
    rs.template_id,
    rs.wechat_openid,
    rs.remaining_quota
  FROM public.reminder_subscription rs
  JOIN public.project p
    ON p.id = rs.project_id
   AND p.deleted_at IS NULL
  WHERE rs.channel = p_channel
    AND rs.remaining_quota > 0
    AND (p_project_id IS NULL OR rs.project_id = p_project_id);
$$;

ALTER FUNCTION app.list_active_reminder_subscriptions(text, uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.list_active_reminder_subscriptions(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.list_active_reminder_subscriptions(text, uuid) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.claim_reminder_dispatch(
  p_project_id uuid,
  p_user_id uuid,
  p_channel text,
  p_dedupe_key text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_inserted integer;
BEGIN
  INSERT INTO public.reminder_dispatch_log (
    project_id, user_id, channel, dedupe_key, status, payload
  )
  VALUES (
    p_project_id, p_user_id, p_channel, p_dedupe_key, 'pending', COALESCE(p_payload, '{}'::jsonb)
  )
  ON CONFLICT (project_id, user_id, channel, dedupe_key) DO NOTHING;

  GET DIAGNOSTICS v_inserted = ROW_COUNT;
  RETURN v_inserted > 0;
END;
$$;

ALTER FUNCTION app.claim_reminder_dispatch(uuid, uuid, text, text, jsonb) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.claim_reminder_dispatch(uuid, uuid, text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.claim_reminder_dispatch(uuid, uuid, text, text, jsonb) TO genealogy_app;

CREATE OR REPLACE FUNCTION app.finalize_reminder_dispatch(
  p_project_id uuid,
  p_user_id uuid,
  p_channel text,
  p_dedupe_key text,
  p_status text,
  p_wechat_errcode integer DEFAULT NULL,
  p_error_message text DEFAULT NULL,
  p_consume_quota boolean DEFAULT false,
  p_zero_quota boolean DEFAULT false
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  UPDATE public.reminder_dispatch_log
  SET
    status = p_status,
    wechat_errcode = p_wechat_errcode,
    error_message = p_error_message,
    updated_at = now()
  WHERE project_id = p_project_id
    AND user_id = p_user_id
    AND channel = p_channel
    AND dedupe_key = p_dedupe_key;

  IF p_zero_quota THEN
    UPDATE public.reminder_subscription
    SET remaining_quota = 0, updated_at = now()
    WHERE project_id = p_project_id
      AND user_id = p_user_id
      AND channel = p_channel;
  ELSIF p_consume_quota THEN
    UPDATE public.reminder_subscription
    SET remaining_quota = GREATEST(0, remaining_quota - 1), updated_at = now()
    WHERE project_id = p_project_id
      AND user_id = p_user_id
      AND channel = p_channel;
  END IF;
END;
$$;

ALTER FUNCTION app.finalize_reminder_dispatch(uuid, uuid, text, text, text, integer, text, boolean, boolean) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.finalize_reminder_dispatch(uuid, uuid, text, text, text, integer, text, boolean, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.finalize_reminder_dispatch(uuid, uuid, text, text, text, integer, text, boolean, boolean) TO genealogy_app;

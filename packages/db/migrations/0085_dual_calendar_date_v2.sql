-- ADR-0149: 双历法日期存储模型升级（schemaVersion 1 → 2，对齐 GEDCOM 7.0 DATE + PHRASE）
-- 幂等扫描 person_event.structured_date、couple_event.structured_date、person_attribute.valid_period、media_asset.taken_at

CREATE OR REPLACE FUNCTION pg_temp.yunpu_format_iso_date(
  p_year int,
  p_month int,
  p_day int,
  p_precision text
) RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_year text;
  v_prec text;
BEGIN
  IF p_year IS NULL THEN
    RETURN NULL;
  END IF;
  IF p_year < 0 THEN
    v_year := '-' || lpad(abs(p_year)::text, 4, '0');
  ELSE
    v_year := lpad(p_year::text, 4, '0');
  END IF;

  v_prec := COALESCE(
    p_precision,
    CASE
      WHEN p_day IS NOT NULL AND p_month IS NOT NULL THEN 'day'
      WHEN p_month IS NOT NULL THEN 'month'
      ELSE 'year'
    END
  );

  IF v_prec = 'year' OR p_month IS NULL THEN
    RETURN v_year;
  END IF;
  IF v_prec = 'month' OR p_day IS NULL THEN
    RETURN v_year || '-' || lpad(p_month::text, 2, '0');
  END IF;
  RETURN v_year || '-' || lpad(p_month::text, 2, '0') || '-' || lpad(p_day::text, 2, '0');
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.yunpu_migrate_point_v1_to_v2(p jsonb) RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_cal text;
  v_parts jsonb;
  v_year int;
  v_month int;
  v_day int;
  v_prec text;
  v_lunar jsonb;
BEGIN
  IF p IS NULL OR jsonb_typeof(p) <> 'object' THEN
    RETURN NULL;
  END IF;
  v_cal := p->>'calendar';
  v_parts := p->'parts';

  IF v_cal = 'gregorian' AND p ? 'date' THEN
    RETURN p;
  END IF;
  IF v_cal = 'lunar' AND p ? 'lunar' THEN
    RETURN p;
  END IF;

  IF v_parts IS NULL OR jsonb_typeof(v_parts) <> 'object' THEN
    RETURN NULL;
  END IF;

  IF v_cal = 'gregorian' THEN
    v_year := NULLIF(v_parts->>'year', '')::int;
    v_month := NULLIF(v_parts->>'month', '')::int;
    v_day := NULLIF(v_parts->>'day', '')::int;
    IF v_year IS NULL THEN RETURN NULL; END IF;
    v_prec := COALESCE(p->>'precision', CASE WHEN v_day IS NOT NULL THEN 'day' WHEN v_month IS NOT NULL THEN 'month' ELSE 'year' END);
    RETURN jsonb_build_object(
      'calendar', 'gregorian',
      'precision', v_prec,
      'date', pg_temp.yunpu_format_iso_date(v_year, v_month, v_day, v_prec)
    );
  END IF;

  IF v_cal = 'chinese_lunisolar' THEN
    v_year := NULLIF(v_parts->>'year', '')::int;
    v_month := NULLIF(v_parts->>'month', '')::int;
    v_day := NULLIF(v_parts->>'day', '')::int;
    IF v_year IS NULL THEN RETURN NULL; END IF;
    v_prec := COALESCE(p->>'precision', CASE WHEN v_day IS NOT NULL THEN 'day' WHEN v_month IS NOT NULL THEN 'month' ELSE 'year' END);
    v_lunar := jsonb_build_object('year', v_year);
    IF v_month IS NOT NULL THEN
      v_lunar := v_lunar || jsonb_build_object('month', v_month);
    END IF;
    IF COALESCE((v_parts->>'isLeapMonth')::boolean, false) THEN
      v_lunar := v_lunar || jsonb_build_object('isLeapMonth', true);
    END IF;
    IF v_day IS NOT NULL THEN
      v_lunar := v_lunar || jsonb_build_object('day', v_day);
    END IF;
    RETURN jsonb_build_object(
      'calendar', 'lunar',
      'precision', v_prec,
      'lunar', v_lunar
    );
  END IF;

  RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.yunpu_migrate_date_v1_to_v2(d jsonb) RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_kind text;
  v_cal text;
  v_parts jsonb;
  v_norm_start text;
  v_norm_year int;
  v_orig text;
  v_year int;
  v_month int;
  v_day int;
  v_prec text;
  v_qual text;
  v_lunar jsonb;
  v_res jsonb;
  v_start jsonb;
  v_end jsonb;
  v_era text;
  v_year_in_era int;
  v_fallback_phrase text;
  v_hint text;
BEGIN
  IF d IS NULL OR jsonb_typeof(d) <> 'object' THEN
    RETURN d;
  END IF;
  IF (d->>'schemaVersion') = '2' THEN
    RETURN d;
  END IF;

  v_kind := d->>'kind';
  v_orig := NULLIF(btrim(COALESCE(d->>'originalText', '')), '');

  -- 1. phrase
  IF v_kind = 'phrase' THEN
    IF v_orig IS NULL THEN
      RETURN d;
    END IF;
    v_res := jsonb_build_object(
      'schemaVersion', 2,
      'kind', 'phrase',
      'phrase', v_orig
    );
    v_hint := CASE d->>'calendarHint'
      WHEN 'gregorian' THEN 'gregorian'
      WHEN 'chinese_lunisolar' THEN 'lunar'
      WHEN 'regnal' THEN 'lunar'
      WHEN 'sexagenary' THEN 'lunar'
      WHEN 'lunar' THEN 'lunar'
      ELSE NULL
    END;
    IF v_hint IS NOT NULL THEN
      v_res := v_res || jsonb_build_object('calendarHint', v_hint);
    END IF;
    IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
      v_res := v_res || jsonb_build_object('time', d->'time');
    END IF;
    RETURN v_res;
  END IF;

  -- 2. range
  IF v_kind = 'range' THEN
    v_start := pg_temp.yunpu_migrate_point_v1_to_v2(d->'start');
    v_end := pg_temp.yunpu_migrate_point_v1_to_v2(d->'end');
    IF v_start IS NOT NULL AND v_end IS NOT NULL THEN
      v_res := jsonb_build_object(
        'schemaVersion', 2,
        'kind', 'range',
        'start', v_start,
        'end', v_end
      );
      IF v_orig IS NOT NULL THEN
        v_res := v_res || jsonb_build_object('phrase', v_orig);
      END IF;
      IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
        v_res := v_res || jsonb_build_object('time', d->'time');
      END IF;
      RETURN v_res;
    ELSIF v_orig IS NOT NULL THEN
      v_res := jsonb_build_object(
        'schemaVersion', 2,
        'kind', 'phrase',
        'phrase', v_orig
      );
      IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
        v_res := v_res || jsonb_build_object('time', d->'time');
      END IF;
      RETURN v_res;
    END IF;
    RETURN d;
  END IF;

  -- 3. date
  IF v_kind = 'date' THEN
    v_cal := d->>'calendar';
    v_parts := d->'parts';
    v_qual := COALESCE(NULLIF(d->>'qualifier', ''), 'exact');
    v_norm_start := NULLIF(btrim(COALESCE(d->'normalized'->>'start', '')), '');

    IF v_cal = 'gregorian' AND v_parts IS NOT NULL THEN
      v_year := NULLIF(v_parts->>'year', '')::int;
      v_month := NULLIF(v_parts->>'month', '')::int;
      v_day := NULLIF(v_parts->>'day', '')::int;
      IF v_year IS NULL THEN RETURN d; END IF;
      v_prec := COALESCE(d->>'precision', CASE WHEN v_day IS NOT NULL THEN 'day' WHEN v_month IS NOT NULL THEN 'month' ELSE 'year' END);
      v_res := jsonb_build_object(
        'schemaVersion', 2,
        'kind', 'date',
        'calendar', 'gregorian',
        'qualifier', v_qual,
        'precision', v_prec,
        'date', pg_temp.yunpu_format_iso_date(v_year, v_month, v_day, v_prec)
      );
      IF v_orig IS NOT NULL THEN
        v_res := v_res || jsonb_build_object('phrase', v_orig);
      END IF;
      IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
        v_res := v_res || jsonb_build_object('time', d->'time');
      END IF;
      RETURN v_res;
    END IF;

    IF v_cal = 'chinese_lunisolar' AND v_parts IS NOT NULL THEN
      v_year := NULLIF(v_parts->>'year', '')::int;
      v_month := NULLIF(v_parts->>'month', '')::int;
      v_day := NULLIF(v_parts->>'day', '')::int;
      IF v_year IS NULL THEN RETURN d; END IF;
      v_prec := COALESCE(d->>'precision', CASE WHEN v_day IS NOT NULL THEN 'day' WHEN v_month IS NOT NULL THEN 'month' ELSE 'year' END);
      v_lunar := jsonb_build_object('year', v_year);
      IF v_month IS NOT NULL THEN v_lunar := v_lunar || jsonb_build_object('month', v_month); END IF;
      IF COALESCE((v_parts->>'isLeapMonth')::boolean, false) THEN v_lunar := v_lunar || jsonb_build_object('isLeapMonth', true); END IF;
      IF v_day IS NOT NULL THEN v_lunar := v_lunar || jsonb_build_object('day', v_day); END IF;

      v_res := jsonb_build_object(
        'schemaVersion', 2,
        'kind', 'date',
        'calendar', 'lunar',
        'qualifier', v_qual,
        'precision', v_prec,
        'lunar', v_lunar
      );
      IF v_norm_start IS NOT NULL AND v_norm_start ~ '^-?\d{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$' THEN
        v_res := v_res || jsonb_build_object('date', v_norm_start);
      END IF;
      IF v_orig IS NOT NULL THEN
        v_res := v_res || jsonb_build_object('phrase', v_orig);
      END IF;
      IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
        v_res := v_res || jsonb_build_object('time', d->'time');
      END IF;
      RETURN v_res;
    END IF;

    IF v_cal = 'regnal' AND v_parts IS NOT NULL THEN
      v_era := NULLIF(btrim(COALESCE(v_parts->>'eraName', '')), '');
      v_year_in_era := NULLIF(v_parts->>'yearInEra', '')::int;
      v_month := NULLIF(v_parts->>'month', '')::int;
      v_day := NULLIF(v_parts->>'day', '')::int;
      v_fallback_phrase := COALESCE(
        v_orig,
        CASE
          WHEN v_era IS NOT NULL AND v_year_in_era IS NOT NULL THEN
            v_era || v_year_in_era::text || '年'
            || CASE WHEN v_month IS NOT NULL THEN (CASE WHEN COALESCE((v_parts->>'isLeapMonth')::boolean, false) THEN '闰' ELSE '' END) || v_month::text || '月' ELSE '' END
            || CASE WHEN v_day IS NOT NULL THEN v_day::text || '日' ELSE '' END
          ELSE NULL
        END
      );
      IF v_norm_start IS NOT NULL AND v_norm_start ~ '^-?\d{1,4}(-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?)?$' THEN
        v_norm_year := (regexp_match(v_norm_start, '^(-?\d{1,4})'))[1]::int;
        v_prec := COALESCE(d->>'precision', CASE WHEN v_day IS NOT NULL THEN 'day' WHEN v_month IS NOT NULL THEN 'month' ELSE 'year' END);
        v_lunar := jsonb_build_object('year', v_norm_year);
        IF v_month IS NOT NULL THEN v_lunar := v_lunar || jsonb_build_object('month', v_month); END IF;
        IF COALESCE((v_parts->>'isLeapMonth')::boolean, false) THEN v_lunar := v_lunar || jsonb_build_object('isLeapMonth', true); END IF;
        IF v_day IS NOT NULL THEN v_lunar := v_lunar || jsonb_build_object('day', v_day); END IF;
        v_res := jsonb_build_object(
          'schemaVersion', 2,
          'kind', 'date',
          'calendar', 'lunar',
          'qualifier', v_qual,
          'precision', v_prec,
          'date', v_norm_start,
          'lunar', v_lunar
        );
        IF v_fallback_phrase IS NOT NULL THEN
          v_res := v_res || jsonb_build_object('phrase', v_fallback_phrase);
        END IF;
        IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
          v_res := v_res || jsonb_build_object('time', d->'time');
        END IF;
        RETURN v_res;
      ELSIF v_fallback_phrase IS NOT NULL THEN
        v_res := jsonb_build_object(
          'schemaVersion', 2,
          'kind', 'phrase',
          'phrase', v_fallback_phrase,
          'calendarHint', 'lunar'
        );
        IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
          v_res := v_res || jsonb_build_object('time', d->'time');
        END IF;
        RETURN v_res;
      END IF;
      RETURN d;
    END IF;

    IF v_cal = 'sexagenary' AND v_parts IS NOT NULL THEN
      v_fallback_phrase := COALESCE(
        v_orig,
        NULLIF(btrim(COALESCE(v_parts->>'cycleYear', '')), '') || '年'
      );
      IF v_fallback_phrase IS NOT NULL AND v_fallback_phrase <> '年' THEN
        v_res := jsonb_build_object(
          'schemaVersion', 2,
          'kind', 'phrase',
          'phrase', v_fallback_phrase,
          'calendarHint', 'lunar'
        );
        IF d ? 'time' AND d->'time' IS NOT NULL AND d->'time' <> 'null'::jsonb THEN
          v_res := v_res || jsonb_build_object('time', d->'time');
        END IF;
        RETURN v_res;
      END IF;
      RETURN d;
    END IF;
  END IF;

  RETURN d;
END;
$$;

UPDATE public.person_event
   SET structured_date = pg_temp.yunpu_migrate_date_v1_to_v2(structured_date),
       updated_at = now()
 WHERE structured_date IS NOT NULL
   AND COALESCE(structured_date->>'schemaVersion', '') <> '2';

UPDATE public.couple_event
   SET structured_date = pg_temp.yunpu_migrate_date_v1_to_v2(structured_date),
       updated_at = now()
 WHERE structured_date IS NOT NULL
   AND COALESCE(structured_date->>'schemaVersion', '') <> '2';

UPDATE public.person_attribute
   SET valid_period = pg_temp.yunpu_migrate_date_v1_to_v2(valid_period),
       updated_at = now()
 WHERE valid_period IS NOT NULL
   AND COALESCE(valid_period->>'schemaVersion', '') <> '2';

UPDATE public.media_asset
   SET taken_at = pg_temp.yunpu_migrate_date_v1_to_v2(taken_at),
       updated_at = now()
 WHERE taken_at IS NOT NULL
   AND COALESCE(taken_at->>'schemaVersion', '') <> '2';

-- ADR-0086: 谱系人物数据结构收口（去拼音、地址并入属性、精简属性与事件枚举、显式化 biography_manual）

-- 1. 显式化 person.biography_manual 并从 extras 回填
ALTER TABLE public.person
  ADD COLUMN IF NOT EXISTS biography_manual boolean NOT NULL DEFAULT false;

UPDATE public.person
   SET biography_manual = true
 WHERE extras IS NOT NULL
   AND (extras ->> 'biographyManual')::boolean IS TRUE;

-- 2. 先放宽 person_attribute.kind 约束，以便无损迁入 address 与转换旧枚举
ALTER TABLE public.person_attribute
  DROP CONSTRAINT IF EXISTS ck_person_attribute_sensitive_encrypted,
  DROP CONSTRAINT IF EXISTS ck_person_attribute_kind;

DROP INDEX IF EXISTS uq_person_attribute_hash;

-- 3. 将存量 person_address（优先 current 主地址）无损迁移至 person_attribute(kind = 'address', visibility = 'editors_only')
DO $$
BEGIN
  IF to_regclass('public.person_address') IS NOT NULL THEN
    INSERT INTO public.person_attribute (
      project_id,
      person_id,
      kind,
      label,
      value_plain,
      visibility,
      origin,
      sort_order,
      created_at,
      updated_at
    )
    SELECT
      ranked.project_id,
      ranked.person_id,
      'address',
      NULL,
      ranked.addr_text,
      'editors_only',
      'asserted',
      ranked.new_sort_order,
      ranked.created_at,
      ranked.updated_at
    FROM (
      SELECT
        pa.project_id,
        pa.person_id,
        btrim(
          concat_ws(
            ' ',
            NULLIF(btrim(coalesce(pa.place ->> 'formatted', '')), ''),
            NULLIF(btrim(coalesce(pa.street_line, '')), '')
          )
        ) AS addr_text,
        (
          ROW_NUMBER() OVER (
            PARTITION BY pa.person_id
            ORDER BY
              CASE
                WHEN pa.kind = 'current' AND pa.is_primary THEN 0
                WHEN pa.kind = 'current' THEN 1
                WHEN pa.is_primary THEN 2
                ELSE 3
              END,
              pa.sort_order,
              pa.created_at
          ) - 1
        )::int AS new_sort_order,
        pa.created_at,
        pa.updated_at
      FROM public.person_address pa
    ) ranked
    WHERE ranked.addr_text <> '';

    DROP TABLE public.person_address;
  END IF;
END $$;

-- 4. 清理高敏证件类属性（id_card/passport 随加密列一并移除，避免明文落库）；将 ethnicity/religion/clan_code 无损归入 custom
DELETE FROM public.person_attribute
 WHERE kind IN ('id_card', 'passport');

UPDATE public.person_attribute
   SET label = CASE kind
                 WHEN 'ethnicity' THEN coalesce(nullif(btrim(label), ''), '民族')
                 WHEN 'religion' THEN coalesce(nullif(btrim(label), ''), '信仰')
                 WHEN 'clan_code' THEN coalesce(nullif(btrim(label), ''), '族谱号')
                 ELSE label
               END,
       kind = 'custom'
 WHERE kind IN ('ethnicity', 'religion', 'clan_code');

ALTER TABLE public.person_attribute
  DROP COLUMN IF EXISTS value_encrypted,
  DROP COLUMN IF EXISTS value_hash;

ALTER TABLE public.person_attribute
  ADD CONSTRAINT ck_person_attribute_kind CHECK (
    kind IN (
      'education_level',
      'occupation',
      'phone',
      'wechat',
      'email',
      'address',
      'custom'
    )
  );

-- 5. 移除 person_name 中的姓名拼音列
ALTER TABLE public.person_name
  DROP COLUMN IF EXISTS romanized_surname,
  DROP COLUMN IF EXISTS romanized_name,
  DROP COLUMN IF EXISTS romanized_suffix;

-- 6. 将被移除的 3 类西式/低频事件无损归入 other（在 sub_type 保留原 GEDCOM 标签名）
ALTER TABLE public.person_event
  DROP CONSTRAINT IF EXISTS ck_person_event_type;

UPDATE public.person_event
   SET sub_type = coalesce(
         nullif(btrim(sub_type), ''),
         CASE type
           WHEN 'baptism' THEN 'BAPM'
           WHEN 'census' THEN 'CENS'
           WHEN 'will' THEN 'WILL'
           ELSE sub_type
         END
       ),
       type = 'other'
 WHERE type IN ('baptism', 'census', 'will');

ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_type CHECK (
    type IN (
      'birth', 'death', 'burial', 'cremation', 'adoption',
      'engagement', 'marriage', 'divorce', 'annulment',
      'education', 'degree', 'graduation',
      'career', 'military_service', 'retirement',
      'residence', 'emigration', 'immigration',
      'other'
    )
  );

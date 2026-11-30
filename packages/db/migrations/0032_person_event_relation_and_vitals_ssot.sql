-- Spec 006 / ADR-0034 (P1-T3): person_event 单表互斥归属（person_id XOR relation_id）、
-- 升格 burial（葬事）一等事件、增加 metadata 扩展列及生卒葬 1:1 唯一索引。

ALTER TABLE public.person_event
  ALTER COLUMN person_id DROP NOT NULL;

ALTER TABLE public.person_event
  ADD COLUMN relation_id uuid,
  ADD COLUMN metadata jsonb;

ALTER TABLE public.person_event
  ADD CONSTRAINT fk_person_event_relation
  FOREIGN KEY (project_id, relation_id)
  REFERENCES public.person_relation (project_id, id)
  ON DELETE CASCADE;

CREATE INDEX idx_person_event_project_relation
  ON public.person_event (project_id, relation_id)
  WHERE relation_id IS NOT NULL;

-- 放宽事件类型枚举：加入 'burial'
ALTER TABLE public.person_event
  DROP CONSTRAINT IF EXISTS ck_person_event_type;

ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_type
  CHECK (
    type IN (
      'birth', 'education', 'career', 'marriage', 'divorce',
      'residence', 'death', 'burial', 'other'
    )
  );

-- 1. 存量 person.birth_info 回填为 birth 事件（仅在尚无 birth 事件时）
INSERT INTO public.person_event (
  organization_id, project_id, person_id, type,
  structured_date, structured_place, description, sort_order
)
SELECT p.organization_id,
       p.project_id,
       p.id,
       'birth',
       p.birth_info->'structuredDate',
       p.birth_info->'structuredPlace',
       NULLIF(btrim(p.birth_info->>'summary'), ''),
       0
  FROM public.person p
 WHERE p.birth_info IS NOT NULL
   AND (
     p.birth_info->'structuredDate' IS NOT NULL
     OR p.birth_info->'structuredPlace' IS NOT NULL
     OR NULLIF(btrim(p.birth_info->>'summary'), '') IS NOT NULL
   )
   AND NOT EXISTS (
     SELECT 1
       FROM public.person_event e
      WHERE e.project_id = p.project_id
        AND e.person_id = p.id
        AND e.type = 'birth'
   );

-- 2. 存量 person.death_info 回填为 death 事件（含 cause / manualAge metadata）
INSERT INTO public.person_event (
  organization_id, project_id, person_id, type,
  structured_date, structured_place, description, metadata, sort_order
)
SELECT p.organization_id,
       p.project_id,
       p.id,
       'death',
       p.death_info->'structuredDate',
       p.death_info->'structuredPlace',
       NULLIF(btrim(p.death_info->>'summary'), ''),
       NULLIF(
         jsonb_strip_nulls(
           jsonb_build_object(
             'cause', NULLIF(btrim(p.death_info->>'cause'), ''),
             'manualAge', p.death_info->'manualAge'
           )
         ),
         '{}'::jsonb
       ),
       0
  FROM public.person p
 WHERE p.death_info IS NOT NULL
   AND (
     p.death_info->'structuredDate' IS NOT NULL
     OR p.death_info->'structuredPlace' IS NOT NULL
     OR NULLIF(btrim(p.death_info->>'summary'), '') IS NOT NULL
     OR NULLIF(btrim(p.death_info->>'cause'), '') IS NOT NULL
     OR p.death_info->'manualAge' IS NOT NULL
   )
   AND NOT EXISTS (
     SELECT 1
       FROM public.person_event e
      WHERE e.project_id = p.project_id
        AND e.person_id = p.id
        AND e.type = 'death'
   );

-- 3. 存量 person.death_info 葬事字段回填为独立 burial 事件
INSERT INTO public.person_event (
  organization_id, project_id, person_id, type,
  structured_date, structured_place, sort_order
)
SELECT p.organization_id,
       p.project_id,
       p.id,
       'burial',
       p.death_info->'structuredBurialDate',
       p.death_info->'structuredBurialPlace',
       0
  FROM public.person p
 WHERE p.death_info IS NOT NULL
   AND (
     p.death_info->'structuredBurialDate' IS NOT NULL
     OR p.death_info->'structuredBurialPlace' IS NOT NULL
   )
   AND NOT EXISTS (
     SELECT 1
       FROM public.person_event e
      WHERE e.project_id = p.project_id
        AND e.person_id = p.id
        AND e.type = 'burial'
   );

-- 4. 存量个人 marriage/divorce 事件迁移至对应的 spouse/partner 关系边并去重
WITH matched_rel AS (
  SELECT e.project_id,
         e.id AS event_id,
         (
           SELECT r.id
             FROM public.person_relation r
            WHERE r.project_id = e.project_id
              AND r.kind IN ('spouse', 'partner')
              AND (r.from_person_id = e.person_id OR r.to_person_id = e.person_id)
            ORDER BY r.sort_order NULLS LAST, r.created_at ASC, r.id ASC
            LIMIT 1
         ) AS target_relation_id
    FROM public.person_event e
   WHERE e.type IN ('marriage', 'divorce')
     AND e.person_id IS NOT NULL
)
UPDATE public.person_event e
   SET relation_id = m.target_relation_id,
       person_id = NULL
  FROM matched_rel m
 WHERE e.project_id = m.project_id
   AND e.id = m.event_id
   AND m.target_relation_id IS NOT NULL;

-- 无法归属到任何配偶关系的孤立旧婚离记录改为 other 保留历史文本，避免违反归属约束
UPDATE public.person_event
   SET type = 'other'
 WHERE type IN ('marriage', 'divorce')
   AND relation_id IS NULL;

-- 清理同一夫妻边上完全重复的 marriage/divorce 副本（保留最早一条）
WITH ranked_couple AS (
  SELECT project_id,
         id,
         row_number() OVER (
           PARTITION BY project_id, relation_id, type,
                        coalesce(structured_date::text, ''),
                        coalesce(structured_place::text, ''),
                        coalesce(description, '')
           ORDER BY sort_order ASC, created_at ASC, id ASC
         ) AS rn
    FROM public.person_event
   WHERE relation_id IS NOT NULL
)
DELETE FROM public.person_event e
 USING ranked_couple rc
 WHERE e.project_id = rc.project_id
   AND e.id = rc.id
   AND rc.rn > 1;

-- 清理同一人物上重复的 birth/death/burial 记录（保留最早一条）
WITH ranked_vital AS (
  SELECT project_id,
         id,
         row_number() OVER (
           PARTITION BY project_id, person_id, type
           ORDER BY sort_order ASC, created_at ASC, id ASC
         ) AS rn
    FROM public.person_event
   WHERE person_id IS NOT NULL
     AND type IN ('birth', 'death', 'burial')
)
DELETE FROM public.person_event e
 USING ranked_vital rv
 WHERE e.project_id = rv.project_id
   AND e.id = rv.id
   AND rv.rn > 1;

-- 5. 施加物理层不变量约束
ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_owner_xor
  CHECK ((person_id IS NOT NULL) <> (relation_id IS NOT NULL));

ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_type_owner
  CHECK (
    (type IN ('marriage', 'divorce') AND relation_id IS NOT NULL)
    OR (type NOT IN ('marriage', 'divorce') AND person_id IS NOT NULL)
  );

CREATE UNIQUE INDEX uq_person_event_singleton_vital
  ON public.person_event (project_id, person_id, type)
  WHERE person_id IS NOT NULL AND type IN ('birth', 'death', 'burial');

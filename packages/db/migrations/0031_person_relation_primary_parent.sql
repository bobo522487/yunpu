-- Spec 006 / ADR-0034 (P1-T2): 为 person_relation 增加 is_primary 主脉边标记，
-- 并重写 lineage_projection 选主父规则，彻底废除按 from_person_id UUID 字典序随机选父。

ALTER TABLE public.person_relation
  ADD COLUMN is_primary boolean NOT NULL DEFAULT false;

ALTER TABLE public.person_relation
  ADD CONSTRAINT ck_person_relation_primary_kind
  CHECK (
    NOT is_primary
    OR kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
  );

CREATE UNIQUE INDEX uq_person_relation_primary_parent
  ON public.person_relation (project_id, to_person_id)
  WHERE is_primary = true;

-- 确定性选主脉父节点：
-- 1. 显式主脉边 is_primary = true 最高优先
-- 2. 父节点自身在同项目内拥有父脉边优先（避免外姓配偶截断主脉）
-- 3. 男性父辈优先（中式传统主脉默认）
-- 4. 关系类型权重：biological_parent < adoptive_parent < ritual_heir
-- 5. 创建时间升序（r.created_at ASC, r.id ASC），彻底废除按 from_person_id UUID 排序
CREATE OR REPLACE FUNCTION app.lineage_primary_parent(p_project uuid, p_child uuid)
RETURNS uuid
LANGUAGE sql STABLE
SET search_path = public, pg_catalog
AS $$
  SELECT r.from_person_id
    FROM public.person_relation r
    JOIN public.person p
      ON p.project_id = r.project_id
     AND p.id = r.from_person_id
   WHERE r.project_id = p_project
     AND r.to_person_id = p_child
     AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
   ORDER BY r.is_primary DESC,
            CASE
              WHEN EXISTS (
                SELECT 1
                  FROM public.person_relation pr
                 WHERE pr.project_id = r.project_id
                   AND pr.to_person_id = r.from_person_id
                   AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
              ) THEN 0
              ELSE 1
            END,
            CASE p.sex
              WHEN 'male' THEN 0
              WHEN 'female' THEN 1
              ELSE 2
            END,
            CASE r.kind
              WHEN 'biological_parent' THEN 0
              WHEN 'adoptive_parent' THEN 1
              ELSE 2
            END,
            r.created_at ASC,
            r.id ASC
   LIMIT 1
$$;

CREATE OR REPLACE FUNCTION app.rebuild_project_lineage(p_project uuid)
RETURNS void
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_org uuid;
BEGIN
  SELECT organization_id INTO v_org
    FROM public.project
   WHERE id = p_project;
  IF v_org IS NULL THEN
    RETURN;
  END IF;

  INSERT INTO public.lineage_projection AS lp
    (organization_id, project_id, person_id, primary_path, generation, updated_at)
  WITH RECURSIVE ranked_parent AS (
    SELECT DISTINCT ON (r.to_person_id)
           r.to_person_id AS person_id,
           r.from_person_id AS parent_id
      FROM public.person_relation r
      JOIN public.person p
        ON p.project_id = r.project_id
       AND p.id = r.from_person_id
     WHERE r.project_id = p_project
       AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
     ORDER BY r.to_person_id,
              r.is_primary DESC,
              CASE
                WHEN EXISTS (
                  SELECT 1
                    FROM public.person_relation pr
                   WHERE pr.project_id = r.project_id
                     AND pr.to_person_id = r.from_person_id
                     AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
                ) THEN 0
                ELSE 1
              END,
              CASE p.sex
                WHEN 'male' THEN 0
                WHEN 'female' THEN 1
                ELSE 2
              END,
              CASE r.kind
                WHEN 'biological_parent' THEN 0
                WHEN 'adoptive_parent' THEN 1
                ELSE 2
              END,
              r.created_at ASC,
              r.id ASC
  ),
  rebuilt AS (
    SELECT p.id AS person_id,
           app.lineage_label(p.id) AS primary_path,
           0 AS generation
      FROM public.person p
     WHERE p.project_id = p_project
       AND NOT EXISTS (
         SELECT 1 FROM ranked_parent rp WHERE rp.person_id = p.id
       )
    UNION ALL
    SELECT rp.person_id,
           (b.primary_path || app.lineage_label(rp.person_id)),
           b.generation + 1
      FROM ranked_parent rp
      JOIN rebuilt b ON b.person_id = rp.parent_id
     WHERE strpos(b.primary_path::text, app.lineage_label(rp.person_id)::text) = 0
  )
  SELECT v_org, p_project, r.person_id, r.primary_path, r.generation, clock_timestamp()
    FROM rebuilt r
  ON CONFLICT (project_id, person_id) DO UPDATE
     SET primary_path = EXCLUDED.primary_path,
         generation = EXCLUDED.generation,
         updated_at = clock_timestamp()
   WHERE lp.primary_path IS DISTINCT FROM EXCLUDED.primary_path
      OR lp.generation IS DISTINCT FROM EXCLUDED.generation;
END;
$$;

-- 回填存量项目主脉投影，修正历史 UUID 字典序错挂记录
DO $$
DECLARE
  v_proj uuid;
BEGIN
  FOR v_proj IN SELECT id FROM public.project LOOP
    PERFORM app.rebuild_project_lineage(v_proj);
  END LOOP;
END;
$$;

-- 批量写入 person_relation 触发器性能优化：
-- 1. 将 trg_person_relation_no_cycle 从行级 O(E * depth) 递归升级为语句级批量查环：
--    小批量（<= 8 条亲子边）走单边递归快速路径；大批量走 Kahn 拓扑剥离，O(V + E) 无重复遍历。
-- 2. 将内部只读不变量与投影重建触发器函数（check_ancestor_cycle_batch、
--    check_relation_same_lineage、enforce_parent_limit、rebuild_project_lineage）
--    统一设为 SECURITY DEFINER (OWNER TO rls_definer)，消除 FORCE RLS 下每行扫描重复调用
--    app.project_role(project_id) 的数万次开销；写权限仍由 person_relation RLS 兜底，
--    rebuild_project_lineage 入口单次校验 project_role。
-- 3. 将 rebuild_project_lineage 中按行执行的相关 EXISTS 子查询改为一次性 has_parent CTE。

GRANT SELECT ON public.person TO rls_definer;
GRANT SELECT ON public.person_relation TO rls_definer;
GRANT SELECT, INSERT, UPDATE ON public.lineage_projection TO rls_definer;
GRANT EXECUTE ON FUNCTION app.lineage_label(uuid) TO rls_definer;
GRANT EXECUTE ON FUNCTION app.relation_kind_is_lineage_parent(text) TO rls_definer;

-- 1. 语句级祖先环路校验（GX001）
CREATE OR REPLACE FUNCTION app.check_ancestor_cycle_batch()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_parent_count integer;
  v_proj uuid;
  v_remaining uuid[];
  v_next uuid[];
  r record;
BEGIN
  SELECT count(*)::integer
    INTO v_parent_count
    FROM new_rows
   WHERE kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir');

  IF v_parent_count = 0 THEN
    RETURN NULL;
  END IF;

  -- 小批量单边快速路径（日常编辑器单条/少量增改）
  IF v_parent_count <= 8 THEN
    FOR r IN
      SELECT project_id, id, from_person_id, to_person_id
        FROM new_rows
       WHERE kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
    LOOP
      IF r.from_person_id = r.to_person_id THEN
        RAISE EXCEPTION 'ancestor cycle detected'
          USING ERRCODE = 'GX001';
      END IF;

      IF EXISTS (
        WITH RECURSIVE descendants AS (
          SELECT pr.to_person_id AS person_id
            FROM public.person_relation pr
           WHERE pr.project_id = r.project_id
             AND pr.from_person_id = r.to_person_id
             AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
             AND pr.id IS DISTINCT FROM r.id
          UNION
          SELECT pr.to_person_id
            FROM public.person_relation pr
            JOIN descendants d ON d.person_id = pr.from_person_id
           WHERE pr.project_id = r.project_id
             AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
             AND pr.id IS DISTINCT FROM r.id
        )
        SELECT 1 FROM descendants WHERE person_id = r.from_person_id
      ) THEN
        RAISE EXCEPTION 'ancestor cycle detected'
          USING ERRCODE = 'GX001';
      END IF;
    END LOOP;

    RETURN NULL;
  END IF;

  -- 大批量导入路径（GEDCOM 批量建谱/深世代世系）：按项目执行一次 Kahn 拓扑剥离
  FOR v_proj IN
    SELECT DISTINCT project_id
      FROM new_rows
     WHERE kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
  LOOP
    SELECT COALESCE(array_agg(DISTINCT pr.to_person_id), ARRAY[]::uuid[])
      INTO v_remaining
      FROM public.person_relation pr
     WHERE pr.project_id = v_proj
       AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir');

    WHILE COALESCE(cardinality(v_remaining), 0) > 0 LOOP
      SELECT COALESCE(array_agg(DISTINCT pr.to_person_id), ARRAY[]::uuid[])
        INTO v_next
        FROM public.person_relation pr
       WHERE pr.project_id = v_proj
         AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
         AND pr.to_person_id = ANY(v_remaining)
         AND pr.from_person_id = ANY(v_remaining);

      IF COALESCE(cardinality(v_next), 0) = cardinality(v_remaining) THEN
        RAISE EXCEPTION 'ancestor cycle detected'
          USING ERRCODE = 'GX001';
      END IF;

      v_remaining := v_next;
    END LOOP;
  END LOOP;

  RETURN NULL;
END;
$$;

ALTER FUNCTION app.check_ancestor_cycle_batch() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.check_ancestor_cycle_batch() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.check_ancestor_cycle_batch() TO genealogy_app, rls_definer;

DROP TRIGGER IF EXISTS trg_person_relation_no_cycle ON public.person_relation;
DROP TRIGGER IF EXISTS trg_person_relation_no_cycle_insert ON public.person_relation;
DROP TRIGGER IF EXISTS trg_person_relation_no_cycle_update ON public.person_relation;

CREATE TRIGGER trg_person_relation_no_cycle_insert
  AFTER INSERT ON public.person_relation
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION app.check_ancestor_cycle_batch();

CREATE TRIGGER trg_person_relation_no_cycle_update
  AFTER UPDATE ON public.person_relation
  REFERENCING NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION app.check_ancestor_cycle_batch();

-- 2. 同谱系关系校验（GX014）：免去每行 2 次 RLS 重复求值
CREATE OR REPLACE FUNCTION app.check_relation_same_lineage()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  v_from_lineage uuid;
  v_to_lineage uuid;
BEGIN
  SELECT lineage_id INTO v_from_lineage
    FROM public.person
   WHERE project_id = NEW.project_id AND id = NEW.from_person_id;
  SELECT lineage_id INTO v_to_lineage
    FROM public.person
   WHERE project_id = NEW.project_id AND id = NEW.to_person_id;

  IF v_from_lineage IS NULL
     OR v_to_lineage IS NULL
     OR v_from_lineage IS DISTINCT FROM v_to_lineage THEN
    RAISE EXCEPTION '不能跨越不同谱系图建立人物关系'
      USING ERRCODE = 'GX014';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION app.check_relation_same_lineage() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.check_relation_same_lineage() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.check_relation_same_lineage() TO genealogy_app, rls_definer;

-- 3. 同类型父母边上限校验（GX011）：免去每行 RLS 重复求值
CREATE OR REPLACE FUNCTION app.enforce_parent_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog
AS $$
DECLARE
  n integer;
BEGIN
  IF NEW.kind NOT IN ('biological_parent', 'adoptive_parent') THEN
    RETURN NEW;
  END IF;
  SELECT count(*)::integer INTO n
    FROM public.person_relation r
   WHERE r.project_id = NEW.project_id
     AND r.to_person_id = NEW.to_person_id
     AND r.kind = NEW.kind;
  IF n > 2 THEN
    RAISE EXCEPTION 'parent limit'
      USING ERRCODE = 'GX011';
  END IF;
  RETURN NEW;
END;
$$;

ALTER FUNCTION app.enforce_parent_limit() OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.enforce_parent_limit() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.enforce_parent_limit() TO genealogy_app, rls_definer;

-- 4. 谱系投影全量重建：入口单次权限校验 + SECURITY DEFINER + 消除相关 EXISTS 子查询
CREATE OR REPLACE FUNCTION app.rebuild_project_lineage(p_project uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  IF app.current_user_id() IS NOT NULL
     AND app.project_role(p_project) NOT IN ('owner', 'admin', 'editor') THEN
    RAISE EXCEPTION '无权执行该操作'
      USING ERRCODE = 'GX006';
  END IF;

  INSERT INTO public.lineage_projection AS lp
    (project_id, person_id, primary_path, generation, updated_at)
  WITH RECURSIVE has_parent AS (
    SELECT DISTINCT pr.to_person_id AS person_id
      FROM public.person_relation pr
     WHERE pr.project_id = p_project
       AND pr.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
  ),
  ranked_parent AS (
    SELECT DISTINCT ON (r.to_person_id)
           r.to_person_id AS person_id,
           r.from_person_id AS parent_id
      FROM public.person_relation r
      JOIN public.person p
        ON p.project_id = r.project_id
       AND p.id = r.from_person_id
      LEFT JOIN has_parent hp
        ON hp.person_id = r.from_person_id
     WHERE r.project_id = p_project
       AND r.kind IN ('biological_parent', 'adoptive_parent', 'ritual_heir')
     ORDER BY r.to_person_id,
              r.is_primary DESC,
              CASE WHEN hp.person_id IS NOT NULL THEN 0 ELSE 1 END,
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
     WHERE NOT (b.primary_path @> app.lineage_label(rp.person_id))
  )
  SELECT p_project, r.person_id, r.primary_path, r.generation, clock_timestamp()
    FROM rebuilt r
  ON CONFLICT (project_id, person_id) DO UPDATE
     SET primary_path = EXCLUDED.primary_path,
         generation = EXCLUDED.generation,
         updated_at = clock_timestamp()
   WHERE lp.primary_path IS DISTINCT FROM EXCLUDED.primary_path
      OR lp.generation IS DISTINCT FROM EXCLUDED.generation;
END;
$$;

ALTER FUNCTION app.rebuild_project_lineage(uuid) OWNER TO rls_definer;
REVOKE ALL ON FUNCTION app.rebuild_project_lineage(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.rebuild_project_lineage(uuid) TO genealogy_app, rls_definer;

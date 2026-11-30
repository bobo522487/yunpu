-- Spec 006 / ADR-0034 (P1-T4): person 表列级瘦身。
-- 7 个展示快照列转为单一真源：姓名 -> person_name，生卒葬 -> person_event，
-- 兄弟排序 -> person_relation.sort_order；display_name 变为只读派生索引列。

ALTER TABLE public.person_name
  ADD COLUMN IF NOT EXISTS romanized_suffix text;

-- 存量回填可能覆盖归档组织的历史数据，临时关闭“归档拒写”守卫；事务末尾恢复。
ALTER TABLE public.person_name DISABLE TRIGGER trg_reject_archived_org_person_name;
ALTER TABLE public.person DISABLE TRIGGER trg_reject_archived_org_person;
ALTER TABLE public.person_relation DISABLE TRIGGER trg_reject_archived_org_person_relation;

-- 存量 romanized_suffix 回填到主姓名别名（保留信息后再删person列）
UPDATE public.person_name pn
   SET romanized_suffix = p.romanized_suffix
  FROM public.person p
 WHERE pn.project_id = p.project_id
   AND pn.person_id = p.id
   AND pn.is_primary
   AND p.romanized_suffix IS NOT NULL
   AND pn.romanized_suffix IS NULL;

ALTER TABLE public.person
  ADD COLUMN IF NOT EXISTS display_name text NOT NULL DEFAULT '';

UPDATE public.person p
   SET display_name = COALESCE((
         SELECT pn.value
           FROM public.person_name pn
          WHERE pn.project_id = p.project_id
            AND pn.person_id = p.id
            AND pn.is_primary
          LIMIT 1
       ), COALESCE(p.surname, ''));

-- 兄弟顺序迁移到主父辈边的 sort_order（仅主脉边，避免污染其它关系）
UPDATE public.person_relation pr
   SET sort_order = p.sibling_order
  FROM public.person p
 WHERE pr.project_id = p.project_id
   AND pr.to_person_id = p.id
   AND pr.is_primary
   AND p.sibling_order IS NOT NULL
   AND pr.sort_order IS NULL;

-- 只读派生索引列：由主姓名（回退姓）在事务内自动维护
CREATE OR REPLACE FUNCTION app.sync_person_display_name()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  target_person_id uuid;
  target_project_id uuid;
BEGIN
  target_person_id := COALESCE(NEW.person_id, OLD.person_id);
  target_project_id := COALESCE(NEW.project_id, OLD.project_id);

  UPDATE public.person p
     SET display_name = COALESCE((
           SELECT pn.value
             FROM public.person_name pn
            WHERE pn.project_id = p.project_id
              AND pn.person_id = p.id
              AND pn.is_primary
            LIMIT 1
         ), COALESCE(p.surname, ''))
   WHERE p.project_id = target_project_id
     AND p.id = target_person_id;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_person_name_display_name ON public.person_name;
CREATE TRIGGER trg_person_name_display_name
AFTER INSERT OR UPDATE OF value, surname, is_primary OR DELETE
ON public.person_name
FOR EACH ROW EXECUTE FUNCTION app.sync_person_display_name();

ALTER TABLE public.person_name ENABLE TRIGGER trg_reject_archived_org_person_name;
ALTER TABLE public.person ENABLE TRIGGER trg_reject_archived_org_person;
ALTER TABLE public.person_relation ENABLE TRIGGER trg_reject_archived_org_person_relation;

ALTER TABLE public.person
  DROP CONSTRAINT IF EXISTS ck_person_sibling_order;

ALTER TABLE public.person
  DROP COLUMN IF EXISTS given_name,
  DROP COLUMN IF EXISTS romanized_surname,
  DROP COLUMN IF EXISTS romanized_name,
  DROP COLUMN IF EXISTS romanized_suffix,
  DROP COLUMN IF EXISTS birth_info,
  DROP COLUMN IF EXISTS death_info,
  DROP COLUMN IF EXISTS sibling_order;

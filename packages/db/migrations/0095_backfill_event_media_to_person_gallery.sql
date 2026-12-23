-- ADR-0159 修订：将此前仅挂在 person_event 下的证据照片补齐至对应人物的个人照片栏（target_type = 'person'）
INSERT INTO media_link (project_id, asset_id, target_type, target_id, role, sort_order)
SELECT DISTINCT
  ml.project_id,
  ml.asset_id,
  'person'::text AS target_type,
  owners.person_id AS target_id,
  'gallery'::text AS role,
  0 AS sort_order
FROM media_link ml
JOIN person_event pe
  ON pe.project_id = ml.project_id
 AND pe.id = ml.target_id
CROSS JOIN LATERAL (
  SELECT pe.person_id AS person_id
  WHERE pe.person_id IS NOT NULL
  UNION
  SELECT pr.from_person_id AS person_id
  FROM person_relation pr
  WHERE pe.relation_id IS NOT NULL
    AND pr.project_id = pe.project_id
    AND pr.id = pe.relation_id
  UNION
  SELECT pr.to_person_id AS person_id
  FROM person_relation pr
  WHERE pe.relation_id IS NOT NULL
    AND pr.project_id = pe.project_id
    AND pr.id = pe.relation_id
) owners
WHERE ml.target_type = 'person_event'
  AND NOT EXISTS (
    SELECT 1
    FROM media_link existing
    WHERE existing.project_id = ml.project_id
      AND existing.asset_id = ml.asset_id
      AND existing.target_type = 'person'
      AND existing.target_id = owners.person_id
  );

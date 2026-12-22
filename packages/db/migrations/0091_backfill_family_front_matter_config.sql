-- ADR-0155: 将存量家族最近更新谱书中的封面/扉页视觉模板、字段排版微调、封面显隐开关与公共版权文案
-- 回填至 project_layout_config.layout_config（幂等，仅补全缺失键，不覆盖已设置的家族级值）。

WITH latest_book AS (
  SELECT DISTINCT ON (b.project_id)
    b.project_id,
    b.editor,
    b.publishing_meta
  FROM public.book b
  ORDER BY b.project_id, b.updated_at DESC, b.id DESC
),
derived AS (
  SELECT
    lb.project_id,
    jsonb_strip_nulls(
      jsonb_build_object(
        'pageTemplates', lb.publishing_meta->'pageTemplates',
        'frontMatterFieldStyles', lb.publishing_meta->'fieldStyles',
        'showCoverHallName', lb.publishing_meta->'showCoverHallName',
        'showCoverVolume', lb.publishing_meta->'showCoverVolume',
        'showCoverEditor', lb.publishing_meta->'showCoverEditor',
        'showCoverCompilationDate', lb.publishing_meta->'showCoverCompilationDate',
        'frontMatterDefaults', NULLIF(
          jsonb_strip_nulls(
            jsonb_build_object(
              'showCoverPage', lb.publishing_meta->'showCoverPage',
              'showTitlePage', lb.publishing_meta->'showTitlePage',
              'coverSubtitle', NULLIF(lb.publishing_meta->>'coverSubtitle', ''),
              'editor', NULLIF(btrim(lb.editor), ''),
              'responsibleEditor', NULLIF(lb.publishing_meta->>'responsibleEditor', ''),
              'editorialBoard', NULLIF(lb.publishing_meta->>'editorialBoard', ''),
              'publisher', NULLIF(lb.publishing_meta->>'publisher', ''),
              'summary', NULLIF(lb.publishing_meta->>'summary', ''),
              'hiddenFields', lb.publishing_meta->'hiddenFields'
            )
          ),
          '{}'::jsonb
        )
      )
    ) AS patch
  FROM latest_book lb
)
UPDATE public.project_layout_config plc
SET
  layout_config = derived.patch || plc.layout_config,
  updated_at = clock_timestamp()
FROM derived
WHERE plc.project_id = derived.project_id
  AND derived.patch <> '{}'::jsonb
  AND (derived.patch || plc.layout_config) IS DISTINCT FROM plc.layout_config;

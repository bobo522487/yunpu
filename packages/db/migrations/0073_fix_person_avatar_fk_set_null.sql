-- ADR-0119: 修复 0039 遗漏：复合外键 fk_person_avatar_asset 仅置空 avatar_asset_id，避免 ON DELETE SET NULL 尝试置空 NOT NULL 的 project_id。
ALTER TABLE public.person
  DROP CONSTRAINT IF EXISTS fk_person_avatar_asset;

ALTER TABLE public.person
  ADD CONSTRAINT fk_person_avatar_asset FOREIGN KEY (project_id, avatar_asset_id)
    REFERENCES public.media_asset (project_id, id) ON DELETE SET NULL (avatar_asset_id);

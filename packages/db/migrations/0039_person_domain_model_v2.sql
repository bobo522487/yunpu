-- 0039: Person domain model v2 Phase 1 (ADR-0041).
-- 1. Create media_asset (images only), media_link, person_attribute (encrypted PII + blind index), person_address.
-- 2. Upgrade person (privacy_level, avatar_asset_id, merged_into_id, extras),
--    person_name (former kind, sort_order),
--    person_event (GEDCOM 7.0 15+4 event types, sub_type, sort_date, visibility, origin, extras).
-- 3. Enable FORCE RLS, tenant policies, and grants for all new tables.

-- 1. Create media_asset (images only, ADR-0019 namespace isolation)
CREATE TABLE public.media_asset (
  project_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT uuidv7(),
  organization_id uuid NOT NULL,
  namespace text NOT NULL DEFAULT 'projects',
  object_key text NOT NULL,
  mime_type text NOT NULL,
  size_bytes bigint NOT NULL,
  width integer,
  height integer,
  sha256 text,
  title text,
  caption text,
  taken_at jsonb,
  taken_place jsonb,
  visibility text NOT NULL DEFAULT 'clan',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_media_asset PRIMARY KEY (project_id, id),
  CONSTRAINT fk_media_asset_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_media_asset_namespace CHECK (namespace IN ('projects', 'article-assets')),
  CONSTRAINT ck_media_asset_mime_type CHECK (mime_type IN ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  CONSTRAINT ck_media_asset_size_non_negative CHECK (size_bytes >= 0),
  CONSTRAINT ck_media_asset_visibility CHECK (visibility IN ('public', 'clan', 'editors_only'))
);

CREATE UNIQUE INDEX uq_media_asset_project_sha256
  ON public.media_asset (project_id, sha256)
  WHERE sha256 IS NOT NULL;
CREATE INDEX idx_media_asset_org_project
  ON public.media_asset (organization_id, project_id);

-- 2. Upgrade person table
ALTER TABLE public.person
  ADD COLUMN IF NOT EXISTS privacy_level text NOT NULL DEFAULT 'clan',
  ADD COLUMN IF NOT EXISTS avatar_asset_id uuid,
  ADD COLUMN IF NOT EXISTS merged_into_id uuid,
  ADD COLUMN IF NOT EXISTS extras jsonb;

ALTER TABLE public.person
  ADD CONSTRAINT fk_person_avatar_asset FOREIGN KEY (project_id, avatar_asset_id)
    REFERENCES public.media_asset (project_id, id) ON DELETE SET NULL,
  ADD CONSTRAINT fk_person_merged_into FOREIGN KEY (project_id, merged_into_id)
    REFERENCES public.person (project_id, id) ON DELETE SET NULL,
  ADD CONSTRAINT ck_person_privacy_level CHECK (privacy_level IN ('public', 'clan', 'editors_only')),
  ADD CONSTRAINT ck_person_not_self_merged CHECK (merged_into_id IS NULL OR merged_into_id <> id);

-- 3. Upgrade person_name table
ALTER TABLE public.person_name
  ADD COLUMN IF NOT EXISTS sort_order integer NOT NULL DEFAULT 0;

ALTER TABLE public.person_name
  DROP CONSTRAINT IF EXISTS ck_person_name_kind;

ALTER TABLE public.person_name
  ADD CONSTRAINT ck_person_name_kind CHECK (
    kind IN ('formal', 'courtesy', 'art', 'milk', 'genealogy', 'posthumous', 'former', 'other')
  ),
  ADD CONSTRAINT ck_person_name_sort_order CHECK (sort_order >= 0);

-- 4. Create person_attribute table (attributes + encrypted PII + blind index)
CREATE TABLE public.person_attribute (
  project_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT uuidv7(),
  organization_id uuid NOT NULL,
  person_id uuid NOT NULL,
  kind text NOT NULL,
  label text,
  value_plain text,
  value_encrypted bytea,
  value_hash text,
  visibility text NOT NULL DEFAULT 'clan',
  origin text NOT NULL DEFAULT 'asserted',
  valid_period jsonb,
  metadata jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_person_attribute PRIMARY KEY (project_id, id),
  CONSTRAINT fk_person_attribute_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_person_attribute_person FOREIGN KEY (project_id, person_id)
    REFERENCES public.person (project_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_person_attribute_kind CHECK (
    kind IN (
      'id_card', 'passport', 'phone', 'wechat', 'email',
      'ethnicity', 'religion', 'occupation', 'education_level', 'clan_code', 'custom'
    )
  ),
  CONSTRAINT ck_person_attribute_custom_label CHECK (
    kind <> 'custom' OR btrim(coalesce(label, '')) <> ''
  ),
  CONSTRAINT ck_person_attribute_sensitive_encrypted CHECK (
    kind NOT IN ('id_card', 'passport')
    OR (value_encrypted IS NOT NULL AND value_hash IS NOT NULL AND visibility = 'editors_only')
  ),
  CONSTRAINT ck_person_attribute_visibility CHECK (visibility IN ('public', 'clan', 'editors_only')),
  CONSTRAINT ck_person_attribute_origin CHECK (origin IN ('asserted', 'imported', 'inferred')),
  CONSTRAINT ck_person_attribute_sort_order CHECK (sort_order >= 0)
);

CREATE UNIQUE INDEX uq_person_attribute_hash
  ON public.person_attribute (project_id, kind, value_hash)
  WHERE value_hash IS NOT NULL;
CREATE INDEX idx_person_attribute_org_project
  ON public.person_attribute (organization_id, project_id);
CREATE INDEX idx_person_attribute_project_person
  ON public.person_attribute (project_id, person_id);

-- 5. Create person_address table (GEDCOM 7.0 ADDR state, distinct from RESI event)
CREATE TABLE public.person_address (
  project_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT uuidv7(),
  organization_id uuid NOT NULL,
  person_id uuid NOT NULL,
  kind text NOT NULL,
  place jsonb,
  street_line text,
  postal_code text,
  is_primary boolean NOT NULL DEFAULT false,
  visibility text NOT NULL DEFAULT 'editors_only',
  valid_from jsonb,
  valid_to jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_person_address PRIMARY KEY (project_id, id),
  CONSTRAINT fk_person_address_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_person_address_person FOREIGN KEY (project_id, person_id)
    REFERENCES public.person (project_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_person_address_kind CHECK (
    kind IN ('current', 'hukou', 'ancestral', 'mailing', 'work', 'other')
  ),
  CONSTRAINT ck_person_address_visibility CHECK (visibility IN ('public', 'clan', 'editors_only')),
  CONSTRAINT ck_person_address_sort_order CHECK (sort_order >= 0)
);

CREATE UNIQUE INDEX uq_person_address_primary_kind
  ON public.person_address (project_id, person_id, kind)
  WHERE is_primary;
CREATE INDEX idx_person_address_org_project
  ON public.person_address (organization_id, project_id);
CREATE INDEX idx_person_address_project_person
  ON public.person_address (project_id, person_id);

-- 6. Upgrade person_event table (GEDCOM 7.0 alignment)
ALTER TABLE public.person_event
  ADD COLUMN IF NOT EXISTS sub_type text,
  ADD COLUMN IF NOT EXISTS sort_date date,
  ADD COLUMN IF NOT EXISTS visibility text NOT NULL DEFAULT 'clan',
  ADD COLUMN IF NOT EXISTS origin text NOT NULL DEFAULT 'asserted',
  ADD COLUMN IF NOT EXISTS extras jsonb;

ALTER TABLE public.person_event
  DROP CONSTRAINT IF EXISTS ck_person_event_type,
  DROP CONSTRAINT IF EXISTS ck_person_event_type_owner;

DROP INDEX IF EXISTS uq_person_event_singleton_vital;

ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_type CHECK (
    type IN (
      'birth', 'death', 'burial', 'cremation', 'adoption',
      'education', 'graduation', 'career', 'retirement', 'residence',
      'emigration', 'immigration', 'census', 'will',
      'engagement', 'marriage', 'divorce', 'annulment', 'other'
    )
  ),
  ADD CONSTRAINT ck_person_event_type_owner CHECK (
    (type IN ('engagement', 'marriage', 'divorce', 'annulment') AND relation_id IS NOT NULL)
    OR (type NOT IN ('engagement', 'marriage', 'divorce', 'annulment') AND person_id IS NOT NULL)
  ),
  ADD CONSTRAINT ck_person_event_visibility CHECK (visibility IN ('public', 'clan', 'editors_only')),
  ADD CONSTRAINT ck_person_event_origin CHECK (origin IN ('asserted', 'imported', 'inferred'));

CREATE UNIQUE INDEX uq_person_event_singleton_vital
  ON public.person_event (project_id, person_id, type)
  WHERE person_id IS NOT NULL AND type IN ('birth', 'death', 'burial', 'cremation');

CREATE INDEX idx_person_event_project_sort_date
  ON public.person_event (project_id, sort_date)
  WHERE sort_date IS NOT NULL;

-- 7. Create media_link table (many-to-many image attachment with crop_rect)
CREATE TABLE public.media_link (
  project_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT uuidv7(),
  organization_id uuid NOT NULL,
  asset_id uuid NOT NULL,
  target_type text NOT NULL,
  target_id uuid NOT NULL,
  role text NOT NULL DEFAULT 'gallery',
  crop_rect jsonb,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT pk_media_link PRIMARY KEY (project_id, id),
  CONSTRAINT fk_media_link_project FOREIGN KEY (organization_id, project_id)
    REFERENCES public.project (organization_id, id) ON DELETE CASCADE,
  CONSTRAINT fk_media_link_asset FOREIGN KEY (project_id, asset_id)
    REFERENCES public.media_asset (project_id, id) ON DELETE CASCADE,
  CONSTRAINT ck_media_link_target_type CHECK (target_type IN ('person', 'person_event', 'person_relation')),
  CONSTRAINT ck_media_link_role CHECK (role IN ('avatar', 'gallery', 'document', 'tombstone')),
  CONSTRAINT ck_media_link_sort_order CHECK (sort_order >= 0)
);

CREATE UNIQUE INDEX uq_media_link_person_avatar
  ON public.media_link (project_id, target_id)
  WHERE target_type = 'person' AND role = 'avatar';
CREATE INDEX idx_media_link_org_project
  ON public.media_link (organization_id, project_id);
CREATE INDEX idx_media_link_target
  ON public.media_link (project_id, target_type, target_id);

-- 8. Enable FORCE RLS, tenant policies, and grants on all 4 new tables
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['media_asset', 'media_link', 'person_attribute', 'person_address']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format(
      'CREATE POLICY tenant_select ON public.%I AS PERMISSIVE FOR SELECT TO genealogy_app USING (organization_id = ANY (app.visible_org_array()))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_insert ON public.%I AS PERMISSIVE FOR INSERT TO genealogy_app WITH CHECK (organization_id = ANY (app.visible_org_array()) AND app.member_role(organization_id) IN (''editor'', ''admin''))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_update ON public.%I AS PERMISSIVE FOR UPDATE TO genealogy_app USING (organization_id = ANY (app.visible_org_array()) AND app.member_role(organization_id) IN (''editor'', ''admin'')) WITH CHECK (organization_id = ANY (app.visible_org_array()) AND app.member_role(organization_id) IN (''editor'', ''admin''))',
      tbl
    );
    EXECUTE format(
      'CREATE POLICY tenant_delete ON public.%I AS PERMISSIVE FOR DELETE TO genealogy_app USING (organization_id = ANY (app.visible_org_array()) AND app.member_role(organization_id) IN (''editor'', ''admin''))',
      tbl
    );
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO genealogy_app', tbl);
  END LOOP;
END $$;

-- ADR-0160: person_name.kind 新增一等枚举值 title（封号），并同步对齐 common 约束

ALTER TABLE public.person_name
  DROP CONSTRAINT IF EXISTS ck_person_name_kind;

ALTER TABLE public.person_name
  ADD CONSTRAINT ck_person_name_kind
  CHECK (
    kind IN (
      'formal',
      'common',
      'aka',
      'courtesy',
      'art',
      'milk',
      'genealogy',
      'title',
      'posthumous',
      'former',
      'other'
    )
  );

-- ADR-0117: 为人物称谓「常用名（身份证名）」新增独立枚举值 common，
-- 避免与主名（is_primary = true, kind = 'formal'）在同名时触发 uq_person_name_kind_value 唯一索引冲突。
-- 历史枚举值 milk / former / genealogy 保留兼容读取。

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
      'posthumous',
      'former',
      'other'
    )
  );

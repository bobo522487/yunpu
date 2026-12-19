-- ADR-0127: 新增硬壳精装大度16开纸张尺寸枚举值 d16_210x285 (210mm x 285mm)

ALTER TABLE public.book_edition
  DROP CONSTRAINT IF EXISTS ck_book_edition_paper_size;

ALTER TABLE public.book_edition
  ADD CONSTRAINT ck_book_edition_paper_size
  CHECK (
    paper_size IN (
      'thread_185x290',
      'd16_210x285',
      'a4_210x297',
      'k16_185x260'
    )
  );

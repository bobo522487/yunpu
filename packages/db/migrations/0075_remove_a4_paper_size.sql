-- Remove legacy standard A4 paper size; keep only the 3 canonical genealogy book sizes:
-- thread_185x290 (185x290mm), d16_210x285 (210x285mm), k16_185x260 (185x260mm).

UPDATE public.book_edition
SET paper_size = 'd16_210x285'
WHERE paper_size = 'a4_210x297';

ALTER TABLE public.book_edition
  DROP CONSTRAINT IF EXISTS ck_book_edition_paper_size;

ALTER TABLE public.book_edition
  ADD CONSTRAINT ck_book_edition_paper_size
  CHECK (
    paper_size IN (
      'thread_185x290',
      'd16_210x285',
      'k16_185x260'
    )
  );

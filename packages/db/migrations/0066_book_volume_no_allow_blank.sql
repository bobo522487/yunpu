-- Allow clearing book.volume_no to empty string ("") so cover, title page, and inner pages obey "empty input hides" (ADR-0102/0103).
ALTER TABLE public.book
  DROP CONSTRAINT IF EXISTS ck_book_volume_no_not_blank;

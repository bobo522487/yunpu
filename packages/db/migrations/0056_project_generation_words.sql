-- Persist family generation words (字辈) on public.project so all collaborators see the same sequence across devices and sessions.
ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS generation_words text[] NOT NULL DEFAULT '{}'::text[];

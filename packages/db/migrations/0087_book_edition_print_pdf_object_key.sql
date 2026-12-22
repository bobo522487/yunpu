-- ADR-0152: 为谱书版本表新增印刷级 PDF 对象键，与校样 PDF（pdf_object_key）双轨分离存储。
ALTER TABLE public.book_edition
  ADD COLUMN IF NOT EXISTS print_pdf_object_key text;

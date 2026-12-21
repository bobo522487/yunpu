-- ADR-0150: 为谱书版本表新增托管 PDF 对象键，供 Web 发布时上传、微信小程序鉴权下载并原生打开。
ALTER TABLE public.book_edition
  ADD COLUMN IF NOT EXISTS pdf_object_key text;

-- ADR-0078 收尾：审计 entity_type 白名单与新单表模型对齐。
--
-- 0052 移除 organization 层后，协作代码写入 entity_type = 'user' /
-- 'join_request'，但 0028 的 CHECK 只允许 organization / organization_member，
-- 导致这两类审计被 SAVEPOINT 静默吞掉。这里同时清理已删除的组织词汇。
ALTER TABLE public.audit_log
  DROP CONSTRAINT IF EXISTS ck_audit_log_entity_type;

<<<<<<< HEAD
-- 历史审计行里仍有 organization / organization_member，不能为了收紧白名单
-- 改写或删除只追加的审计记录，因此用 NOT VALID：只约束新写入。
ALTER TABLE public.audit_log
  ADD CONSTRAINT ck_audit_log_entity_type
  CHECK (entity_type IN (
    'project',
    'user',
    'join_request',
    'invite',
    'audit_log',
    'folder',
    'lineage',
    'person',
    'person_name',
    'person_relation',
    'person_event',
    'lineage_projection',
    'article',
    'article_revision',
    'book',
    'book_edition'
  )) NOT VALID;

-- 邀请角色只允许 editor / viewer（owner 通过成员管理升任）。旧 ck_invite_role
-- 仍允许组织时代的 admin，与 invite_role_check 重复且误导，直接移除旧约束。
ALTER TABLE public.invite
  DROP CONSTRAINT IF EXISTS ck_invite_role;
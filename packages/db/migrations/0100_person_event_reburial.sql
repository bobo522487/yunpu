-- 0100_person_event_reburial.sql
-- 个人生平事件新增「迁葬」（reburial）生命周期事件类型。
-- 与 burial/cremation 不同，迁葬允许同一人物多次记录，不纳入单次唯一索引。

ALTER TABLE "person_event"
  DROP CONSTRAINT IF EXISTS "ck_person_event_type";

ALTER TABLE "person_event"
  ADD CONSTRAINT "ck_person_event_type" CHECK (
    "type" IN (
      'birth', 'death', 'burial', 'reburial', 'cremation', 'adoption',
      'engagement', 'marriage', 'divorce',
      'education', 'degree', 'graduation',
      'career', 'military_service', 'retirement',
      'residence', 'emigration', 'immigration',
      'other'
    )
  );

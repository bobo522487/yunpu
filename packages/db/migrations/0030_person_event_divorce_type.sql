-- 为 person_event.type 枚举约束补充 'divorce'（离婚）事件类型，向后兼容存量记录
ALTER TABLE "person_event" DROP CONSTRAINT IF EXISTS "ck_person_event_type";

ALTER TABLE "person_event" ADD CONSTRAINT "ck_person_event_type"
  CHECK ("type" IN ('birth', 'education', 'career', 'marriage', 'divorce', 'residence', 'death', 'other'));

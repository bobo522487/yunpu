-- 扩充 person_event.type 枚举约束：新增 'baptism'（洗礼）、'degree'（学位）、'military_service'（兵役）
ALTER TABLE public.person_event
  DROP CONSTRAINT IF EXISTS ck_person_event_type;

ALTER TABLE public.person_event
  ADD CONSTRAINT ck_person_event_type CHECK (
    type IN (
      'birth', 'death', 'burial', 'cremation', 'adoption', 'baptism',
      'education', 'graduation', 'degree',
      'career', 'military_service', 'retirement',
      'residence', 'emigration', 'immigration', 'census', 'will',
      'engagement', 'marriage', 'divorce', 'annulment', 'other'
    )
  );

-- CHIFAA demo safety cleanup (non-destructive)
-- Keeps fictional KB records for staff review, but removes their clinical approval
-- and any message citation that could make them appear medically validated.
BEGIN;

UPDATE kb_items
SET approval_status = 'Draft',
    clinical_reviewer = NULL,
    review_date = NULL,
    expiry_date = NULL
WHERE is_fictional = TRUE;

UPDATE messages
SET content_id = NULL
WHERE content_id IN (
  SELECT content_id FROM kb_items WHERE is_fictional = TRUE
);

COMMIT;

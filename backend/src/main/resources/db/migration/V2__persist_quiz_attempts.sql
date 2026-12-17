-- Preserve every completed questionnaire, its exact scoring rules, and retry identity.
ALTER TABLE quiz_results
    ADD COLUMN submission_id UUID,
    ADD COLUMN questionnaire_version VARCHAR(30),
    ADD COLUMN scoring_version VARCHAR(30),
    ADD COLUMN answers JSONB,
    ADD COLUMN scores JSONB,
    ADD COLUMN recommended_plan_id VARCHAR(20),
    ADD COLUMN request_fingerprint VARCHAR(64),
    ADD COLUMN completed_at TIMESTAMPTZ;

-- V1 rows did not contain answer-level data. Keep them explicitly marked as legacy
-- instead of inventing answers or recalculating historical results.
UPDATE quiz_results
SET submission_id = id,
    questionnaire_version = 'legacy-v0',
    scoring_version = 'legacy-v0',
    answers = '[]'::jsonb,
    scores = '{}'::jsonb,
    recommended_plan_id = CASE
        WHEN type IN ('perfectionist', 'anxious') THEN 'fear'
        ELSE 'full'
    END,
    request_fingerprint = id::text,
    completed_at = taken_at;

ALTER TABLE quiz_results
    ALTER COLUMN submission_id SET NOT NULL,
    ALTER COLUMN questionnaire_version SET NOT NULL,
    ALTER COLUMN scoring_version SET NOT NULL,
    ALTER COLUMN answers SET NOT NULL,
    ALTER COLUMN scores SET NOT NULL,
    ALTER COLUMN recommended_plan_id SET NOT NULL,
    ALTER COLUMN request_fingerprint SET NOT NULL,
    ALTER COLUMN completed_at SET NOT NULL,
    ADD CONSTRAINT chk_quiz_answers_array CHECK (jsonb_typeof(answers) = 'array'),
    ADD CONSTRAINT chk_quiz_scores_object CHECK (jsonb_typeof(scores) = 'object'),
    ADD CONSTRAINT chk_quiz_recommended_plan CHECK (recommended_plan_id IN ('fear', 'full'));

CREATE UNIQUE INDEX uq_quiz_user_submission
    ON quiz_results(user_id, submission_id);
CREATE INDEX idx_quiz_user_latest
    ON quiz_results(user_id, questionnaire_version, completed_at DESC, id DESC);

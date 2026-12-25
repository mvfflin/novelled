BEGIN;
CREATE SCHEMA IF NOT EXISTS novelled;
CREATE TABLE IF NOT EXISTS novelled.accounts (
  id uuid PRIMARY KEY,
  google_sub text NOT NULL UNIQUE,
  name text NOT NULL UNIQUE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('member','admin','owner','moderator'))
);
CREATE TABLE IF NOT EXISTS novelled.stories (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES novelled.accounts(id),
  created timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'published' CHECK (state IN ('published','hidden','deleted')),
  summary bytea,
  payload bytea,
  CHECK ((state = 'deleted') = (summary IS NULL)),
  CHECK ((state = 'deleted') = (payload IS NULL))
);
CREATE INDEX IF NOT EXISTS by_author ON novelled.stories(user_id, created DESC, id);
CREATE INDEX IF NOT EXISTS by_date ON novelled.stories(created DESC, id) WHERE state <> 'deleted';
ALTER TABLE novelled.accounts ADD COLUMN IF NOT EXISTS next_submission_at timestamptz;
UPDATE novelled.accounts AS a
SET next_submission_at = s.last_sent + interval '168 hours'
FROM (SELECT user_id, max(created) AS last_sent FROM novelled.stories GROUP BY user_id) s
WHERE a.id = s.user_id AND a.next_submission_at IS NULL;
COMMIT;

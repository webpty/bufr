-- 0.4.0: the people who send photos, kept here instead of in the KEYS secret
-- (David, 1 December 2026). Each person is a user on the NAS, and their
-- photos land in that user's home, under Squeaky. The NAS's own key stays in
-- KEYS.
CREATE TABLE people (
  id           TEXT PRIMARY KEY,
  -- The user on the NAS: whose home their photos go to, and their name in
  -- the list on the settings page.
  nas_user     TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at   TEXT NOT NULL,
  key_made_at  TEXT NOT NULL
);

-- Only the SHA-256 of each key, never the key. One per person once a new key
-- is made; the keys carried over from KEYS keep the name they had there
-- ("David's iPhone"), which v1 answers with and the records keep.
CREATE TABLE person_keys (
  hash        TEXT PRIMARY KEY,
  person_id   TEXT NOT NULL REFERENCES people (id) ON DELETE CASCADE,
  label       TEXT,
  created_at  TEXT NOT NULL
);

CREATE INDEX person_keys_person ON person_keys (person_id);

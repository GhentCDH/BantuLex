-- Redaction rules for the published copy of the database (see docs/publishing.md).
--
-- `just publish-db` copies bantulex.db, runs these rules on the copy in one
-- transaction (foreign keys off), checks them, runs VACUUM and only then puts
-- the copy where the site reads it. The admin's database is never changed.
--
-- Each rule is one statement in one of these two forms:
--
--   UPDATE <table> SET <column> = NULL [, <column> = NULL ...] [WHERE <condition>];
--   DELETE FROM <table> [WHERE <condition>];
--
-- Keep columns and set them to NULL rather than dropping them, so the site's
-- queries keep working. After all rules have run, the publish checks each
-- rule and fails when a redacted column still has a value, or a table that a
-- rule deletes from still has rows (in both cases within the rule's WHERE
-- condition). Conditions are checked after all rules have run, so a rule
-- that depends on rows a later rule deletes is only checked on the rows left.
--
-- Example of a DELETE rule (not active):
--
-- DELETE FROM bulkimport;

-- Who entered the data is internal (#82).
UPDATE fieldwork SET data_entered_by = NULL;

-- BLR indexes from 10000 up are the team's own and not public yet (#80; #81
-- will replace the fixed limit by a per-reconstruction flag). The row stays,
-- so its reflexes keep their link and the site shows them as "BLR pending",
-- but everything that identifies the reconstruction is removed. The site
-- treats a reconstruction without a BLR index as pending; the condition
-- includes such rows, so the check still covers them after blr_index is NULL.
UPDATE reconstruction SET
    blr_index = NULL, word = NULL, word_tone = NULL, english = NULL, french = NULL,
    noun_class = NULL, distribution = NULL, note = NULL, proto_kk = NULL,
    date_of_entry = NULL, contributor_id = NULL, reliability_id = NULL,
    consonant_structure_id = NULL, vowel_structure_id = NULL, tone_structure_id = NULL
WHERE blr_index IS NULL OR blr_index >= 10000;

-- Unresolved and mixed BLR references also occur outside reconstruction.
-- Suppress the whole reconstruction note when it contains a pending index.
-- In general notes only suppress a bare number, preserving citations and DOIs.
UPDATE reflex SET reconstruction_note = NULL
WHERE reconstruction_note GLOB '*[1-9][0-9][0-9][0-9][0-9]*';

UPDATE reflex SET notes = NULL
WHERE trim(notes) GLOB '[1-9][0-9][0-9][0-9][0-9]*'
  AND trim(notes) NOT GLOB '*[^0-9]*';

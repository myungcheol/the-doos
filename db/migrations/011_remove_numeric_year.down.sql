DROP VIEW genealogy.current_facts;
ALTER TABLE genealogy.person_facts ADD COLUMN year_number integer;
UPDATE genealogy.person_facts f SET year_number=l.year_number
FROM genealogy.legacy_year_numbers l WHERE f.id=l.fact_id;
DROP TABLE genealogy.legacy_year_numbers;
CREATE VIEW genealogy.current_facts AS
SELECT f.* FROM genealogy.person_facts f
WHERE f.review_status<>'rejected'
  AND NOT EXISTS(SELECT FROM genealogy.fact_exclusions x WHERE x.fact_id=f.id)
  AND EXISTS(SELECT FROM genealogy.current_persons p WHERE p.id=f.recorded_person_id)
  AND (f.subject_person_id IS NULL OR EXISTS(SELECT FROM genealogy.current_persons p WHERE p.id=f.subject_person_id));
DELETE FROM genealogy.schema_migrations WHERE version=11;

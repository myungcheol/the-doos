-- Keep previous values solely for a reversible rollback. Active facts no longer
-- expose a second numeric year that can be mistaken for a Gregorian year.
CREATE TABLE genealogy.legacy_year_numbers (
    fact_id bigint PRIMARY KEY REFERENCES genealogy.person_facts(id),
    year_number integer NOT NULL
);
INSERT INTO genealogy.legacy_year_numbers(fact_id,year_number)
SELECT id,year_number FROM genealogy.person_facts WHERE year_number IS NOT NULL;
DROP VIEW genealogy.current_facts;
ALTER TABLE genealogy.person_facts DROP COLUMN year_number;
CREATE VIEW genealogy.current_facts AS
SELECT f.* FROM genealogy.person_facts f
WHERE f.review_status<>'rejected'
  AND NOT EXISTS(SELECT FROM genealogy.fact_exclusions x WHERE x.fact_id=f.id)
  AND EXISTS(SELECT FROM genealogy.current_persons p WHERE p.id=f.recorded_person_id)
  AND (f.subject_person_id IS NULL OR EXISTS(SELECT FROM genealogy.current_persons p WHERE p.id=f.subject_person_id));
INSERT INTO genealogy.schema_migrations(version,description) VALUES(11,'remove_numeric_year');

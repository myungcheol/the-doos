-- Clan designations identify a record for display/search without asserting a personal name.
CREATE VIEW genealogy.person_labels AS
SELECT p.id, COALESCE(p.name_hanja, (
    SELECT substring(f.raw_text FROM '^(?:配|妾|夫人|夫入)?([一-鿿豈-﫿]{1,12}?氏)')
    FROM genealogy.marriage_sources ms JOIN genealogy.person_facts f ON f.id=ms.fact_id
    WHERE f.subject_person_id=p.id AND f.review_status<>'rejected'
      AND f.raw_text ~ '^(配|妾|夫人|夫入)?[一-鿿豈-﫿]{1,12}氏'
    ORDER BY (f.origin='manual') DESC,f.id LIMIT 1
)) AS label FROM genealogy.persons p;
INSERT INTO genealogy.schema_migrations(version,description) VALUES (13,'person_labels');

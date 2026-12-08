CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX persons_search_name_idx ON genealogy.persons USING gin (normalize(name_hanja,NFKC) gin_trgm_ops);
CREATE INDEX readings_search_name_idx ON genealogy.person_readings USING gin (normalize(reading,NFKC) gin_trgm_ops)
    WHERE status IN ('candidate','confirmed');
INSERT INTO genealogy.schema_migrations(version,description) VALUES(17,'name_search');

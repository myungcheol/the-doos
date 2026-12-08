DROP INDEX genealogy.readings_search_name_idx;
DROP INDEX genealogy.persons_search_name_idx;
DELETE FROM genealogy.schema_migrations WHERE version=17;

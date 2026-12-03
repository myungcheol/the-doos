-- SET NOT NULL refuses rollback if manual links still need occurrence evidence.
ALTER TABLE genealogy.parent_child
    ALTER COLUMN parent_occurrence_id SET NOT NULL,
    ALTER COLUMN child_occurrence_id SET NOT NULL,
    DROP CONSTRAINT lineage_evidence_required;
DELETE FROM genealogy.schema_migrations WHERE version=12;

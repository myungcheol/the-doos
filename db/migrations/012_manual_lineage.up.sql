-- A reviewer can link two existing people before either has a scan occurrence.
ALTER TABLE genealogy.parent_child
    ALTER COLUMN parent_occurrence_id DROP NOT NULL,
    ALTER COLUMN child_occurrence_id DROP NOT NULL,
    ADD CONSTRAINT lineage_evidence_required CHECK (
        method='manual' OR (parent_occurrence_id IS NOT NULL AND child_occurrence_id IS NOT NULL)
    );
INSERT INTO genealogy.schema_migrations(version,description) VALUES(12,'manual_lineage');

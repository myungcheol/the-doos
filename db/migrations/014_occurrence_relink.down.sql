-- The original constraints require any reassigned citations to be reconciled before rollback.
ALTER TABLE genealogy.parent_child
    DROP CONSTRAINT parent_child_parent_occurrence_id_fkey,
    DROP CONSTRAINT parent_child_child_occurrence_id_fkey,
    ADD FOREIGN KEY (parent_occurrence_id,parent_id) REFERENCES genealogy.person_occurrences(id,person_id),
    ADD FOREIGN KEY (child_occurrence_id,child_id) REFERENCES genealogy.person_occurrences(id,person_id);
DROP TRIGGER check_lineage_source_owner ON genealogy.parent_child;
DROP FUNCTION genealogy.check_lineage_source_owner();
DELETE FROM genealogy.schema_migrations WHERE version=14;

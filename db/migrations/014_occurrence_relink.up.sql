-- Evidence identifies a place on the page. A later review may change who is at that place.
ALTER TABLE genealogy.parent_child
    DROP CONSTRAINT parent_child_parent_occurrence_id_parent_id_fkey,
    DROP CONSTRAINT parent_child_child_occurrence_id_child_id_fkey,
    ADD FOREIGN KEY (parent_occurrence_id) REFERENCES genealogy.person_occurrences,
    ADD FOREIGN KEY (child_occurrence_id) REFERENCES genealogy.person_occurrences;

CREATE FUNCTION genealogy.check_lineage_source_owner() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP='INSERT' OR (NEW.parent_occurrence_id,NEW.parent_id) IS DISTINCT FROM (OLD.parent_occurrence_id,OLD.parent_id) THEN
        IF NEW.parent_occurrence_id IS NOT NULL AND NOT EXISTS (
            SELECT FROM genealogy.person_occurrences WHERE id=NEW.parent_occurrence_id AND person_id=NEW.parent_id FOR SHARE
        ) THEN RAISE EXCEPTION 'parent occurrence mismatch' USING ERRCODE='23503'; END IF;
    END IF;
    IF TG_OP='INSERT' OR (NEW.child_occurrence_id,NEW.child_id) IS DISTINCT FROM (OLD.child_occurrence_id,OLD.child_id) THEN
        IF NEW.child_occurrence_id IS NOT NULL AND NOT EXISTS (
            SELECT FROM genealogy.person_occurrences WHERE id=NEW.child_occurrence_id AND person_id=NEW.child_id FOR SHARE
        ) THEN RAISE EXCEPTION 'child occurrence mismatch' USING ERRCODE='23503'; END IF;
    END IF;
    RETURN NEW;
END $$;
CREATE TRIGGER check_lineage_source_owner BEFORE INSERT OR UPDATE OF parent_occurrence_id,parent_id,child_occurrence_id,child_id
    ON genealogy.parent_child FOR EACH ROW EXECUTE FUNCTION genealogy.check_lineage_source_owner();
INSERT INTO genealogy.schema_migrations(version,description) VALUES (14,'occurrence_relink');

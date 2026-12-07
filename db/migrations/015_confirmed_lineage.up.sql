-- A confirmed parent-child link participates in both traversal directions.
CREATE VIEW genealogy.traversable_parent_child AS
SELECT e.* FROM genealogy.parent_child e
JOIN genealogy.current_persons parent ON parent.id=e.parent_id
JOIN genealogy.current_persons child ON child.id=e.child_id
WHERE e.review_status='confirmed' OR (e.review_status='pending' AND e.in_lineage);

CREATE OR REPLACE FUNCTION genealogy.parents_of(person bigint)
RETURNS TABLE (person_id bigint, relation_id bigint, review_status text)
LANGUAGE sql STABLE AS $$
    SELECT e.parent_id,e.id,e.review_status FROM genealogy.traversable_parent_child e
    WHERE e.child_id=$1 ORDER BY e.parent_id
$$;

CREATE OR REPLACE FUNCTION genealogy.children_of(person bigint)
RETURNS TABLE (person_id bigint, relation_id bigint, review_status text)
LANGUAGE sql STABLE AS $$
    SELECT e.child_id,e.id,e.review_status FROM genealogy.traversable_parent_child e
    WHERE e.parent_id=$1 ORDER BY e.child_id
$$;

INSERT INTO genealogy.schema_migrations(version,description) VALUES(15,'confirmed_lineage');

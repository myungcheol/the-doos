CREATE OR REPLACE FUNCTION genealogy.parents_of(person bigint)
RETURNS TABLE (person_id bigint, relation_id bigint, review_status text)
LANGUAGE sql STABLE AS $$
    SELECT e.parent_id,e.id,e.review_status FROM genealogy.parent_child e
    JOIN genealogy.current_persons p ON p.id=e.parent_id
    JOIN genealogy.current_persons c ON c.id=e.child_id
    WHERE e.child_id=$1 AND e.in_lineage AND e.review_status<>'rejected' ORDER BY e.parent_id
$$;
CREATE OR REPLACE FUNCTION genealogy.children_of(person bigint)
RETURNS TABLE (person_id bigint, relation_id bigint, review_status text)
LANGUAGE sql STABLE AS $$
    SELECT e.child_id,e.id,e.review_status FROM genealogy.parent_child e
    JOIN genealogy.current_persons p ON p.id=e.parent_id
    JOIN genealogy.current_persons c ON c.id=e.child_id
    WHERE e.parent_id=$1 AND e.in_lineage AND e.review_status<>'rejected' ORDER BY e.child_id
$$;
DROP VIEW genealogy.traversable_parent_child;
DELETE FROM genealogy.schema_migrations WHERE version=15;

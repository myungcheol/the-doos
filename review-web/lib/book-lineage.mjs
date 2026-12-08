export async function publicLineage(db, person, direction) {
  const functions={parents:'parents_of',children:'children_of'};
  const lookup=functions[direction];
  if (!lookup) throw new Error('Unsupported lineage direction');
  const {rows:[root]}=await db.query('SELECT id FROM genealogy.current_persons WHERE id=$1',[person]);
  if (!root) return null;
  const {rows}=await db.query(`SELECT p.id,p.name_hanja,edge.relation_type,rel.review_status,
    (SELECT reading FROM genealogy.person_readings r WHERE r.person_id=p.id AND r.status='confirmed'
      AND r.name_hanja_snapshot=p.name_hanja LIMIT 1) AS reading,
    place.page_key,place.occurrence_id,place.scan_status
    FROM genealogy.${lookup}($1) rel JOIN genealogy.current_persons p ON p.id=rel.person_id
    JOIN genealogy.parent_child edge ON edge.id=rel.relation_id
    LEFT JOIN LATERAL (
      SELECT page.page_key,o.id AS occurrence_id,page.scan_status FROM genealogy.person_occurrences o
      JOIN genealogy.page_images im ON im.id=o.original_image_id JOIN genealogy.pages page ON page.id=im.page_id
      WHERE o.person_id=p.id AND o.review_status<>'rejected' AND page.section='genealogy'
      ORDER BY (page.scan_status='available') DESC,
        (o.id IN (edge.parent_occurrence_id,edge.child_occurrence_id)) DESC NULLS LAST,page.page_key,o.id LIMIT 1
    ) place ON true
    ORDER BY p.id`,[person]);
  return rows;
}

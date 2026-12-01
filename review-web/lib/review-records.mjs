export async function reviewRecords(db, importId) {
  const {rows} = await db.query(`SELECT m.candidate_index, p.id AS person_id, o.id AS occurrence_id,
    p.name_hanja, p.review_status, p.review_locked, o.review_status AS occurrence_status,
    EXISTS(SELECT FROM genealogy.current_persons v WHERE v.id=p.id) AS visible,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f.id::text,'raw',f.raw_text,
      'kind',f.kind,'status',f.review_status,'review_locked',f.review_locked,
      'subject_person_id',f.subject_person_id::text,'subject_name',s.name_hanja,
      'visible',EXISTS(SELECT FROM genealogy.current_facts v WHERE v.id=f.id),
      'explanation',COALESCE(f.explanation_manual,f.explanation_automatic)) ORDER BY f.id)
      FROM genealogy.person_facts f LEFT JOIN genealogy.persons s ON s.id=f.subject_person_id
      WHERE f.occurrence_id=o.id), '[]') AS facts
    FROM genealogy.import_occurrences m JOIN genealogy.person_occurrences o ON o.id=m.occurrence_id
    LEFT JOIN genealogy.persons p ON p.id=o.person_id WHERE m.import_id=$1 ORDER BY m.candidate_index`, [importId]);
  return rows;
}

export async function reviewRecords(db, importId) {
  const {rows} = await db.query(`SELECT m.candidate_index, p.id AS person_id, o.id AS occurrence_id,
    ARRAY[o.left_px,o.top_px,o.right_px,o.bottom_px] AS original_box,o.xmin::text AS occurrence_version,
    p.name_hanja, display.label AS person_label, p.review_status, p.review_locked, o.review_status AS occurrence_status,
    (SELECT r.reading FROM genealogy.person_readings r WHERE r.person_id=p.id
      AND r.status='confirmed' AND r.name_hanja_snapshot=p.name_hanja LIMIT 1) AS confirmed_reading,
    COALESCE((SELECT jsonb_agg(DISTINCT r.reading) FROM genealogy.person_readings r
      WHERE r.person_id=p.id AND r.status='candidate' AND r.name_hanja_snapshot=p.name_hanja),'[]') AS reading_candidates,
    COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'marriage_id',m.id::text,'person_id',label.id::text,'label',label.label,
      'relation_type',m.relation_type,'selected_is_spouse',m.spouse_id=p.id,'status',m.review_status,
      'source_text',CASE WHEN label.label IS NULL THEN (
        SELECT f.raw_text FROM genealogy.marriage_sources s JOIN genealogy.person_facts f ON f.id=s.fact_id
        WHERE s.marriage_id=m.id AND f.subject_person_id=label.id ORDER BY s.id LIMIT 1) END,
      'visible',EXISTS(SELECT FROM genealogy.current_marriages v WHERE v.id=m.id))
      ORDER BY m.id)
      FROM genealogy.marriages m JOIN genealogy.person_labels label
      ON label.id=CASE WHEN m.person_id=p.id THEN m.spouse_id ELSE m.person_id END
      WHERE p.id IN (m.person_id,m.spouse_id)), '[]') AS spouses,
    ARRAY(SELECT concat(CASE WHEN e.parent_id=p.id THEN '자녀 ' ELSE '부모 ' END,
      COALESCE(other.name_hanja,'이름 미상'),' (#',other.id,')')
      FROM genealogy.parent_child e JOIN genealogy.current_persons other
      ON other.id=CASE WHEN e.parent_id=p.id THEN e.child_id ELSE e.parent_id END
      WHERE p.id IN (e.parent_id,e.child_id) AND e.review_status<>'rejected' AND e.in_lineage
      AND EXISTS (SELECT FROM genealogy.current_persons current_person WHERE current_person.id=p.id)
      ORDER BY e.id) AS family,
    EXISTS(SELECT FROM genealogy.current_persons v WHERE v.id=p.id) AS visible,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',f.id::text,'raw',f.raw_text,
      'kind',f.kind,'status',f.review_status,'review_locked',f.review_locked,
      'year_text',f.year_text,'gregorian_year',f.gregorian_year,
      'month_text',f.month_text,'day_text',f.day_text,'month',f.month,'day',f.day,
      'normalized_month',f.normalized_month,'normalized_day',f.normalized_day,
      'month_assumed',f.month_assumed,'day_assumed',f.day_assumed,
      'conversion_status',f.conversion_status,
      'subject_person_id',f.subject_person_id::text,'subject_name',s.label,
      'visible',EXISTS(SELECT FROM genealogy.current_facts v WHERE v.id=f.id),
      'explanation',COALESCE(f.explanation_manual,f.explanation_automatic)) ORDER BY f.id)
      FROM genealogy.person_facts f LEFT JOIN genealogy.person_labels s ON s.id=f.subject_person_id
      WHERE f.recorded_person_id=p.id AND (f.occurrence_id=o.id OR (f.origin='manual' AND f.occurrence_id IS NULL))), '[]') AS facts
    FROM genealogy.import_occurrences m JOIN genealogy.person_occurrences o ON o.id=m.occurrence_id
    LEFT JOIN genealogy.persons p ON p.id=o.person_id LEFT JOIN genealogy.person_labels display ON display.id=p.id WHERE m.import_id=$1 ORDER BY m.candidate_index`, [importId]);
  return rows;
}

// The book uses the reviewed coordinates on the original scan.
const occurrences = `SELECT o.id, o.person_id, p.name_hanja, o.review_status, page.page_key,
    ARRAY[o.left_px,o.top_px,o.right_px,o.bottom_px] AS box, im.width, im.height,
    (SELECT string_agg(DISTINCT g.raw_text,' / ' ORDER BY g.raw_text) FROM genealogy.occurrence_sources s
      JOIN genealogy.ocr_regions g ON g.id=s.region_id WHERE s.occurrence_id=o.id) AS raw_name
  FROM genealogy.person_occurrences o JOIN genealogy.current_persons p ON p.id=o.person_id
  JOIN genealogy.page_images im ON im.id=o.original_image_id JOIN genealogy.pages page ON page.id=im.page_id
  WHERE o.review_status<>'rejected' AND page.section='genealogy'`;

export async function peopleOnPage(db, page) {
  const result = await db.query(`SELECT entry.*,
    ARRAY(SELECT r.reading FROM genealogy.person_readings r
      WHERE r.person_id=entry.person_id AND r.name_hanja_snapshot=entry.name_hanja AND r.status='confirmed') AS confirmed_readings,
    ARRAY(SELECT DISTINCT r.reading FROM genealogy.person_readings r
      WHERE r.person_id=entry.person_id AND r.name_hanja_snapshot=entry.name_hanja AND r.status='candidate' ORDER BY r.reading) AS candidate_readings,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('year',f.year_text,'gregorian_year',f.gregorian_year,
      'month',f.month_text,'day',f.day_text,'calendar',f.calendar,'status',f.review_status) ORDER BY f.id)
      FROM genealogy.current_facts f WHERE f.subject_person_id=entry.person_id AND f.kind='birth'
      AND (f.occurrence_id IS NULL OR EXISTS(SELECT FROM genealogy.person_occurrences source
        WHERE source.id=f.occurrence_id AND source.review_status<>'rejected'))),'[]') AS births
    FROM (${occurrences} AND page.page_key=$1) entry
    ORDER BY entry.box[2],entry.box[1] DESC,entry.id`,[page]);
  return result.rows;
}

// A clan designation can identify a spouse whose personal name is unknown.
const clanLabel = `(SELECT substring(f.raw_text FROM '^(?:配|妾|夫人|夫入)?([一-鿿豈-﫿]{1,12}?氏)')
  FROM genealogy.current_facts f JOIN genealogy.marriage_sources ms ON ms.fact_id=f.id
  JOIN genealogy.current_marriages marriage ON marriage.id=ms.marriage_id
  WHERE f.subject_person_id=p.id AND f.raw_text ~ '^(配|妾|夫人|夫入)?[一-鿿豈-﫿]{1,12}氏'
  ORDER BY (f.origin='manual') DESC,f.id LIMIT 1)`;

export async function publicPerson(db, id) {
  const {rows:[person]} = await db.query(`SELECT p.id,p.name_hanja,p.review_status,${clanLabel} AS clan FROM genealogy.current_persons p WHERE p.id=$1`,[id]);
  if (!person) return null;
  const {rows:marriages} = await db.query(`SELECT m.id,m.relation_type,m.review_status,m.spouse_id=$1 AS selected_is_spouse,
      p.id AS other_id,p.review_status AS person_status,p.name_hanja,${clanLabel} AS clan,
      ARRAY(SELECT f.raw_text FROM genealogy.marriage_sources s JOIN genealogy.current_facts f ON f.id=s.fact_id
        WHERE s.marriage_id=m.id ORDER BY s.id) AS evidence
      FROM genealogy.current_marriages m JOIN genealogy.current_persons p
      ON p.id=CASE WHEN m.person_id=$1 THEN m.spouse_id ELSE m.person_id END
      WHERE $1 IN (m.person_id,m.spouse_id) ORDER BY m.id`,[id]);
  const ids = [person.id,...marriages.map(m=>m.other_id)];
  const [names, places, facts, lineage] = await Promise.all([
    db.query(`SELECT r.person_id,r.reading,r.status FROM genealogy.person_readings r JOIN genealogy.current_persons p ON p.id=r.person_id
      WHERE p.id=ANY($1::bigint[]) AND r.name_hanja_snapshot=p.name_hanja AND r.status IN ('candidate','confirmed')
      ORDER BY r.status DESC,r.reading`,[ids]),
    db.query(occurrences+' AND p.id=ANY($1::bigint[]) ORDER BY page.page_key,o.id',[ids]),
    db.query(`SELECT f.id,f.kind,f.subject_person_id,f.recorded_person_id,f.raw_text,f.review_status,f.year_text,f.month_text,f.day_text,f.gregorian_year,
      f.month,f.day,f.calendar,f.leap_month,f.month_assumed,f.day_assumed,f.conversion_status,
      f.explanation_manual, f.explanation_automatic, page.page_key, o.person_id AS source_person, o.id AS occurrence_id,
      ARRAY(SELECT substring(g.raw_text FROM s.char_start+1 FOR s.char_end-s.char_start)
        FROM genealogy.fact_sources s JOIN genealogy.ocr_regions g ON g.id=s.region_id
        WHERE s.fact_id=f.id ORDER BY s.source_order,g.id) AS evidence
      FROM genealogy.current_facts f
      LEFT JOIN genealogy.person_occurrences o ON o.id=f.occurrence_id AND o.review_status<>'rejected'
      LEFT JOIN genealogy.page_images im ON im.id=o.original_image_id LEFT JOIN genealogy.pages page ON page.id=im.page_id
      WHERE COALESCE(f.subject_person_id,f.recorded_person_id)=ANY($1::bigint[])
        AND (f.occurrence_id IS NULL OR o.id IS NOT NULL)
      ORDER BY f.id`,[ids]),
    db.query(`SELECT e.review_status,e.relation_type,e.child_id=$1 AS is_parent,
      p.id,p.name_hanja,${clanLabel} AS clan, place.page_key,place.occurrence_id
      FROM genealogy.traversable_parent_child e JOIN genealogy.current_persons p
      ON p.id=CASE WHEN e.child_id=$1 THEN e.parent_id ELSE e.child_id END
      LEFT JOIN LATERAL (
        SELECT page.page_key,o.id AS occurrence_id FROM genealogy.person_occurrences o
        JOIN genealogy.page_images im ON im.id=o.original_image_id JOIN genealogy.pages page ON page.id=im.page_id
        WHERE o.person_id=p.id AND o.review_status<>'rejected' AND page.section='genealogy'
        ORDER BY (o.id IN (e.parent_occurrence_id,e.child_occurrence_id)) DESC NULLS LAST,page.page_key,o.id LIMIT 1
      ) place ON true
      WHERE $1 IN (e.parent_id,e.child_id) ORDER BY p.id`,[id]),
  ]);
  function recordsFor(personId) {
    return {
      readings:names.rows.filter(r=>r.person_id===personId),
      occurrences:places.rows.filter(o=>o.person_id===personId),
      facts:facts.rows.filter(f=>(f.subject_person_id || f.recorded_person_id)===personId),
    };
  }
  return {...person,...recordsFor(person.id),lineage:lineage.rows,
    marriages:marriages.map(m=>({...m,...recordsFor(m.other_id)}))};
}

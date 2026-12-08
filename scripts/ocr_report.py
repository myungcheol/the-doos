"""Summarize stored OCR batches and current genealogy review counts."""
import argparse
import json
from pathlib import Path

from import_page import connect


def report(db, batches):
    rows = db.execute('SELECT b.id,b.created_at,b.deskew,i.scan_path,i.status,i.attempts,i.error,'
                      'i.import_id,p.status,i.replay FROM genealogy.ocr_batches b '
                      'JOIN genealogy.ocr_batch_items i ON i.batch_id=b.id '
                      'LEFT JOIN genealogy.page_imports p ON p.id=i.import_id '
                      'WHERE b.id=ANY(%s) ORDER BY b.id,i.position', (batches,)).fetchall()
    if set(batches) != {row[0] for row in rows}:
        raise ValueError('batch not found or empty')
    counts = {state: sum(row[4] == state for row in rows)
              for state in ('pending', 'running', 'succeeded', 'failed')}
    quality = {}
    for table in ('persons', 'person_facts', 'marriages', 'parent_child'):
        quality[table] = dict(db.execute('SELECT review_status,count(*) FROM genealogy.' + table +
                                        ' GROUP BY review_status ORDER BY review_status').fetchall())
    return {'batches': sorted(set(batches)), 'total': len(rows),
            'unique_files': len({row[3] for row in rows}), 'counts': counts,
            'imports': {status: sum(row[8] == status for row in rows)
                        for status in ('applied', 'equivalent', 'needs_review')},
            'reused': sum(bool(row[9]) for row in rows),
            'failures': [{'batch': row[0], 'file': Path(row[3]).name,
                          'attempts': row[5], 'error': row[6]} for row in rows if row[4] == 'failed'],
            'database_review_counts': quality,
            'unlinked_occurrences': db.execute('SELECT count(*) FROM genealogy.person_occurrences WHERE person_id IS NULL').fetchone()[0],
            'people_without_occurrences': db.execute('SELECT count(*) FROM genealogy.current_persons p WHERE NOT EXISTS (SELECT FROM genealogy.person_occurrences o WHERE o.person_id=p.id)').fetchone()[0],
            'female_unresolved': db.execute("SELECT count(*) FROM genealogy.person_occurrences "
                                             "WHERE female_entry_status='unresolved'").fetchone()[0],
            'page_references': dict(db.execute('SELECT status,count(*) FROM genealogy.page_reference_candidates '
                                              'GROUP BY status ORDER BY status').fetchall())}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('batches', nargs='+', type=int)
    args = parser.parse_args()
    with connect() as db:
        print(json.dumps(report(db, args.batches), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()

"""Verify migrations in a uniquely named disposable database on local Compose."""
import subprocess
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def docker_script(script, *arguments, sql=None):
    result = subprocess.run(
        ['docker', 'compose', 'exec', '-T', 'postgres', 'sh', '-c', script, 'schema-test', *arguments],
        cwd=ROOT, input=sql, text=True, capture_output=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr)
    return result.stdout


def main():
    database = 'the_doos_schema_test_' + uuid.uuid4().hex
    docker_script('createdb -U "$POSTGRES_USER" -- "$1"', database)
    try:
        def sql(text):
            return docker_script('psql -X -v ON_ERROR_STOP=1 --single-transaction -U "$POSTGRES_USER" -d "$1"', database, sql=text)

        def migration(name):
            sql((ROOT / 'db/migrations' / name).read_text(encoding='utf-8'))

        names = ['001_page_ocr_schema', '002_person_schema', '003_parent_child', '004_review_history',
                 '005_current_values', '006_marriages', '007_remove_wife_rank', '008_page_imports', '009_ocr_batches', '010_auth', '011_remove_numeric_year', '012_manual_lineage','013_person_labels','014_occurrence_relink','015_confirmed_lineage','016_region_ocr','017_name_search']
        up = [name + '.up.sql' for name in names]
        down = [name + '.down.sql' for name in reversed(names)]
        for name in up:
            migration(name)
            if name == '004_review_history.up.sql':
                sql((ROOT / 'tests/fixtures/review-transition-schema.sql').read_text(encoding='utf-8'))
        fixtures = ['page-person-schema.sql', 'parent-child-schema.sql', 'review-history-schema.sql',
                    'marriage-schema.sql']
        sql('\n'.join((ROOT / 'tests/fixtures' / name).read_text(encoding='utf-8') for name in fixtures))
        for name in down:
            migration(name)
        sql("DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_namespace WHERE nspname='genealogy') THEN RAISE EXCEPTION 'rollback incomplete'; END IF; END $$;")
        for name in up:
            migration(name)
        print('PASS: apply, storage/evidence constraints, rollback, reapply')
    finally:
        docker_script('dropdb -U "$POSTGRES_USER" -- "$1"', database)
        print('Removed disposable database:', database)


if __name__ == '__main__':
    main()

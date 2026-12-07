CREATE TABLE genealogy.region_ocr_results (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    page_key text NOT NULL CHECK (page_key ~ '^[0-9]{3}$'),
    import_id bigint REFERENCES genealogy.page_imports,
    occurrence_id bigint REFERENCES genealogy.person_occurrences,
    person_id bigint REFERENCES genealogy.persons,
    corrected_hash text CHECK (corrected_hash ~ '^[0-9a-f]{64}$'),
    box integer[] NOT NULL CHECK (array_length(box,1)=4 AND box[1]>=0 AND box[2]>=0 AND box[3]>box[1] AND box[4]>box[2]),
    readings jsonb NOT NULL CHECK (jsonb_typeof(readings)='array'),
    fingerprint text NOT NULL UNIQUE,
    actor text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (person_id IS NULL OR occurrence_id IS NOT NULL),
    CHECK (occurrence_id IS NULL OR import_id IS NOT NULL)
);
CREATE INDEX region_ocr_page_idx ON genealogy.region_ocr_results(page_key,id DESC);
INSERT INTO genealogy.schema_migrations(version,description) VALUES(16,'region_ocr');

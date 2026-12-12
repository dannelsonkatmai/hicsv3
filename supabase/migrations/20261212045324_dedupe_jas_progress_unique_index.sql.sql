-- Repair duplicate jas_progress rows (same incident + position): keep the
-- newest row with the union of all checked keys, delete the rest, then enforce
-- uniqueness so concurrent first-writes cannot create duplicates again.

DO $$
DECLARE
  rec record;
  merged jsonb;
  keep_id uuid;
BEGIN
  FOR rec IN
    SELECT incident_id, position_code
    FROM jas_progress
    GROUP BY incident_id, position_code
    HAVING count(*) > 1
  LOOP
    SELECT jsonb_object_agg(key, 'true'::jsonb) INTO merged
    FROM (
      SELECT DISTINCT e.key
      FROM jas_progress jp
      CROSS JOIN LATERAL jsonb_each(jp.checked_items) e(key, value)
      WHERE jp.incident_id = rec.incident_id
        AND jp.position_code = rec.position_code
        AND value::text = 'true'
    ) keys;

    SELECT id INTO keep_id
    FROM jas_progress
    WHERE incident_id = rec.incident_id
      AND position_code = rec.position_code
    ORDER BY coalesce(updated_at, created_at) DESC
    LIMIT 1;

    UPDATE jas_progress
    SET checked_items = coalesce(merged, '{}'::jsonb)
    WHERE id = keep_id;

    DELETE FROM jas_progress
    WHERE incident_id = rec.incident_id
      AND position_code = rec.position_code
      AND id <> keep_id;
  END LOOP;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS jas_progress_incident_position_uniq
  ON jas_progress (incident_id, position_code);
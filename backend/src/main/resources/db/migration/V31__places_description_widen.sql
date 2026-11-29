-- partner_profiles.description is VARCHAR(1000) but the sync into places
-- hit places.description VARCHAR(500), failing profile saves with
-- "value too long for type character varying(500)". Align the widths.
ALTER TABLE places ALTER COLUMN description TYPE VARCHAR(1000);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'source_reader') THEN
    CREATE ROLE source_reader LOGIN PASSWORD 'source_reader';
  END IF;
END
$$;
GRANT CONNECT ON DATABASE auditoria TO source_reader;
GRANT USAGE ON SCHEMA source TO source_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA source TO source_reader;
CREATE SCHEMA IF NOT EXISTS audit;

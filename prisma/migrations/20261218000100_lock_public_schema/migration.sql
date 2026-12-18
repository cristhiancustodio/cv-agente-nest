-- Seguridad (Supabase): Supabase da por defecto todos los permisos a los roles
-- públicos (anon, authenticated) sobre cada tabla nueva del esquema public, y la
-- Data API la expone. Esta app no usa la Data API: se conecta directo a Postgres.
--
-- 1. Cierra la tabla de historial de Prisma.
-- 2. Quita esos permisos por defecto para las tablas, secuencias y funciones que
--    se creen de aquí en adelante (las nuevas tablas nacen cerradas).
-- En otro Postgres (tests, CI) esos roles no existen y no se hace nada.
ALTER TABLE "_prisma_migrations" ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  r TEXT;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('REVOKE ALL ON TABLE "_prisma_migrations" FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', r);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', r);
    END IF;
  END LOOP;
END
$$;
